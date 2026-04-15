const { sendInteractive, sendText } = require('../services/whatsapp');
const { updateSession } = require('../services/session');

async function handle(phone, message, phoneNumberId, session) {
  await updateSession(phone, { flow: 'support' });

  await sendInteractive(phoneNumberId, phone, {
    type: 'list',
    body: { text: 'How can we help you today?' },
    action: {
      button: 'Get Support',
      sections: [
        {
          title: 'Support Options',
          rows: [
            { id: 'support_refund', title: 'Refund Request', description: 'Request a refund for a booking' },
            { id: 'support_ticket', title: 'Resend Ticket', description: 'Resend your QR ticket' },
            { id: 'support_general', title: 'General Enquiry', description: 'Ask us anything' },
            { id: 'support_agent', title: 'Talk to Agent', description: 'Connect with a human agent' },
          ],
        },
      ],
    },
  });
}

module.exports = { handle };
