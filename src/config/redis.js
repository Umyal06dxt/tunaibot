// Redis client for session state and as the BullMQ backend

const { createClient } = require('redis');

const logger = require('../utils/logger');

const redis = createClient({ url: process.env.REDIS_URL });

redis.on('error', (err) => logger.error('Redis error', { error: err.message }));

redis.on('connect', () => logger.info('Connected to Redis'));

// Connect on import — the rest of the app awaits this

const connectRedis = async () => {

    await redis.connect();

};

module.exports = { redis, connectRedis };
