// Direct Meta API template management — no BSP needed

const axios = require('axios');

const logger = require('../utils/logger');

const WABA_ID = process.env.WHATSAPP_BUSINESS_ACCOUNT_ID;

const TOKEN = process.env.WHATSAPP_TOKEN;

const BASE = `https://graph.facebook.com/v21.0/${WABA_ID}/message_templates`;

// Create a new template and submit it for Meta's approval

async function createTemplate(name, category, language, components) {

    // category: 'UTILITY' or 'MARKETING'

    // components: array of {type: 'HEADER'|'BODY'|'FOOTER'|'BUTTONS', ...}

    const response = await axios.post(BASE, {

        name,

        category,

        language,

        components

    }, {

        headers: { 'Authorization': `Bearer ${TOKEN}` }

    });

    logger.info('Template submitted for approval', { name, id: response.data.id });

    return response.data;

}

// List all templates and their approval status

async function listTemplates() {

    const response = await axios.get(BASE, {

        headers: { 'Authorization': `Bearer ${TOKEN}` },

        params: { limit: 100 }

    });

    return response.data.data;

}

// Delete a template by name

async function deleteTemplate(name) {

    await axios.delete(BASE, {

        headers: { 'Authorization': `Bearer ${TOKEN}` },

        params: { name }

    });

    logger.info('Template deleted', { name });

}

// Convenience: create the booking confirmation template

async function createBookingConfirmationTemplate() {

    return createTemplate(

        'tunai_booking_confirmed',

        'UTILITY',

        'en',

        [

            {

                type: 'HEADER',

                format: 'TEXT',

                text: 'Booking Confirmed!'

            },

            {

                type: 'BODY',

                text: '🎫 {{1}}\n📅 {{2}}\n📍 {{3}}\n🎟️ {{4}}\n💰 Paid: ₹{{5}} via {{6}}\n📧 Booking ID: {{7}}\n\nShow your QR code at the venue for entry.',

                example: {

                    body_text: [['Arijit Singh Live', 'Sat, 18 Apr · 7:00 PM', 'JLN Stadium, Delhi', 'VIP × 2', '8627', 'UPI', 'TUN-240418-8842']]

                }

            },

            {

                type: 'BUTTONS',

                buttons: [

                    { type: 'QUICK_REPLY', text: 'View Booking' },

                    { type: 'QUICK_REPLY', text: 'Get Directions' }

                ]

            }

        ]

    );

}

// Convenience: create the event reminder template

async function createReminderTemplate() {

    return createTemplate(

        'tunai_reminder_24h',

        'UTILITY',

        'en',

        [

            {

                type: 'BODY',

                text: '⏰ Reminder: {{1}} is tomorrow!\n\n📅 {{2}}\n📍 {{3}}\n🚪 Gates open at {{4}}\n\nSee you there!',

                example: {

                    body_text: [['Arijit Singh Live', 'Sat, 18 Apr · 7:00 PM', 'JLN Stadium, Delhi', '5:30 PM']]

                }

            },

            {

                type: 'BUTTONS',

                buttons: [

                    { type: 'QUICK_REPLY', text: 'Open Ticket' },

                    { type: 'QUICK_REPLY', text: 'Get Directions' }

                ]

            }

        ]

    );

}

module.exports = {

    createTemplate, listTemplates, deleteTemplate,

    createBookingConfirmationTemplate, createReminderTemplate

};


