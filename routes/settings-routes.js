/**
 * Settings Routes — Astratech Pricing Tool
 *
 * Exposes CRUD for all configurable data:
 *   /api/settings/overheads   — overhead percentages & fixed costs
 *   /api/settings/freight     — freight rates by region/mode
 *   /api/settings/currency    — exchange rates
 *   /api/settings/plating     — surface treatment rates
 *   /api/settings/processes   — manufacturing process rates
 *   /api/settings/standards   — product type / standard config (for dropdowns)
 *   /api/settings/sizes       — available sizes for a given product type + standard
 *   /api/settings/backup      — trigger / list manual backups
 */

const express   = require('express');
const router    = express.Router();
const path      = require('path');
const fs        = require('fs');
const { getDb } = require('../database/db');

const { getAllOverheadSettings, updateOverheadSetting } = require('../modules/overhead');
const { getAllFreightRates, updateFreightRate }          = require('../modules/export-cost');
const { getAllCurrencyRates, updateCurrencyRate }        = require('../modules/currency');
const { getAllPlatings }                                 = require('../modules/plating-cost');
const { getAvailableSizes }                             = require('../modules/weight-calculator');

const DB_PATH      = path.join(__dirname, '..', 'astratech.db');
const BACKUPS_DIR  = path.join(__dirname, '..', 'backups');

// ── Overhead settings ─────────────────────────────────────────────────────────

router.get('/overheads', (req, res) => {
    try { res.json(getAllOverheadSettings()); }
    catch (err) { res.status(500).json({ error: err.message }); }
});

router.patch('/overheads/:name', (req, res) => {
    try {
        const { value } = req.body;
        if (value === undefined || isNaN(Number(value))) {
            return res.status(400).json({ error: 'value (number) is required' });
        }
        const row = updateOverheadSetting(req.params.name, Number(value));
        res.json(row);
    } catch (err) {
        res.status(err.message.includes('not found') ? 404 : 500).json({ error: err.message });
    }
});

// ── Freight rates ─────────────────────────────────────────────────────────────

router.get('/freight', (req, res) => {
    try { res.json(getAllFreightRates()); }
    catch (err) { res.status(500).json({ error: err.message }); }
});

router.patch('/freight/:id', (req, res) => {
    try {
        const { rate_per_kg, handling_charge_fixed } = req.body;
        if (rate_per_kg === undefined) {
            return res.status(400).json({ error: 'rate_per_kg is required' });
        }
        const row = updateFreightRate(Number(req.params.id), { rate_per_kg: Number(rate_per_kg), handling_charge_fixed: Number(handling_charge_fixed ?? 0) });
        res.json(row);
    } catch (err) {
        res.status(err.message.includes('not found') ? 404 : 500).json({ error: err.message });
    }
});

