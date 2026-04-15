// Handles all incoming WhatsApp messages and status updates

const crypto = require('crypto');

const logger = require('../utils/logger');

const { routeMessage } = require('../flows/router');

const { query } = require('../config/database');

// GET handler: Meta verifies your webhook URL by sending a challenge

const verify = (req, res) => {

    const mode = req.query['hub.mode'];

    const token = req.query['hub.verify_token'];

    const challenge = req.query['hub.challenge'];

    // Check that the mode is 'subscribe' and the token matches what you set in .env

    if (mode === 'subscribe' && token === process.env.WHATSAPP_VERIFY_TOKEN) {

        logger.info('Webhook verified successfully');

        return res.status(200).send(challenge);

    }

    logger.warn('Webhook verification failed', { mode, token });

    return res.sendStatus(403);

};

// POST handler: processes every incoming message and status update

const handle = async (req, res) => {

    // STEP 1: Verify the signature to ensure this is genuinely from Meta.

    // The raw body was preserved by express.raw() middleware in index.js.

    const signature = req.headers['x-hub-signature-256'];

    if (!signature) {

        logger.warn('Missing signature header');

        return res.sendStatus(401);

    }

    const rawBody = req.body;

    const expectedSignature = 'sha256=' + crypto

        .createHmac('sha256', process.env.WHATSAPP_APP_SECRET)

        .update(rawBody)

        .digest('hex');

    if (signature !== expectedSignature) {

        logger.warn('Invalid webhook signature');

        return res.sendStatus(401);

    }

    // STEP 2: Always respond 200 immediately. Meta expects a fast response —

    // if you take more than 20 seconds, it retries and you get duplicate messages.

    // We process the message asynchronously after responding.

    res.sendStatus(200);

    // STEP 3: Parse the payload

    const body = JSON.parse(rawBody.toString());

    try {

        // The payload structure: body.entry[].changes[].value

        // Each "value" contains either messages[] or statuses[]

        const entries = body.entry || [];

        for (const entry of entries) {

            const changes = entry.changes || [];

            for (const change of changes) {

                const value = change.value;

                // Handle incoming messages

                if (value.messages && value.messages.length > 0) {

                    for (const message of value.messages) {

                        const from = message.from;     // sender's phone number

                        const type = message.type;     // text, interactive, image, location, etc.

                        // Extract the user's display name from the contacts array

                        const contact = (value.contacts || [])[0];

                        const userName = contact?.profile?.name || null;

                        // Log the inbound message

                        logger.info('Received message', { from, type, id: message.id });

                        // Log to database for analytics

                        await query(

                            'INSERT INTO message_log (user_phone, direction, message_type, wa_message_id, payload) VALUES ($1, $2, $3, $4, $5)',

                            [from, 'inbound', type, message.id, JSON.stringify(message)]

                        );

                        // Route to the conversation engine

                        await routeMessage(from, message, userName);

                    }

                }

                // Handle message status updates (sent, delivered, read, failed)

                if (value.statuses && value.statuses.length > 0) {

                    for (const status of value.statuses) {

                        await query(

                            'UPDATE message_log SET status = $1 WHERE wa_message_id = $2',

                            [status.status, status.id]

                        );

                    }

                }

            }

        }

    } catch (err) {

        // Log but don't crash — we already sent 200, so Meta won't retry

        logger.error('Error processing webhook', { error: err.message, stack: err.stack });

    }

};

module.exports = { verify, handle };
