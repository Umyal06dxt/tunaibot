// Handles the booking after the WhatsApp Flow form is completed,

// plus the payment method selection and confirmation

const { updateSession, clearSession } = require('../services/session');

const { sendText, sendButtons, sendTemplate, sendImage } = require('../services/whatsapp');

const { query } = require('../config/database');

const { createPaymentLink, createUpiDeepLink } = require('../services/payments');

const { generateQRCode } = require('../services/qrcode');

const logger = require('../utils/logger');

// Called when the WhatsApp Flow sends back the completed booking form data

async function handleFlowResponse(phone, responseJson) {

    let formData;

    try {

        formData = typeof responseJson === 'string' ? JSON.parse(responseJson) : responseJson;

    } catch (err) {

        logger.error('Failed to parse flow response', { phone, error: err.message });

        return sendText(phone, 'Something went wrong with the booking form. Please try again.');

    }

    // formData contains everything the user selected in the Flow:

    // { tier_id, quantity, addons: [{id, qty}], custom_fields: {}, coupon_code, total, event_id }

    const eventId = formData.event_id;

    const tierId = formData.selected_tier;

    const quantity = formData.quantity;

    const addons = formData.addons || [];

    const customFields = formData.custom_fields || {};

    const couponCode = formData.coupon_code || null;

    // Fetch event and tier details from database

    const { rows: [event] } = await query(

        'SELECT e.*, v.name as venue_name FROM events e JOIN venues v ON e.venue_id = v.id WHERE e.id = $1',

        [eventId]

    );

    const { rows: [tier] } = await query('SELECT * FROM ticket_tiers WHERE id = $1', [tierId]);

    if (!event || !tier) {

        return sendText(phone, 'Sorry, something went wrong. The event or ticket type wasn\'t found.');

    }

    // Calculate pricing (all in paisa)

    let subtotal = tier.price * quantity;

    // Add addon prices

    let addonDetails = [];

    for (const addon of addons) {

        const { rows: [addonRow] } = await query('SELECT * FROM event_addons WHERE id = $1', [addon.id]);

        if (addonRow) {

            subtotal += addonRow.price * (addon.qty || 1);

            addonDetails.push({ ...addonRow, qty: addon.qty || 1 });

        }

    }

    // Validate and apply coupon

    let discount = 0;

    if (couponCode) {

        const { rows: [coupon] } = await query(

            `SELECT * FROM coupons WHERE code = $1 AND (event_id = $2 OR event_id IS NULL)

             AND used_count < max_uses AND (valid_until IS NULL OR valid_until > NOW())`,

            [couponCode, eventId]

        );

        if (coupon && subtotal >= coupon.min_order_value) {

            discount = coupon.discount_type === 'flat'

                ? coupon.discount_value

                : Math.round(subtotal * coupon.discount_value / 100);

        }

    }

    const gst = Math.round((subtotal - discount) * 18 / 100);

    const total = subtotal - discount + gst;

    // Generate booking ID: TUN-YYMMDD-XXXX

    const now = new Date();

    const dateStr = now.toISOString().slice(2, 10).replace(/-/g, '');

    const rand = Math.floor(1000 + Math.random() * 9000);

    const bookingId = `TUN-${dateStr}-${rand}`;

    // Create reservation in database (10-minute hold)

    const reservedUntil = new Date(Date.now() + 10 * 60 * 1000);

    await query(

        `INSERT INTO bookings (id, user_phone, event_id, tier_id, quantity, addons, custom_field_responses,

         coupon_code, subtotal, gst, discount, total, booking_status, reserved_until)

         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 'reserved', $13)`,

        [bookingId, phone, eventId, tierId, quantity, JSON.stringify(addonDetails),

         JSON.stringify(customFields), couponCode, subtotal, gst, discount, total, reservedUntil]

    );

    // Decrement available inventory

    await query(

        'UPDATE ticket_tiers SET sold_quantity = sold_quantity + $1 WHERE id = $2',

        [quantity, tierId]

    );

    // Store booking ID in session for the payment step

    await updateSession(phone, { flow: 'booking', step: 'select_payment', booking_id: bookingId });

    // Send order summary to the user

    const dateDisplay = new Date(event.start_time).toLocaleDateString('en-IN', {

        weekday: 'short', day: 'numeric', month: 'short'

    });

    const timeDisplay = new Date(event.start_time).toLocaleTimeString('en-IN', {

        hour: '2-digit', minute: '2-digit'

    });

    let summary = `Here's your order:\n\n`;

    summary += `🎫 *${event.name}*\n`;

    summary += `📅 ${dateDisplay} · ${timeDisplay}\n`;

    summary += `📍 ${event.venue_name}\n\n`;

    summary += `${tier.name} × ${quantity} — ₹${Math.round(tier.price * quantity / 100)}\n`;

    for (const addon of addonDetails) {

        summary += `${addon.name} × ${addon.qty} — ₹${Math.round(addon.price * addon.qty / 100)}\n`;

    }

    summary += `━━━━━━━━━━━━━━━\n`;

    summary += `Subtotal: ₹${Math.round(subtotal / 100)}\n`;

    summary += `GST (18%): ₹${Math.round(gst / 100)}\n`;

    if (discount > 0) summary += `Discount: -₹${Math.round(discount / 100)}\n`;

    summary += `━━━━━━━━━━━━━━━\n`;

    summary += `*Total: ₹${Math.round(total / 100)}*`;

    await sendText(phone, summary);

    // Get user's wallet balance for the wallet option label

    const { rows: [user] } = await query('SELECT wallet_balance FROM users WHERE phone = $1', [phone]);

    const walletBal = Math.round((user?.wallet_balance || 0) / 100);

    await sendButtons(phone, 'How would you like to pay?', [

        { id: 'pay_upi', title: '📱 UPI' },

        { id: 'pay_card', title: '💳 Card / Net Banking' },

        { id: 'pay_wallet', title: `💰 Wallet (₹${walletBal})` }

    ]);

}

