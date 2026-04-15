// Razorpay integration for creating payment links and verifying payments

const Razorpay = require('razorpay');

const crypto = require('crypto');

const logger = require('../utils/logger');

const razorpay = new Razorpay({

    key_id: process.env.RAZORPAY_KEY_ID,

    key_secret: process.env.RAZORPAY_KEY_SECRET

});

// Create a Razorpay payment link that the user can tap in WhatsApp

async function createPaymentLink(bookingId, amountPaisa, phone) {

    const link = await razorpay.paymentLink.create({

        amount: amountPaisa,               // Razorpay expects paisa

        currency: 'INR',

        description: `Tunai Booking ${bookingId}`,

        reference_id: bookingId,

        customer: {

            contact: `+${phone}`           // phone must include country code

        },

        notify: { sms: false, email: false }, // we handle notifications via WhatsApp

        callback_url: `${process.env.BASE_URL}/payment/success`,

        callback_method: 'get',

        expire_by: Math.floor(Date.now() / 1000) + 600, // 10-minute expiry

        notes: {

            booking_id: bookingId,

            user_phone: phone

        }

    });

    logger.info('Payment link created', { bookingId, linkId: link.id });

    return link.short_url;

}

// Verify Razorpay webhook signature

function verifyWebhookSignature(body, signature) {

    const expected = crypto

        .createHmac('sha256', process.env.RAZORPAY_WEBHOOK_SECRET)

        .update(body)

        .digest('hex');

    return expected === signature;

}

module.exports = { createPaymentLink, verifyWebhookSignature };
