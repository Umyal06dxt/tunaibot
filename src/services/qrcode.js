// Generates QR code images for booking tickets

const QRCode = require('qrcode');

const fs = require('fs');

const path = require('path');

const logger = require('../utils/logger');

// In production, you'd upload the QR image to S3/Cloudflare R2 and return the URL.

// For simplicity, this generates it locally and serves via Express static.

async function generateQRCode(bookingId) {

    const qrData = JSON.stringify({

        booking_id: bookingId,

        verify_url: `${process.env.BASE_URL}/verify/${bookingId}`

    });

    const dir = path.join(__dirname, '../../public/qr');

    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

    const filePath = path.join(dir, `${bookingId}.png`);

    await QRCode.toFile(filePath, qrData, {

        width: 400,

        margin: 2,

        color: { dark: '#000000', light: '#ffffff' }

    });

    logger.info('QR code generated', { bookingId });

    return `${process.env.BASE_URL}/qr/${bookingId}.png`;

}

module.exports = { generateQRCode };

