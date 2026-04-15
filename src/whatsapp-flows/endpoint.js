const express = require('express');
const router = express.Router();
const crypto = require('crypto');
const logger = require('../utils/logger');
const Events = require('../models/events');

// Decrypt WhatsApp Flow request
function decryptRequest(body) {
  // Implement AES-GCM decryption using WHATSAPP_FLOW_PRIVATE_KEY
  // Reference: https://developers.facebook.com/docs/whatsapp/flows/guides/endpoint
  const { encrypted_aes_key, encrypted_flow_data, initial_vector } = body;

  const privateKey = crypto.createPrivateKey(process.env.WHATSAPP_FLOW_PRIVATE_KEY);
  const aesKey = crypto.privateDecrypt(
    { key: privateKey, padding: crypto.constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' },
    Buffer.from(encrypted_aes_key, 'base64')
  );

  const iv = Buffer.from(initial_vector, 'base64');
  const encryptedData = Buffer.from(encrypted_flow_data, 'base64');
  const TAG_LENGTH = 16;
  const encryptedBody = encryptedData.subarray(0, -TAG_LENGTH);
  const tag = encryptedData.subarray(-TAG_LENGTH);

  const decipher = crypto.createDecipheriv('aes-128-gcm', aesKey, iv);
  decipher.setAuthTag(tag);
  const decryptedBody = Buffer.concat([decipher.update(encryptedBody), decipher.final()]);

  return { decryptedBody: JSON.parse(decryptedBody.toString()), aesKey, iv };
}

function encryptResponse(response, aesKey, iv) {
  const flipped = Buffer.alloc(iv.length);
  for (let i = 0; i < iv.length; i++) flipped[i] = iv[i] ^ 0xff;

  const cipher = crypto.createCipheriv('aes-128-gcm', aesKey, flipped);
  const encryptedResponse = Buffer.concat([
    cipher.update(JSON.stringify(response)),
    cipher.final(),
    cipher.getAuthTag(),
  ]);

  return encryptedResponse.toString('base64');
}

// Flow endpoint handler
router.post('/booking', async (req, res) => {
  try {
    let requestBody;
    let aesKey, iv;

    if (process.env.WHATSAPP_FLOW_PRIVATE_KEY) {
      const decrypted = decryptRequest(req.body);
      requestBody = decrypted.decryptedBody;
      aesKey = decrypted.aesKey;
      iv = decrypted.iv;
    } else {
      requestBody = req.body; // plaintext for local testing
    }

    const { action, screen, data, version, flow_token } = requestBody;
    logger.info(`Flow action: ${action}, screen: ${screen}`);

    let response;

    if (action === 'ping') {
      response = { data: { status: 'active' } };
    } else if (action === 'INIT') {
      const eventId = data?.event_id;
      const event = eventId ? await Events.findById(eventId) : null;

      response = {
        screen: 'BOOKING_FORM',
        data: {
          event_id: event?.id || '',
          event_name: event?.name || '',
          event_date: event?.date || '',
          price: event?.price || 0,
        },
      };
    } else if (action === 'data_exchange') {
      // Validate and process form submission
      response = {
        screen: 'CONFIRM',
        data: {
          seats: data.seats,
          total: (data.price * data.seats).toFixed(2),
          name: data.name,
          email: data.email,
        },
      };
    } else {
      response = { data: {} };
    }

    if (aesKey && iv) {
      return res.send(encryptResponse(response, aesKey, iv));
    }
    res.json(response);
  } catch (err) {
    logger.error('Flow endpoint error', err);
    res.sendStatus(500);
  }
});

module.exports = router;
