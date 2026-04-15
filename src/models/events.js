const db = require('../config/database');

async function listUpcoming({ limit = 10, offset = 0 } = {}) {
  const { rows } = await db.query(
    `SELECT * FROM events
     WHERE date >= NOW() AND is_active = true
     ORDER BY date ASC
     LIMIT $1 OFFSET $2`,
    [limit, offset]
  );
  return rows;
}

async function findById(id) {
  const { rows } = await db.query('SELECT * FROM events WHERE id = $1', [id]);
  return rows[0] || null;
}

async function search(query) {
  const { rows } = await db.query(
    `SELECT * FROM events
     WHERE (name ILIKE $1 OR description ILIKE $1 OR tags::text ILIKE $1)
       AND date >= NOW() AND is_active = true
     ORDER BY date ASC
     LIMIT 10`,
    [`%${query}%`]
  );
  return rows;
}

async function findByCategory(category) {
  const { rows } = await db.query(
    `SELECT * FROM events
     WHERE category = $1 AND date >= NOW() AND is_active = true
     ORDER BY date ASC`,
    [category]
  );
  return rows;
}

module.exports = { listUpcoming, findById, search, findByCategory };