async function handleStep(phone, input, inputType, session) {

    switch (session.step) {

        case 'select_payment': {

            const bookingId = session.booking_id;

            const { rows: [booking] } = await query('SELECT * FROM bookings WHERE id = $1', [bookingId]);

            if (!booking) {

                return sendText(phone, 'Booking not found. Please try again.');

            }

            const totalRupees = Math.round(booking.total / 100);

            if (input.includes('UPI') || input.includes('upi')) {

                await query('UPDATE bookings SET payment_method = $1 WHERE id = $2', ['upi', bookingId]);

                // Create a Razorpay payment link for UPI

                const paymentLink = await createPaymentLink(bookingId, booking.total, booking.user_phone);

                await updateSession(phone, { step: 'awaiting_payment' });

                await sendText(phone,

                    `Tap the link below to pay *₹${totalRupees}* via UPI:\n\n` +

                    `${paymentLink}\n\n` +

                    `Booking ref: *${bookingId}*\n\n` +

                    `⏳ I'll confirm once the payment goes through!`

                );

            } else if (input.includes('Card') || input.includes('card')) {

                await query('UPDATE bookings SET payment_method = $1 WHERE id = $2', ['card', bookingId]);

                const paymentLink = await createPaymentLink(bookingId, booking.total, booking.user_phone);

                await updateSession(phone, { step: 'awaiting_payment' });

                await sendText(phone,

                    `Tap the link below to pay *₹${totalRupees}* via card or net banking:\n\n${paymentLink}\n\n⏳ Waiting for your payment...`

                );

            } else if (input.includes('Wallet') || input.includes('wallet')) {

                // Check wallet balance

                const { rows: [user] } = await query('SELECT wallet_balance FROM users WHERE phone = $1', [phone]);

                if (user.wallet_balance < booking.total) {

                    await sendText(phone,

                        `Your wallet balance (₹${Math.round(user.wallet_balance / 100)}) isn't enough for this booking (₹${totalRupees}). Please choose another payment method.`

                    );

                    await sendButtons(phone, 'Pick a different method:', [

                        { id: 'pay_upi', title: '📱 UPI' },

                        { id: 'pay_card', title: '💳 Card / Net Banking' }

                    ]);

                    return;

                }

                // Deduct from wallet and confirm instantly

                await query('UPDATE users SET wallet_balance = wallet_balance - $1 WHERE phone = $2', [booking.total, phone]);

                await query(

                    `UPDATE bookings SET payment_status = 'paid', booking_status = 'confirmed', payment_method = 'wallet' WHERE id = $1`,

                    [bookingId]

                );

                await query(

                    'INSERT INTO transactions (user_phone, type, amount, reference_id, description) VALUES ($1, $2, $3, $4, $5)',

                    [phone, 'booking', -booking.total, bookingId, `Booking ${bookingId}`]

                );

                await confirmBooking(phone, bookingId);

            }

            break;

        }

        case 'awaiting_payment': {

            // The user might message while waiting for payment.

            // Remind them gently and don't break the flow.

            await sendText(phone, `Still waiting for your payment for booking *${session.booking_id}*. Once it goes through, I'll send your tickets right away!`);

            break;

        }

        default:

            await clearSession(phone);

            return require('./welcome').showMainMenu(phone);

    }

}

// Called by the Razorpay webhook when payment succeeds

async function confirmBooking(phone, bookingId) {

    const { rows: [booking] } = await query(

        `SELECT b.*, e.name as event_name, e.start_time, e.poster_url,

                v.name as venue_name, v.address as venue_address, v.latitude, v.longitude,

                tt.name as tier_name

         FROM bookings b

         JOIN events e ON b.event_id = e.id

         JOIN venues v ON e.venue_id = v.id

         JOIN ticket_tiers tt ON b.tier_id = tt.id

         WHERE b.id = $1`,

        [bookingId]

    );

    if (!booking) return;

    // Generate QR code containing the booking ID

    const qrUrl = await generateQRCode(bookingId);

    await query('UPDATE bookings SET qr_code_url = $1 WHERE id = $2', [qrUrl, bookingId]);

    // Send confirmation

    const dateStr = new Date(booking.start_time).toLocaleDateString('en-IN', {

        weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'

    });

    const timeStr = new Date(booking.start_time).toLocaleTimeString('en-IN', {

        hour: '2-digit', minute: '2-digit'

    });

    await sendText(phone,

        `🎉 *Booking Confirmed!*\n\n` +

        `🎫 ${booking.event_name}\n` +

        `📅 ${dateStr} · ${timeStr}\n` +

        `📍 ${booking.venue_name}\n` +

        `🎟️ ${booking.tier_name} × ${booking.quantity}\n\n` +

        `💰 Paid: ₹${Math.round(booking.total / 100)} via ${booking.payment_method}\n` +

        `📧 Booking ID: *${bookingId}*`

    );

    // Send QR code image

    await sendImage(phone, qrUrl, 'Show this QR code at the venue for entry.');

    await clearSession(phone);

    await sendButtons(phone, 'What\'s next?', [

        { id: 'share_ticket', title: '📤 Share Tickets' },

        { id: 'directions', title: '📍 Get Directions' },

        { id: 'menu', title: '🏠 Main Menu' }

    ]);

}

module.exports = { handleFlowResponse, handleStep, confirmBooking };
