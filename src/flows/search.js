const { sendText, sendInteractive } = require('../services/whatsapp');
const { updateSession } = require('../services/session');
const Events = require('../models/events');
const { formatDate, formatCurrency } = require('../utils/helpers');

async function handle(phone, message, phoneNumberId, session) {
  const step = session.step;

  if (!step || step === 'prompt') {
    await updateSession(phone, { flow: 'search', step: 'awaiting_query' });
    return sendText(phoneNumberId, phone, 'What are you looking for? Type a keyword (e.g. "music", "food", "comedy"):');
  }

  if (step === 'awaiting_query' && message.type === 'text') {
    const query = message.text.body.trim();
    await updateSession(phone, { step: 'results', lastQuery: query });

    const events = await Events.search(query);

    if (!events.length) {
      await updateSession(phone, { step: 'prompt' });
      return sendText(phoneNumberId, phone, `No events found for "${query}". Try a different keyword.`);
    }

    const rows = events.slice(0, 10).map((e) => ({
      id: `booking:${e.id}`,
      title: e.name.slice(0, 24),
      description: `${formatDate(e.date)} | ${formatCurrency(e.price)}`,
    }));

    return sendInteractive(phoneNumberId, phone, {
      type: 'list',
      body: { text: `Results for "${query}":` },
      action: {
        button: 'View Results',
        sections: [{ title: 'Matching Events', rows }],
      },
    });
  }
}

module.exports = { handle };
