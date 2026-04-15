CREATE TABLE IF NOT EXISTS users (

    phone VARCHAR(20) PRIMARY KEY,           -- WhatsApp phone number (with country code)

    name VARCHAR(100),

    city VARCHAR(50),

    language VARCHAR(10) DEFAULT 'en',        -- en, hi, pa

    interests TEXT[] DEFAULT '{}',            -- array of category slugs

    wallet_balance INTEGER DEFAULT 0,         -- stored in paisa (₹1 = 100)

    reward_points INTEGER DEFAULT 0,

    created_at TIMESTAMPTZ DEFAULT NOW(),

    updated_at TIMESTAMPTZ DEFAULT NOW()

);

-- Venues table: physical locations where events happen

CREATE TABLE IF NOT EXISTS venues (

    id SERIAL PRIMARY KEY,

    name VARCHAR(200) NOT NULL,

    address TEXT,

    city VARCHAR(50) NOT NULL,

    latitude DECIMAL(10, 7),

    longitude DECIMAL(10, 7),

    capacity INTEGER,

    type VARCHAR(20) DEFAULT 'indoor',       -- indoor, outdoor, hybrid

    created_at TIMESTAMPTZ DEFAULT NOW()

);

-- Organizers table: people who list events on Tunai

CREATE TABLE IF NOT EXISTS organizers (

    id SERIAL PRIMARY KEY,

    phone VARCHAR(20) UNIQUE NOT NULL,

    business_name VARCHAR(200),

    gstin VARCHAR(20),

    bank_account_number VARCHAR(30),

    bank_ifsc VARCHAR(15),

    kyc_status VARCHAR(20) DEFAULT 'pending', -- pending, verified, rejected

    commission_rate DECIMAL(4, 2) DEFAULT 5.00, -- percentage

    created_at TIMESTAMPTZ DEFAULT NOW()

);

-- Events table: the core entity

CREATE TABLE IF NOT EXISTS events (

    id SERIAL PRIMARY KEY,

    organizer_id INTEGER REFERENCES organizers(id),

    venue_id INTEGER REFERENCES venues(id),

    name VARCHAR(300) NOT NULL,

    slug VARCHAR(300),                        -- URL-friendly name for search

    category VARCHAR(50) NOT NULL,            -- music, comedy, sports, theatre, etc.

    description TEXT,

    poster_url TEXT,                           -- URL to the event poster image

    start_time TIMESTAMPTZ NOT NULL,

    end_time TIMESTAMPTZ,

    age_restriction INTEGER DEFAULT 0,        -- 0 means no restriction

    tags TEXT[] DEFAULT '{}',

    custom_fields JSONB DEFAULT '[]',         -- organizer-defined form fields

    status VARCHAR(20) DEFAULT 'draft',       -- draft, live, paused, completed, cancelled

    created_at TIMESTAMPTZ DEFAULT NOW(),

    updated_at TIMESTAMPTZ DEFAULT NOW()

);

-- Full-text search index on events for smart search

CREATE INDEX IF NOT EXISTS idx_events_search ON events

    USING gin(to_tsvector('english', name || ' ' || COALESCE(description, '') || ' ' || category));

CREATE INDEX IF NOT EXISTS idx_events_city_status ON events(status)

    INCLUDE (category);

CREATE INDEX IF NOT EXISTS idx_events_start_time ON events(start_time);

-- Ticket tiers: pricing levels for each event

CREATE TABLE IF NOT EXISTS ticket_tiers (

    id SERIAL PRIMARY KEY,

    event_id INTEGER REFERENCES events(id) ON DELETE CASCADE,

    name VARCHAR(100) NOT NULL,               -- VIP, Gold, Silver, General

    price INTEGER NOT NULL,                   -- stored in paisa

    description TEXT,                         -- perks description

    total_quantity INTEGER NOT NULL,

    sold_quantity INTEGER DEFAULT 0,

    sort_order INTEGER DEFAULT 0,             -- display ordering

    created_at TIMESTAMPTZ DEFAULT NOW()

);

-- Add-ons: optional extras for events

CREATE TABLE IF NOT EXISTS event_addons (

    id SERIAL PRIMARY KEY,

    event_id INTEGER REFERENCES events(id) ON DELETE CASCADE,

    name VARCHAR(100) NOT NULL,

    price INTEGER NOT NULL,                   -- paisa

    description TEXT,

    max_per_booking INTEGER DEFAULT 10,

    created_at TIMESTAMPTZ DEFAULT NOW()

);

