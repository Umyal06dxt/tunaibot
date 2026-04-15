// Conversation state management in Redis

const { redis } = require('../config/redis');

const logger = require('../utils/logger');

// How long to keep a session alive before auto-clearing (30 minutes of inactivity)

const SESSION_TTL = 30 * 60;

// Get the current session for a user. Returns null if no active session.

async function getSession(phone) {

    const data = await redis.get(`session:${phone}`);

    if (!data) return null;

    return JSON.parse(data);

}

// Save the session, resetting the TTL (keeps it alive for another 30 min)

async function setSession(phone, session) {

    await redis.set(`session:${phone}`, JSON.stringify(session), { EX: SESSION_TTL });

}

// Clear the session entirely (user tapped "Home" or flow completed)

async function clearSession(phone) {

    await redis.del(`session:${phone}`);

}

// Convenience: update specific fields in the session without overwriting the whole thing

async function updateSession(phone, updates) {

    const session = await getSession(phone) || {};

    const merged = { ...session, ...updates };

    await setSession(phone, merged);

    return merged;

}

module.exports = { getSession, setSession, clearSession, updateSession };

