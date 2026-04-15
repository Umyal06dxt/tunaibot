// Handles first-time onboarding and the main menu for returning users

const { setSession, clearSession } = require('../services/session');

const { sendText, sendButtons, sendImage, sendList } = require('../services/whatsapp');

const { query } = require('../config/database');

async function showMainMenu(phone, userName = null) {

    // Check if this is a first-time user (no city set = needs onboarding)

    const { rows } = await query('SELECT city, interests FROM users WHERE phone = $1', [phone]);

    const user = rows[0];

    if (!user || !user.city) {

        return startOnboarding(phone, userName);

    }

    // Returning user — show personalized main menu

    const greeting = userName ? `Welcome back, ${userName.split(' ')[0]}!` : 'Welcome back!';

    await sendButtons(phone, `${greeting} What would you like to do?`, [

        { id: 'browse', title: 'Browse Events' },

        { id: 'search', title: 'Search Event' },

        { id: 'bookings', title: 'My Bookings' }

    ]);

}

async function startOnboarding(phone, userName) {

    const name = userName ? userName.split(' ')[0] : 'there';

    await sendText(phone,

        `Hey ${name}! Welcome to *Tunai* — your one-stop shop for discovering and booking the best events around you.\n\n` +

        `I can find concerts, comedy shows, food fests, workshops and more — and you can book tickets right here in WhatsApp.`

    );

    await setSession(phone, { flow: 'welcome', step: 'ask_city' });

    await sendButtons(phone, 'First, which city are you in? This helps me show you events that matter.', [

        { id: 'delhi', title: 'Delhi NCR' },

        { id: 'mumbai', title: 'Mumbai' },

        { id: 'bangalore', title: 'Bangalore' }

    ]);

}

async function handleStep(phone, input, inputType, session) {

    switch (session.step) {

        case 'ask_city': {

            // Parse the city from button tap or free text

            const cityMap = {

                'delhi': 'Delhi', 'delhi ncr': 'Delhi', 'mumbai': 'Mumbai',

                'bangalore': 'Bangalore', 'bengaluru': 'Bangalore'

            };

            const city = cityMap[input.toLowerCase()] || input;

            await query('UPDATE users SET city = $1 WHERE phone = $2', [city, phone]);

            await setSession(phone, { flow: 'welcome', step: 'ask_interests', city });

            await sendList(phone,

                `Great, ${city} it is! Now pick the categories you\'re into (you can always change these later):`,

                'Pick interests',

                [{

                    title: 'Categories',

                    rows: [

                        { id: 'music', title: 'Music', description: 'Concerts, festivals, DJ nights' },

                        { id: 'comedy', title: 'Comedy', description: 'Stand-up, improv, open mics' },

                        { id: 'sports', title: 'Sports', description: 'Matches, marathons, fitness' },

                        { id: 'theatre', title: 'Theatre', description: 'Plays, musicals, drama' },

                        { id: 'food', title: 'Food & Drink', description: 'Food fests, tastings, pop-ups' },

                        { id: 'nightlife', title: 'Nightlife', description: 'Club nights, bar events' },

                        { id: 'workshops', title: 'Workshops', description: 'Art, tech, wellness classes' },

                        { id: 'kids', title: 'Kids & Family', description: 'Shows, activities, outings' }

                    ]

                }]

            );

            break;

        }

        case 'ask_interests': {

            // Save whatever category they picked (they can add more later)

            const interest = input.toLowerCase();

            await query(

                'UPDATE users SET interests = array_append(interests, $1) WHERE phone = $2',

                [interest, phone]

            );

            await clearSession(phone);

            await sendText(phone, 'You\'re all set! Let\'s find you something amazing.');

            await showMainMenu(phone);

            break;

        }

        default:

            await clearSession(phone);

            await showMainMenu(phone);

    }

}

module.exports = { showMainMenu, startOnboarding, handleStep };
