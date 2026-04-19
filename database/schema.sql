-- Astratech Pricing Tool — Database Schema
-- All monetary values in INR unless specified otherwise

CREATE TABLE IF NOT EXISTS materials (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    grade TEXT,
    type TEXT NOT NULL CHECK(type IN ('steel', 'stainless', 'brass', 'aluminium', 'nylon')),
    density REAL NOT NULL,           -- g/cm³
    rate_per_kg REAL NOT NULL,       -- INR
    rate_currency TEXT DEFAULT 'INR',
    last_updated TEXT DEFAULT (datetime('now'))
);

-- Stores standard dimensions per fastener type and size (for weight calc)
CREATE TABLE IF NOT EXISTS standards_library (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    standard_name TEXT NOT NULL,     -- e.g. DIN 933
    product_type TEXT NOT NULL,      -- hex_bolt, socket_screw, hex_nut, flat_washer
    size TEXT NOT NULL,              -- M4, M5, M6 etc.
    thread_diameter_mm REAL NOT NULL,
    thread_pitch_mm REAL NOT NULL,
    head_diameter_mm REAL,           -- null for nuts (use across_flats instead)
    head_height_mm REAL,
    across_flats_mm REAL,            -- s — wrench size
    across_corners_mm REAL,          -- e
    nut_thickness_mm REAL,           -- for nuts only
    washer_outer_diameter_mm REAL,   -- for washers
    washer_inner_diameter_mm REAL,   -- for washers
    washer_thickness_mm REAL         -- for washers
);

-- Manufacturing process rates (cold heading, CNC, stamping, forging, tapping)
CREATE TABLE IF NOT EXISTS process_master (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    process_name TEXT NOT NULL,
    size_bracket TEXT NOT NULL,      -- e.g. 'M4-M10', 'M12-M16', 'M20-M24'
    rate_type TEXT NOT NULL CHECK(rate_type IN ('per_1000pcs', 'per_kg', 'per_hour')),
    rate REAL NOT NULL,              -- INR
    notes TEXT
);

-- Surface treatment rates
CREATE TABLE IF NOT EXISTS plating_master (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    plating_name TEXT NOT NULL,
    rate_per_kg REAL NOT NULL,       -- INR
    min_thickness_um REAL,
    notes TEXT
);

-- All configurable percentages and fixed overheads
CREATE TABLE IF NOT EXISTS overhead_settings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    setting_name TEXT NOT NULL UNIQUE,
    value REAL NOT NULL,
    type TEXT NOT NULL CHECK(type IN ('percentage', 'fixed')),
    notes TEXT
);

-- Freight rates per destination and mode
CREATE TABLE IF NOT EXISTS freight_master (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    destination_region TEXT NOT NULL, -- EU, UK, US
    mode TEXT NOT NULL CHECK(mode IN ('sea_lcl', 'sea_fcl', 'air')),
    rate_per_kg REAL NOT NULL,        -- INR
    handling_charge_fixed REAL DEFAULT 0, -- INR per shipment
    notes TEXT
);

-- Manually entered exchange rates
CREATE TABLE IF NOT EXISTS currency_rates (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    currency_code TEXT NOT NULL UNIQUE CHECK(currency_code IN ('EUR', 'USD', 'GBP')),
    rate_vs_inr REAL NOT NULL,        -- how many INR = 1 unit of currency
    buffer_percentage REAL DEFAULT 2, -- % buffer added to protect against rate movement
    last_updated TEXT DEFAULT (datetime('now'))
);

-- Product types with geometry mapping for weight calculation
CREATE TABLE IF NOT EXISTS product_types (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    type_key TEXT NOT NULL UNIQUE,       -- e.g. 'hex_bolt' — used in standards_library.product_type
    label TEXT NOT NULL,                 -- display name e.g. 'Hex Bolt'
    geometry_type TEXT NOT NULL,         -- formula to use: 'hex_bolt' | 'socket_screw' | 'hex_nut' | 'flat_washer'
    needs_length INTEGER NOT NULL DEFAULT 0,  -- 1 if nominal length input is required
    sort_order INTEGER DEFAULT 0
);

-- Saved quotation history
CREATE TABLE IF NOT EXISTS calculation_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    timestamp TEXT DEFAULT (datetime('now')),
    product_description TEXT,
    quantity INTEGER,
    material TEXT,
    finish TEXT,
    incoterm TEXT,
    destination TEXT,
    cost_breakdown_json TEXT,         -- full JSON breakdown of all 14 steps
    final_price_per_pc REAL,
    currency TEXT,
    notes TEXT
);
