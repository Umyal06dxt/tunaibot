// Central message router — decides which flow handles each message

const logger = require('../utils/logger');

const { getSession, clearSession } = require('../services/session');

const { sendButtons } = require('../services/whatsapp');

const { query } = require('../config/database');

const welcome = require('./welcome');

const browse = require('./browse');

const search = require('./search');

const booking = require('./booking');

const mybookings = require('./mybookings');

const wallet = require('./wallet');

const support = require('./support');

// Global keywords that work from anywhere in the conversation

const GLOBAL_KEYWORDS = {

    'menu': 'main_menu',

    'home': 'main_menu',

    'hi': 'greeting',

    'hello': 'greeting',

    'hey': 'greeting',

    'help': 'support',

    'cancel': 'cancel_flow',

    'wallet': 'wallet',

    'tickets': 'mybookings',

    'bookings': 'mybookings',

    'my bookings': 'mybookings'

};

// Map of active flows to their handlers

const FLOW_HANDLERS = {

    welcome: welcome.handleStep,

    browse: browse.handleStep,

    search: search.handleStep,

    booking: booking.handleStep,

    mybookings: mybookings.handleStep,

    wallet: wallet.handleStep,

    support: support.handleStep

};

async function routeMessage(phone, message, userName) {

    // Extract the text content from any message type.

    // Interactive button replies come in message.interactive.button_reply.id,

    // list replies in message.interactive.list_reply.id,

    // and plain text in message.text.body.

    let userInput = '';

    let inputType = message.type;

    if (message.type === 'text') {

        userInput = message.text.body.trim();

    } else if (message.type === 'interactive') {

        if (message.interactive.type === 'button_reply') {

            userInput = message.interactive.button_reply.title;

            inputType = 'button';

        } else if (message.interactive.type === 'list_reply') {

            userInput = message.interactive.list_reply.id;

            inputType = 'list';

        } else if (message.interactive.type === 'nfm_reply') {

            // This is a WhatsApp Flow response — the booking form data comes back here

            userInput = message.interactive.nfm_reply.response_json;

            inputType = 'flow_response';

        }

    } else if (message.type === 'location') {

        userInput = `${message.location.latitude},${message.location.longitude}`;

        inputType = 'location';

    }

    logger.info('Routing message', { phone, inputType, input: userInput.substring(0, 100) });

    // Ensure the user exists in our database

    await query(

        `INSERT INTO users (phone, name) VALUES ($1, $2)

         ON CONFLICT (phone) DO UPDATE SET name = COALESCE($2, users.name), updated_at = NOW()`,

        [phone, userName]

    );

    // CHECK 1: Global keywords (always take priority)

    const lowerInput = userInput.toLowerCase();

    const globalAction = GLOBAL_KEYWORDS[lowerInput];

    if (globalAction === 'main_menu' || globalAction === 'greeting') {

        await clearSession(phone);

        return welcome.showMainMenu(phone, userName);

    }

    if (globalAction === 'support') {

        await clearSession(phone);

        return support.start(phone);

    }

    if (globalAction === 'wallet') {

        await clearSession(phone);

        return wallet.start(phone);

    }

    if (globalAction === 'mybookings') {

        await clearSession(phone);

        return mybookings.start(phone);

    }

    if (globalAction === 'cancel_flow') {

        await clearSession(phone);

        return sendButtons(phone, 'No problem, I\'ve cancelled that. What would you like to do?', [

            { id: 'browse', title: 'Browse Events' },

            { id: 'search', title: 'Search Event' },

            { id: 'bookings', title: 'My Bookings' }

        ]);

    }

    // CHECK 2: Active session — route to the flow's step handler

    const session = await getSession(phone);

    if (session && session.flow && FLOW_HANDLERS[session.flow]) {

        return FLOW_HANDLERS[session.flow](phone, userInput, inputType, session);

    }

    // CHECK 3: Handle WhatsApp Flow responses (booking form completed)

    if (inputType === 'flow_response') {

        return booking.handleFlowResponse(phone, userInput);

    }

    // CHECK 4: Button taps from the main menu

    if (inputType === 'button') {

        if (userInput.includes('Browse')) return browse.start(phone);

        if (userInput.includes('Search')) return search.start(phone);

        if (userInput.includes('Bookings')) return mybookings.start(phone);

        if (userInput.includes('Near Me')) return browse.startNearMe(phone);

        if (userInput.includes('Wallet')) return wallet.start(phone);

        if (userInput.includes('Help')) return support.start(phone);

    }

    // CHECK 5: Free-text — treat it as a search query

    if (userInput.length > 2) {

        return search.handleFreeText(phone, userInput);

    }

    // FALLBACK: Show the main menu

    return welcome.showMainMenu(phone, userName);

}

module.exports = { routeMessage };
