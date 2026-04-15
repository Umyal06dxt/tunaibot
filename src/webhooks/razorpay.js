// src/webhooks/razorpay.js

// Handles Razorpay payment status webhooks

const logger = require('../utils/logger');

const { query } = require('../config/database');

const { verifyWebhookSignature } = require('../services/payments');

const { confirmBooking } = require('../flows/booking');

const handle = async (req, res) => {

    const signature = req.headers['x-razorpay-signature'];

    const rawBody = req.body.toString();

    if (!verifyWebhookSignature(rawBody, signature)) {

        logger.warn('Invalid Razorpay webhook signature');

        return res.sendStatus(401);

    }

    res.sendStatus(200); // Respond immediately

    const event = JSON.parse(rawBody);

    const paymentEntity = event.payload?.payment?.entity;

    if (!paymentEntity) return;

    const bookingId = paymentEntity.notes?.booking_id;

    if (!bookingId) return;

    logger.info('Razorpay webhook received', {

        event: event.event,

        bookingId,

        paymentId: paymentEntity.id

    });

    if (event.event === 'payment.captured') {

        // Payment successful — confirm the booking

        await query(

            `UPDATE bookings SET payment_status = 'paid', booking_status = 'confirmed',

             payment_id = $1, updated_at = NOW() WHERE id = $2`,

            [paymentEntity.id, bookingId]

        );

        // Log the transaction

        const { rows: [booking] } = await query('SELECT * FROM bookings WHERE id = $1', [bookingId]);

        if (booking) {

            await query(

                'INSERT INTO transactions (user_phone, type, amount, reference_id, description) VALUES ($1, $2, $3, $4, $5)',

                [booking.user_phone, 'booking', -booking.total, bookingId, `Payment for ${bookingId}`]

            );

            // Send confirmation to the user via WhatsApp

            await confirmBooking(booking.user_phone, bookingId);

        }

    }

    if (event.event === 'payment.failed') {

        await query(

            `UPDATE bookings SET payment_status = 'failed', updated_at = NOW() WHERE id = $1`,

            [bookingId]

        );

        const { rows: [booking] } = await query('SELECT * FROM bookings WHERE id = $1', [bookingId]);

        if (booking) {

            const { sendButtons } = require('../services/whatsapp');

            await sendButtons(booking.user_phone,

                `Payment for booking *${bookingId}* didn't go through. Want to try again?`,

                [

                    { id: 'pay_upi', title: '📱 Try UPI' },

                    { id: 'pay_card', title: '💳 Try Card' },

                    { id: 'cancel_booking', title: '❌ Cancel' }

                ]

            );

        }

    }

};

module.exports = { handle };
