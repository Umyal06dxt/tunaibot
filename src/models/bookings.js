const db = require('../config/database');

async function create(data) {
  const { rows } = await db.query(
    `INSERT INTO bookings
       (phone, event_id, seats, attendee_name, attendee_email, razorpay_order_id, amount, status)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     RETURNING *`,
    [
      data.phone,
      data.event_id,
      data.seats,
      data.attendee_name,
      data.attendee_email,
      data.razorpay_order_id,
      data.amount,
      data.status || 'pending',
    ]
  );
  return rows[0];
}

async function findByPhone(phone) {
  const { rows } = await db.query(
    `SELECT b.*, e.name AS event_name, e.date AS event_date, e.venue
     FROM bookings b
     JOIN events e ON b.event_id = e.id
     WHERE b.phone = $1
     ORDER BY b.created_at DESC`,
    [phone]
  );
  return rows;
}

async function findById(id) {
  const { rows } = await db.query(
    `SELECT b.*, e.name AS event_name, e.date AS event_date, e.venue
     FROM bookings b
     JOIN events e ON b.event_id = e.id
     WHERE b.id = $1`,
    [id]
  );
  return rows[0] || null;
}

async function confirmByOrderId(orderId) {
  const { rows } = await db.query(
    `UPDATE bookings SET status = 'confirmed', updated_at = NOW()
     WHERE razorpay_order_id = $1
     RETURNING *`,
    [orderId]
  );
  return rows[0] || null;
}

async function markFailedByOrderId(orderId) {
  await db.query(
    `UPDATE bookings SET status = 'failed', updated_at = NOW()
     WHERE razorpay_order_id = $1`,
    [orderId]
  );
}

module.exports = { create, findByPhone, findById, confirmByOrderId, markFailedByOrderId };
