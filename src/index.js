// Main entry point — sets up Express, connects databases, registers routes

require('dotenv').config();

const express = require('express');

const helmet = require('helmet');

const logger = require('./utils/logger');

const { connectRedis } = require('./config/redis');

const whatsappWebhook = require('./webhooks/whatsapp');

const razorpayWebhook = require('./webhooks/razorpay');

const flowEndpoint = require('./whatsapp-flows/endpoint');

const app = express();

// Security middleware

app.use(helmet());

// IMPORTANT: the WhatsApp webhook needs the raw body for signature verification,

// so we use express.json() on most routes but raw on the webhook

app.use('/webhook/whatsapp', express.raw({ type: 'application/json' }));

app.use('/webhook/razorpay', express.raw({ type: 'application/json' }));

app.use('/qr', express.static(path.join(__dirname, '../public/qr')));

app.use(express.json());

// Health check — load balancers and uptime monitors hit this

app.get('/health', (req, res) => res.json({ status: 'ok', timestamp: new Date().toISOString() }));

// WhatsApp webhook routes (verification + message handling)

app.get('/webhook/whatsapp', whatsappWebhook.verify);

app.post('/webhook/whatsapp', whatsappWebhook.handle);

// Razorpay payment webhook

app.post('/webhook/razorpay', razorpayWebhook.handle);

// WhatsApp Flows dynamic endpoint (the booking form screens)

app.post('/flows/tunai-booking', flowEndpoint.handle);

// Start the server

const PORT = process.env.PORT || 3000;

const start = async () => {

    try {

        await connectRedis();

        logger.info('Redis connected');

        app.listen(PORT, () => {

            logger.info(`Tunai bot running on port ${PORT}`);

        });

    } catch (err) {

        logger.error('Failed to start server', { error: err.message });

        process.exit(1);

    }

};

start();
