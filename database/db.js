// Uses Node.js built-in SQLite (node:sqlite) — available in Node v22.5+, no native compile needed
const { DatabaseSync } = require('node:sqlite');
const path = require('path');
const fs = require('fs');

// DB_PATH can be overridden via environment variable (useful when running on network-mounted filesystems)
const DB_PATH = process.env.DB_PATH || path.join(__dirname, '..', 'astratech.db');
const SCHEMA_PATH = path.join(__dirname, 'schema.sql');
const SEED_PATH = path.join(__dirname, 'seed.sql');

let db;

function getDb() {
    if (!db) {
        db = new DatabaseSync(DB_PATH);
        db.exec('PRAGMA journal_mode = WAL');
        db.exec('PRAGMA foreign_keys = ON');
        initDb();
    }
    return db;
}

function initDb() {
    const schema = fs.readFileSync(SCHEMA_PATH, 'utf8');
    db.exec(schema);

    // Only seed if tables are empty
    const count = db.prepare('SELECT COUNT(*) as c FROM materials').get();
    if (count.c === 0) {
        const seed = fs.readFileSync(SEED_PATH, 'utf8');
        db.exec(seed);
        console.log('Database seeded with default data.');
    }

    // Migrate: seed product_types if empty (runs even on existing DBs)
    const ptCount = db.prepare('SELECT COUNT(*) as c FROM product_types').get();
    if (ptCount.c === 0) {
        db.exec(`
            INSERT INTO product_types (type_key, label, geometry_type, needs_length, sort_order) VALUES
            ('hex_bolt',     'Hex Bolt',               'hex_bolt',     1, 1),
            ('socket_screw', 'Socket Head Cap Screw',  'socket_screw', 1, 2),
            ('hex_nut',      'Hex Nut',                'hex_nut',      0, 3),
            ('flat_washer',  'Flat Washer',            'flat_washer',  0, 4);
        `);
        console.log('Product types seeded.');
    }

    // Migration: remove CHECK constraint from currency_rates so custom currencies can be added
    const tblRow = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='currency_rates'").get();
    if (tblRow && tblRow.sql && tblRow.sql.includes("CHECK(currency_code IN")) {
        db.exec(`
            ALTER TABLE currency_rates RENAME TO _currency_rates_v1;
            CREATE TABLE currency_rates (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                currency_code TEXT NOT NULL UNIQUE,
                rate_vs_inr REAL NOT NULL,
                buffer_percentage REAL DEFAULT 2,
                last_updated TEXT DEFAULT (datetime('now'))
            );
            INSERT INTO currency_rates SELECT id, currency_code, rate_vs_inr, buffer_percentage, last_updated FROM _currency_rates_v1;
            DROP TABLE _currency_rates_v1;
        `);
        console.log('DB migration: removed CHECK constraint from currency_rates.');
    }
}

module.exports = { getDb };
