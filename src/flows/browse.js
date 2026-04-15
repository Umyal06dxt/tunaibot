// Browse events by category → city → date → results → event detail

const { setSession, updateSession, clearSession } = require('../services/session');

const { sendButtons, sendList, sendImage, sendText, sendFlowMessage } = require('../services/whatsapp');

const { query } = require('../config/database');

const logger = require('../utils/logger');

async function start(phone) {

    await setSession(phone, { flow: 'browse', step: 'select_category' });

    await sendList(phone,

        'What are you in the mood for?',

        'Pick a category',

        [{

            title: 'Event categories',

            rows: [

                { id: 'cat_music', title: 'Music', description: 'Concerts, festivals, DJ nights' },

                { id: 'cat_comedy', title: 'Comedy', description: 'Stand-up, improv, open mics' },

                { id: 'cat_sports', title: 'Sports', description: 'Matches, marathons, fitness events' },

                { id: 'cat_theatre', title: 'Theatre', description: 'Plays, musicals, performances' },

                { id: 'cat_food', title: 'Food & Drink', description: 'Food fests, tastings, pop-ups' },

                { id: 'cat_nightlife', title: 'Nightlife', description: 'Club nights, parties' },

                { id: 'cat_workshops', title: 'Workshops', description: 'Art, tech, wellness' },

                { id: 'cat_kids', title: 'Kids & Family', description: 'Shows, activities, outings' }

            ]

        }]

    );

}

async function handleStep(phone, input, inputType, session) {

    switch (session.step) {

        case 'select_category': {

            const category = input.replace('cat_', '');

            await updateSession(phone, { step: 'select_date', category });

            // Get the user's saved city

            const { rows } = await query('SELECT city FROM users WHERE phone = $1', [phone]);

            const city = rows[0]?.city || 'Delhi';

            await updateSession(phone, { city });

            await sendButtons(phone, `Looking for ${category} events in ${city}. When do you want to go?`, [

                { id: 'date_today', title: 'Today' },

                { id: 'date_weekend', title: 'This Weekend' },

                { id: 'date_month', title: 'This Month' }

            ]);

            break;

        }

        case 'select_date': {

            // Build the date filter based on selection

            let dateFrom = new Date();

            let dateTo = new Date();

            if (input.includes('today') || input.toLowerCase() === 'today') {

                dateTo.setHours(23, 59, 59);

            } else if (input.includes('weekend') || input.toLowerCase().includes('weekend')) {

                // Find next Saturday

                const day = dateFrom.getDay();

                const daysUntilSat = (6 - day + 7) % 7 || 7;

                dateFrom = new Date(dateFrom.getTime() + (day === 0 || day === 6 ? 0 : daysUntilSat) * 86400000);

                dateFrom.setHours(0, 0, 0);

                dateTo = new Date(dateFrom.getTime() + 2 * 86400000); // through Sunday

            } else {

                dateTo.setMonth(dateTo.getMonth() + 1);

            }

            await updateSession(phone, { step: 'view_results', dateFrom: dateFrom.toISOString(), dateTo: dateTo.toISOString() });

            // Query events matching category, city, date, and status

            const { rows: events } = await query(

                `SELECT e.id, e.name, e.start_time, v.name as venue_name,

                        MIN(tt.price) as min_price

                 FROM events e

                 JOIN venues v ON e.venue_id = v.id

                 LEFT JOIN ticket_tiers tt ON tt.event_id = e.id

                 WHERE e.category = $1

                   AND v.city = $2

                   AND e.start_time BETWEEN $3 AND $4

                   AND e.status = 'live'

                 GROUP BY e.id, e.name, e.start_time, v.name

                 ORDER BY e.start_time

                 LIMIT 10`,

                [session.category, session.city, dateFrom, dateTo]

            );

            if (events.length === 0) {

                await sendButtons(phone,

                    `No ${session.category} events found in ${session.city} for that time. Try expanding your search?`,

                    [

                        { id: 'date_month', title: 'This Month' },

                        { id: 'browse_restart', title: 'New Category' },

                        { id: 'menu', title: 'Main Menu' }

                    ]

                );

                return;

            }

            // Format events as a list message

            const rows = events.map(e => ({

                id: `event_${e.id}`,

                title: e.name.substring(0, 24),

                description: `${new Date(e.start_time).toLocaleDateString('en-IN', { weekday: 'short', month: 'short', day: 'numeric' })} · ${e.venue_name} · from ₹${Math.round(e.min_price / 100)}`

            }));

            await sendList(phone,

                `Found *${events.length} ${session.category} events* in ${session.city}:`,

                'View events',

                [{ title: `${session.category} events`, rows }]

            );

            break;

        }

        case 'view_results': {

            // User tapped an event from the list

            const eventId = parseInt(input.replace('event_', ''));

            if (isNaN(eventId)) {

                // They typed something instead — treat as search

                return require('./search').handleFreeText(phone, input);

            }

            await showEventDetail(phone, eventId);

            break;

        }

        case 'event_detail': {

            // Handle button taps on the event detail card

            if (input.includes('Book') || input.includes('book')) {

                return startBookingFlow(phone, session.event_id);

            }

            if (input.includes('Share')) {

                await sendText(phone, `Share this event: ${process.env.BASE_URL}/event/${session.event_id}`);

                return;

            }

            if (input.includes('Save')) {

                await sendText(phone, 'Event saved! I\'ll remind you before it happens.');

                return;

            }

            break;

        }

        default:

            await start(phone);

    }

}

