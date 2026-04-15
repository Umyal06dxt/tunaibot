
require('dotenv').config();

const templates = require('../src/services/templates');

async function setup() {

    console.log('Creating booking confirmation template...');

    await templates.createBookingConfirmationTemplate();

    console.log('Creating reminder template...');

    await templates.createReminderTemplate();

    console.log('Done! Check Meta Business Manager for approval status.');

}

setup().catch(console.error);