router.post('/freight', (req, res) => {
    try {
        const { destination_region, mode, rate_per_kg, handling_charge_fixed, notes } = req.body;
        if (!destination_region || !mode || rate_per_kg === undefined) {
            return res.status(400).json({ error: 'destination_region, mode, and rate_per_kg are required' });
        }
        const validModes = ['sea_lcl', 'sea_fcl', 'air'];
        if (!validModes.includes(mode)) {
            return res.status(400).json({ error: `mode must be one of: ${validModes.join(', ')}` });
        }
        const db = getDb();
        const result = db.prepare(
            'INSERT INTO freight_master (destination_region, mode, rate_per_kg, handling_charge_fixed, notes) VALUES (?, ?, ?, ?, ?)'
        ).run(destination_region.trim(), mode, Number(rate_per_kg), Number(handling_charge_fixed ?? 0), notes || '');
        res.json(db.prepare('SELECT * FROM freight_master WHERE id = ?').get(result.lastInsertRowid));
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

router.delete('/freight/:id', (req, res) => {
    try {
        const db = getDb();
        const result = db.prepare('DELETE FROM freight_master WHERE id = ?').run(Number(req.params.id));
        if (result.changes === 0) return res.status(404).json({ error: 'Freight rate not found' });
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// ── Currency rates ────────────────────────────────────────────────────────────

router.get('/currency', (req, res) => {
    try { res.json(getAllCurrencyRates()); }
    catch (err) { res.status(500).json({ error: err.message }); }
});

router.patch('/currency/:code', (req, res) => {
    try {
        const { rate_vs_inr, buffer_percentage } = req.body;
        if (rate_vs_inr === undefined && buffer_percentage === undefined) {
            return res.status(400).json({ error: 'rate_vs_inr or buffer_percentage is required' });
        }
        const updateData = {};
        if (rate_vs_inr !== undefined) updateData.rate_vs_inr = Number(rate_vs_inr);
        if (buffer_percentage !== undefined) updateData.buffer_percentage = Number(buffer_percentage);
        const row = updateCurrencyRate(req.params.code.toUpperCase(), updateData);
        res.json(row);
    } catch (err) {
        res.status(err.message.includes('not found') ? 404 : 500).json({ error: err.message });
    }
});

router.post('/currency', (req, res) => {
    try {
        const { currency_code, rate_vs_inr, buffer_percentage } = req.body;
        if (!currency_code || rate_vs_inr === undefined) {
            return res.status(400).json({ error: 'currency_code and rate_vs_inr are required' });
        }
        const code = currency_code.toUpperCase().trim();
        if (!/^[A-Z]{3}$/.test(code)) {
            return res.status(400).json({ error: 'currency_code must be a 3-letter ISO code (e.g. AED, SGD)' });
        }
        const db = getDb();
        const existing = db.prepare('SELECT id FROM currency_rates WHERE currency_code = ?').get(code);
        if (existing) return res.status(409).json({ error: `Currency ${code} already exists` });
        const result = db.prepare(
            "INSERT INTO currency_rates (currency_code, rate_vs_inr, buffer_percentage, last_updated) VALUES (?, ?, ?, datetime('now'))"
        ).run(code, Number(rate_vs_inr), Number(buffer_percentage ?? 2));
        res.json(db.prepare('SELECT * FROM currency_rates WHERE id = ?').get(result.lastInsertRowid));
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

router.delete('/currency/:code', (req, res) => {
    try {
        const code = req.params.code.toUpperCase();
        // Protect the 3 core currencies used by the calculator
        if (['EUR', 'USD', 'GBP'].includes(code)) {
            return res.status(400).json({ error: `Cannot delete ${code} — it is required by the pricing calculator` });
        }
        const db = getDb();
        const result = db.prepare('DELETE FROM currency_rates WHERE currency_code = ?').run(code);
        if (result.changes === 0) return res.status(404).json({ error: 'Currency not found' });
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// ── Plating rates ─────────────────────────────────────────────────────────────

router.get('/plating', (req, res) => {
    try { res.json(getAllPlatings()); }
    catch (err) { res.status(500).json({ error: err.message }); }
});

router.patch('/plating/:id', (req, res) => {
    try {
        const { rate_per_kg } = req.body;
        if (rate_per_kg === undefined) {
            return res.status(400).json({ error: 'rate_per_kg is required' });
        }
        const db = getDb();
        const result = db.prepare(
            'UPDATE plating_master SET rate_per_kg = ? WHERE id = ?'
        ).run(Number(rate_per_kg), Number(req.params.id));
        if (result.changes === 0) return res.status(404).json({ error: 'Plating not found' });
        res.json(db.prepare('SELECT * FROM plating_master WHERE id = ?').get(Number(req.params.id)));
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// POST /api/settings/plating — add new plating
router.post('/plating', (req, res) => {
    try {
        const { plating_name, rate_per_kg, notes } = req.body;
        if (!plating_name || rate_per_kg === undefined) {
            return res.status(400).json({ error: 'plating_name and rate_per_kg are required' });
        }
        const db = getDb();
        const result = db.prepare(
            'INSERT INTO plating_master (plating_name, rate_per_kg, notes) VALUES (?, ?, ?)'
        ).run(plating_name, Number(rate_per_kg), notes || '');
        res.json(db.prepare('SELECT * FROM plating_master WHERE id = ?').get(result.lastInsertRowid));
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// DELETE /api/settings/plating/:id — remove plating
router.delete('/plating/:id', (req, res) => {
    try {
        const db = getDb();
        const result = db.prepare('DELETE FROM plating_master WHERE id = ?').run(Number(req.params.id));
        if (result.changes === 0) return res.status(404).json({ error: 'Plating not found' });
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// ── Process rates ─────────────────────────────────────────────────────────────

router.get('/processes', (req, res) => {
    try {
        const db = getDb();
        res.json(db.prepare('SELECT * FROM process_master ORDER BY process_name, size_bracket').all());
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

router.patch('/processes/:id', (req, res) => {
    try {
        const { rate } = req.body;
        if (rate === undefined) return res.status(400).json({ error: 'rate is required' });
        const db = getDb();
        const result = db.prepare(
            'UPDATE process_master SET rate = ? WHERE id = ?'
        ).run(Number(rate), Number(req.params.id));
        if (result.changes === 0) return res.status(404).json({ error: 'Process not found' });
        res.json(db.prepare('SELECT * FROM process_master WHERE id = ?').get(Number(req.params.id)));
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

router.post('/processes', (req, res) => {
    try {
        const { process_name, size_bracket, rate_type, rate, notes } = req.body;
        if (!process_name || !size_bracket || !rate_type || rate === undefined) {
            return res.status(400).json({ error: 'process_name, size_bracket, rate_type, and rate are required' });
        }
        const validRateTypes = ['per_1000pcs', 'per_kg', 'per_hour'];
        if (!validRateTypes.includes(rate_type)) {
            return res.status(400).json({ error: `rate_type must be one of: ${validRateTypes.join(', ')}` });
        }
        const db = getDb();
        const result = db.prepare(
            'INSERT INTO process_master (process_name, size_bracket, rate_type, rate, notes) VALUES (?, ?, ?, ?, ?)'
        ).run(process_name.trim(), size_bracket.trim(), rate_type, Number(rate), notes || '');
        res.json(db.prepare('SELECT * FROM process_master WHERE id = ?').get(result.lastInsertRowid));
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

router.delete('/processes/:id', (req, res) => {
    try {
        const db = getDb();
        const result = db.prepare('DELETE FROM process_master WHERE id = ?').run(Number(req.params.id));
        if (result.changes === 0) return res.status(404).json({ error: 'Process not found' });
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// ── Calculator dropdown data ───────────────────────────────────────────────────

// Dynamic mapping of product types to standards from DB
router.get('/standards', (req, res) => {
    try {
        const db = getDb();
        const productTypes = db.prepare('SELECT * FROM product_types ORDER BY sort_order, id').all();
        const result = {};
        for (const pt of productTypes) {
            const standards = db.prepare(
                'SELECT DISTINCT standard_name FROM standards_library WHERE product_type = ? ORDER BY standard_name'
            ).all(pt.type_key).map(r => r.standard_name);
            result[pt.type_key] = {
                label: pt.label,
                standards,
                needs_length: pt.needs_length === 1,
                geometry_type: pt.geometry_type,
            };
        }
        res.json(result);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Return available sizes for a product type + standard combination
router.get('/sizes', (req, res) => {
    try {
        const { productType, standard } = req.query;
        if (!productType || !standard) {
            return res.status(400).json({ error: 'productType and standard query params required' });
        }
        // ISO 4762 shares DIN 912 data in the standards_library
        const lookupStandard = standard === 'ISO 4762' ? 'DIN 912' : standard;
        const sizes = getAvailableSizes(productType, lookupStandard);
        res.json(sizes);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// POST /api/settings/sizes — add new size to standards_library
router.post('/sizes', (req, res) => {
    try {
        const { productType, standardName, size, thread_diameter_mm, thread_pitch_mm, head_diameter_mm, head_height_mm, across_flats_mm, across_corners_mm, nut_thickness_mm, washer_outer_diameter_mm, washer_inner_diameter_mm, washer_thickness_mm } = req.body;
        if (!productType || !standardName || !size) {
            return res.status(400).json({ error: 'productType, standardName, and size are required' });
        }
        const db = getDb();
        const result = db.prepare(
            `INSERT INTO standards_library (product_type, standard_name, size, thread_diameter_mm, thread_pitch_mm, head_diameter_mm, head_height_mm, across_flats_mm, across_corners_mm, nut_thickness_mm, washer_outer_diameter_mm, washer_inner_diameter_mm, washer_thickness_mm)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(productType, standardName, size, thread_diameter_mm || null, thread_pitch_mm || null, head_diameter_mm || null, head_height_mm || null, across_flats_mm || null, across_corners_mm || null, nut_thickness_mm || null, washer_outer_diameter_mm || null, washer_inner_diameter_mm || null, washer_thickness_mm || null);
        res.json(db.prepare('SELECT size FROM standards_library WHERE id = ?').get(result.lastInsertRowid));
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// ── Backup ────────────────────────────────────────────────────────────────────

router.post('/backup', (req, res) => {
    try {
        const dest = createBackup();
        res.json({ success: true, file: path.basename(dest), path: dest });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

router.get('/backups', (req, res) => {
    try {
        if (!fs.existsSync(BACKUPS_DIR)) return res.json([]);
        const files = fs.readdirSync(BACKUPS_DIR)
            .filter(f => f.endsWith('.db'))
            .map(f => {
                const stat = fs.statSync(path.join(BACKUPS_DIR, f));
                return { filename: f, size_kb: Math.round(stat.size / 1024), created: stat.mtime };
            })
            .sort((a, b) => new Date(b.created) - new Date(a.created));
        res.json(files);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

function createBackup() {
    if (!fs.existsSync(BACKUPS_DIR)) fs.mkdirSync(BACKUPS_DIR, { recursive: true });
    const ts   = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const dest = path.join(BACKUPS_DIR, `astratech_${ts}.db`);
    fs.copyFileSync(DB_PATH, dest);
    // Keep only the last 30 backups
    const all = fs.readdirSync(BACKUPS_DIR).filter(f => f.endsWith('.db')).sort();
    if (all.length > 30) {
        all.slice(0, all.length - 30).forEach(f => fs.unlinkSync(path.join(BACKUPS_DIR, f)));
    }
    return dest;
}

module.exports = router;
module.exports.createBackup = createBackup;