async function showEventDetail(phone, eventId) {

    const { rows } = await query(

        `SELECT e.*, v.name as venue_name, v.address as venue_address,

                v.city as venue_city, v.latitude, v.longitude

         FROM events e

         JOIN venues v ON e.venue_id = v.id

         WHERE e.id = $1`,

        [eventId]

    );

    if (rows.length === 0) {

        return sendText(phone, 'Sorry, that event wasn\'t found. Try searching for something else?');

    }

    const event = rows[0];

    // Get price range

    const { rows: tiers } = await query(

        'SELECT MIN(price) as min_price, MAX(price) as max_price FROM ticket_tiers WHERE event_id = $1',

        [eventId]

    );

    const minPrice = Math.round((tiers[0]?.min_price || 0) / 100);

    const maxPrice = Math.round((tiers[0]?.max_price || 0) / 100);

    // Send event poster if available

    if (event.poster_url) {

        await sendImage(phone, event.poster_url, event.name);

    }

    // Format the date nicely

    const dateStr = new Date(event.start_time).toLocaleDateString('en-IN', {

        weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'

    });

    const timeStr = new Date(event.start_time).toLocaleTimeString('en-IN', {

        hour: '2-digit', minute: '2-digit'

    });

    // Build the detail message

    const detail = [

        `*${event.name}*\n`,

        `📅 ${dateStr} · ${timeStr}`,

        `📍 ${event.venue_name}, ${event.venue_city}`,

        event.end_time ? `⏱ Duration: ~${Math.round((new Date(event.end_time) - new Date(event.start_time)) / 3600000)}h` : '',

        `💰 ₹${minPrice}${maxPrice > minPrice ? ` – ₹${maxPrice}` : ''}`,

        event.age_restriction > 0 ? `🔞 ${event.age_restriction}+ only` : '',

        '',

        event.description || ''

    ].filter(Boolean).join('\n');

    await sendText(phone, detail);

    await updateSession(phone, { step: 'event_detail', event_id: eventId });

    await sendButtons(phone, 'What would you like to do?', [

        { id: 'book', title: '🎫 Book Tickets' },

        { id: 'share', title: '📤 Share Event' },

        { id: 'save', title: '❤️ Save' }

    ]);

}

// This triggers the WhatsApp Flow (the in-app booking form)

async function startBookingFlow(phone, eventId) {

    // Store the event ID in session so we can retrieve it when the Flow completes

    await updateSession(phone, { flow: 'booking', step: 'awaiting_flow', event_id: eventId });

    // You'll need to create the Flow in Meta's dashboard and get its ID.

    // The Flow ID is a numeric string like "1234567890".

    const FLOW_ID = process.env.WHATSAPP_BOOKING_FLOW_ID;

    // Generate a unique flow token for this booking attempt

    const flowToken = `ft_${phone}_${eventId}_${Date.now()}`;

    await sendFlowMessage(

        phone,

        'Tap the button below to select your tickets, add-ons, and customise your booking. You\'ll come back here to pay!',

        FLOW_ID,

        flowToken,

        'SELECT_TICKETS',

        { event_id: eventId, user_phone: phone }

    );

}

// Also export for use by the search flow when it finds a match

async function startNearMe(phone) {

    await setSession(phone, { flow: 'browse', step: 'near_me' });

    await sendText(phone, 'Share your live location and I\'ll find events near you!');

}

module.exports = { start, handleStep, showEventDetail, startBookingFlow, startNearMe };
