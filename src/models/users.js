const db = require('../config/database');

async function upsert({ phone, name }) {
  const { rows } = await db.query(
    `INSERT INTO users (phone, name)
     VALUES ($1, $2)
     ON CONFLICT (phone) DO UPDATE SET updated_at = NOW()
     RETURNING *`,
    [phone, name || null]
  );
  return rows[0];
}

async function findByPhone(phone) {
  const { rows } = await db.query('SELECT * FROM users WHERE phone = $1', [phone]);
  return rows[0] || null;
}

async function updateWalletBalance(phone, amount) {
  const { rows } = await db.query(
    `UPDATE users SET wallet_balance = wallet_balance + $2, updated_at = NOW()
     WHERE phone = $1
     RETURNING *`,
    [phone, amount]
  );
  return rows[0] || null;
}

module.exports = { upsert, findByPhone, updateWalletBalance };
