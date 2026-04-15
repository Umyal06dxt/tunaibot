const { sendInteractive, sendText } = require('../services/whatsapp');
const { updateSession } = require('../services/session');
const Users = require('../models/users');
const Transactions = require('../models/transactions');
const { formatCurrency } = require('../utils/helpers');

async function handle(phone, message, phoneNumberId, session) {
  await updateSession(phone, { flow: 'wallet' });

  const user = await Users.findByPhone(phone);
  const transactions = await Transactions.findByPhone(phone, { limit: 5 });
  const balance = user?.wallet_balance || 0;

  let historyText = '';
  if (transactions.length) {
    historyText = '\n\n*Recent Transactions:*\n' +
      transactions.map((t) => `• ${t.description}: ${formatCurrency(t.amount)}`).join('\n');
  }

  await sendInteractive(phoneNumberId, phone, {
    type: 'button',
    body: {
      text: `*Your Wallet*\n\nBalance: ${formatCurrency(balance)}${historyText}`,
    },
    action: {
      buttons: [
        { type: 'reply', reply: { id: 'browse', title: 'Browse Events' } },
        { type: 'reply', reply: { id: 'support', title: 'Get Help' } },
      ],
    },
  });
}

module.exports = { handle };
