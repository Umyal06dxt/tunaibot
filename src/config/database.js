// PostgreSQL connection pool — all queries go through this

const { Pool } = require('pg');

const logger = require('../utils/logger');

const pool = new Pool({

    connectionString: process.env.DATABASE_URL,

    // In production, use SSL for managed databases

    ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false,

    max: 20,        // max connections in pool

    idleTimeoutMillis: 30000

});

pool.on('error', (err) => {

    logger.error('Unexpected database error', { error: err.message });

});

// Helper function that handles the connection lifecycle for you

const query = async (text, params) => {

    const start = Date.now();

    const result = await pool.query(text, params);

    const duration = Date.now() - start;

    logger.debug('Executed query', { text: text.substring(0, 80), duration, rows: result.rowCount });

    return result;

};

module.exports = { pool, query };