-- Coupons

CREATE TABLE IF NOT EXISTS coupons (

    id SERIAL PRIMARY KEY,

    code VARCHAR(50) UNIQUE NOT NULL,

    discount_type VARCHAR(10) NOT NULL,       -- flat or percent

    discount_value INTEGER NOT NULL,          -- paisa for flat, percentage for percent

    min_order_value INTEGER DEFAULT 0,        -- minimum cart value in paisa

    max_uses INTEGER DEFAULT 100,

    used_count INTEGER DEFAULT 0,

    event_id INTEGER REFERENCES events(id),   -- NULL means global coupon

    valid_from TIMESTAMPTZ DEFAULT NOW(),

    valid_until TIMESTAMPTZ,

    created_at TIMESTAMPTZ DEFAULT NOW()

);

-- Bookings: the money-making table

CREATE TABLE IF NOT EXISTS bookings (

    id VARCHAR(20) PRIMARY KEY,               -- TUN-YYMMDD-XXXX format

    user_phone VARCHAR(20) REFERENCES users(phone),

    event_id INTEGER REFERENCES events(id),

    tier_id INTEGER REFERENCES ticket_tiers(id),

    quantity INTEGER NOT NULL,

    addons JSONB DEFAULT '[]',                -- [{addon_id, name, price, qty}]

    custom_field_responses JSONB DEFAULT '{}', -- {field_name: value}

    coupon_code VARCHAR(50),

    subtotal INTEGER NOT NULL,                -- paisa

    gst INTEGER NOT NULL,                     -- paisa (18% of subtotal)

    discount INTEGER DEFAULT 0,               -- paisa

    total INTEGER NOT NULL,                   -- paisa

    payment_method VARCHAR(20),               -- upi, card, wallet

    payment_id VARCHAR(100),                  -- razorpay payment ID

    payment_status VARCHAR(20) DEFAULT 'pending', -- pending, paid, failed, refunded

    booking_status VARCHAR(20) DEFAULT 'reserved', -- reserved, confirmed, cancelled, completed

    qr_code_url TEXT,

    reserved_until TIMESTAMPTZ,               -- 10 min hold during payment

    created_at TIMESTAMPTZ DEFAULT NOW(),

    updated_at TIMESTAMPTZ DEFAULT NOW()

);

CREATE INDEX IF NOT EXISTS idx_bookings_user ON bookings(user_phone);

CREATE INDEX IF NOT EXISTS idx_bookings_event ON bookings(event_id);

CREATE INDEX IF NOT EXISTS idx_bookings_payment_status ON bookings(payment_status);

-- Transactions: wallet and payment history

CREATE TABLE IF NOT EXISTS transactions (

    id SERIAL PRIMARY KEY,

    user_phone VARCHAR(20) REFERENCES users(phone),

    type VARCHAR(20) NOT NULL,                -- booking, refund, wallet_topup, reward

    amount INTEGER NOT NULL,                  -- paisa (positive for credit, negative for debit)

    reference_id VARCHAR(100),                -- booking_id or razorpay_payment_id

    description TEXT,

    created_at TIMESTAMPTZ DEFAULT NOW()

);

-- Message log: tracks every outbound message for analytics and debugging

CREATE TABLE IF NOT EXISTS message_log (

    id SERIAL PRIMARY KEY,

    user_phone VARCHAR(20),

    direction VARCHAR(10) NOT NULL,           -- inbound or outbound

    message_type VARCHAR(20),                 -- text, template, interactive, image, etc.

    template_name VARCHAR(100),               -- if type is template

    wa_message_id VARCHAR(100),               -- WhatsApp's message ID

    status VARCHAR(20) DEFAULT 'sent',        -- sent, delivered, read, failed

    payload JSONB,                            -- full message payload for debugging

    created_at TIMESTAMPTZ DEFAULT NOW()

);

CREATE INDEX IF NOT EXISTS idx_message_log_phone ON message_log(user_phone);

CREATE INDEX IF NOT EXISTS idx_message_log_status ON message_log(status);

-- Alerts: user-created notifications for events they're waiting for

CREATE TABLE IF NOT EXISTS alerts (

    id SERIAL PRIMARY KEY,

    user_phone VARCHAR(20) REFERENCES users(phone),

    query TEXT NOT NULL,                      -- the search terms to watch for

    status VARCHAR(20) DEFAULT 'active',      -- active, triggered, expired

    created_at TIMESTAMPTZ DEFAULT NOW()

);
