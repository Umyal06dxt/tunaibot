const { sendInteractive, sendText, sendImage } = require('../services/whatsapp');
const { updateSession } = require('../services/session');
const Bookings = require('../models/bookings');
const { generateQRTicket } = require('../services/qrcode');
const { formatDate, formatCurrency } = require('../utils/helpers');

async function handle(phone, message, phoneNumberId, session) {
  await updateSession(phone, { flow: 'mybookings' });

  const bookings = await Bookings.findByPhone(phone);

  if (!bookings.length) {
    return sendInteractive(phoneNumberId, phone, {
      type: 'button',
      body: { text: "You don't have any bookings yet. Start exploring events!" },
      action: {
        buttons: [
          { type: 'reply', reply: { id: 'browse', title: 'Browse Events' } },
        ],
      },
    });
  }

  const rows = bookings.slice(0, 10).map((b) => ({
    id: `ticket:${b.id}`,
    title: (b.event_name || 'Event').slice(0, 24),
    description: `${formatDate(b.event_date)} | ${b.status}`,
  }));

  await sendInteractive(phoneNumberId, phone, {
    type: 'list',
    body: { text: 'Your bookings:' },
    action: {
      button: 'View Bookings',
      sections: [{ title: 'Bookings', rows }],
    },
  });
}

module.exports = { handle };
