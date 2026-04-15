// All outbound messaging to WhatsApp users via Meta Cloud API

const axios = require('axios');

const logger = require('../utils/logger');

const { query } = require('../config/database');

const API_URL = `https://graph.facebook.com/v21.0/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`;

const HEADERS = {

    'Authorization': `Bearer ${process.env.WHATSAPP_TOKEN}`,

    'Content-Type': 'application/json'

};

// Core send function — every other function calls this

async function sendMessage(to, messagePayload) {

    const payload = {

        messaging_product: 'whatsapp',

        to: to,

        ...messagePayload

    };

    try {

        const response = await axios.post(API_URL, payload, { headers: HEADERS });

        const messageId = response.data.messages?.[0]?.id;

        // Log the outbound message

        await query(

            'INSERT INTO message_log (user_phone, direction, message_type, wa_message_id, payload) VALUES ($1, $2, $3, $4, $5)',

            [to, 'outbound', messagePayload.type, messageId, JSON.stringify(payload)]

        );

        return messageId;

    } catch (err) {

        const errorData = err.response?.data?.error || err.message;

        logger.error('Failed to send message', { to, error: errorData });

        throw err;

    }

}

// Send a plain text message

async function sendText(to, text) {

    return sendMessage(to, {

        type: 'text',

        text: { body: text }

    });

}

// Send interactive buttons (max 3 buttons, each max 20 chars)

async function sendButtons(to, bodyText, buttons, headerText = null) {

    const message = {

        type: 'interactive',

        interactive: {

            type: 'button',

            body: { text: bodyText },

            action: {

                buttons: buttons.map((btn, i) => ({

                    type: 'reply',

                    reply: { id: `btn_${i}_${btn.id || i}`, title: btn.title.substring(0, 20) }

                }))

            }

        }

    };

    if (headerText) {

        message.interactive.header = { type: 'text', text: headerText };

    }

    return sendMessage(to, message);

}

// Send a list message (up to 10 rows across up to 10 sections)

async function sendList(to, bodyText, buttonLabel, sections) {

    return sendMessage(to, {

        type: 'interactive',

        interactive: {

            type: 'list',

            body: { text: bodyText },

            action: {

                button: buttonLabel.substring(0, 20),

                sections: sections.map(section => ({

                    title: section.title,

                    rows: section.rows.map(row => ({

                        id: row.id,

                        title: row.title.substring(0, 24),

                        description: row.description?.substring(0, 72) || ''

                    }))

                }))

            }

        }

    });

}

// Send an image message (URL-based)

async function sendImage(to, imageUrl, caption = '') {

    return sendMessage(to, {

        type: 'image',

        image: { link: imageUrl, caption: caption }

    });

}

// Send a location pin

async function sendLocation(to, lat, lng, name, address) {

    return sendMessage(to, {

        type: 'location',

        location: { latitude: lat, longitude: lng, name: name, address: address }

    });

}

// Send a document (PDF tickets, etc.)

async function sendDocument(to, documentUrl, filename, caption = '') {

    return sendMessage(to, {

        type: 'document',

        document: { link: documentUrl, filename: filename, caption: caption }

    });

}

// Send a pre-approved template message (for out-of-session notifications)

async function sendTemplate(to, templateName, languageCode, components = []) {

    return sendMessage(to, {

        type: 'template',

        template: {

            name: templateName,

            language: { code: languageCode },

            components: components

        }

    });

}

// Send a WhatsApp Flow trigger (opens the booking form)

async function sendFlowMessage(to, bodyText, flowId, flowToken, screenId = 'SELECT_TICKETS', flowData = {}) {

    return sendMessage(to, {

        type: 'interactive',

        interactive: {

            type: 'flow',

            body: { text: bodyText },

            action: {

                name: 'flow',

                parameters: {

                    flow_message_version: '3',

                    flow_id: flowId,

                    flow_cta: 'Open booking form',

                    flow_action: 'data_exchange',

                    mode: 'published',

                    flow_action_payload: {

                        screen: screenId,

                        data: flowData

                    }

                }

            }

        }

    });

}

// Mark a message as "read" (shows blue ticks to the user)

async function markAsRead(messageId) {

    try {

        await axios.post(API_URL, {

            messaging_product: 'whatsapp',

            status: 'read',

            message_id: messageId

        }, { headers: HEADERS });

    } catch (err) {

        // Non-critical — don't throw, just log

        logger.debug('Failed to mark as read', { messageId });

    }

}

module.exports = {

    sendText, sendButtons, sendList, sendImage,

    sendLocation, sendDocument, sendTemplate,

    sendFlowMessage, markAsRead

};
