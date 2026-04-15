const db = require('../config/database');

async function recordPayment(data) {
  const { rows } = await db.query(
    `INSERT INTO transactions
       (razorpay_order_id, razorpay_payment_id, amount, currency, status)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (razorpay_payment_id) DO UPDATE
       SET status = EXCLUDED.status, updated_at = NOW()
     RETURNING *`,
    [
      data.razorpay_order_id,
      data.razorpay_payment_id,
      data.amount,
      data.currency || 'INR',
      data.status,
    ]
  );
  return rows[0];
}

async function findByPhone(phone, { limit = 10, offset = 0 } = {}) {
  const { rows } = await db.query(
    `SELECT t.*, b.event_id
     FROM transactions t
     JOIN bookings b ON t.razorpay_order_id = b.razorpay_order_id
     WHERE b.phone = $1
     ORDER BY t.created_at DESC
     LIMIT $2 OFFSET $3`,
    [phone, limit, offset]
  );
  return rows;
}

async function findByOrderId(orderId) {
  const { rows } = await db.query(
    'SELECT * FROM transactions WHERE razorpay_order_id = $1',
    [orderId]
  );
  return rows[0] || null;
}

module.exports = { recordPayment, findByPhone, findByOrderId };
