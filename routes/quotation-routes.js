/**
 * Quotation Routes — Astratech Pricing Tool
 *
 *   POST /api/quotations/calculate       — run engine (supports overrides)
 *   POST /api/quotations/save            — run engine + save to history
 *   GET  /api/quotations/history         — list history
 *   GET  /api/quotations/history/:id     — single record with full breakdown
 *   DELETE /api/quotations/history/:id   — delete record
 *   GET  /api/quotations/stats           — dashboard stats
 *   GET  /api/quotations/processes       — process catalog for cost builder
 */

const express = require('express');
const router  = express.Router();
const { getDb } = require('../database/db');
const {
    calculateQuotation,
    saveToHistory,
    getHistory,
    getHistoryById,
    deleteHistoryById,
    PROCESS_CATALOG,
    calculateReverseQuotation,
} = require('../modules/quotation-engine');

// ── Calculate (no save) ───────────────────────────────────────────────────────

router.post('/calculate', (req, res) => {
    try {
        const { overrides, ...input } = req.body;
        validateInput(input);
        const result = calculateQuotation(input, overrides || {});
        res.json(result);
    } catch (err) {
        res.status(400).json({ error: err.message });
    }
});

// ── Reverse Calculate ─────────────────────────────────────────────────────────
router.post('/reverse', (req, res) => {
    try {
        const { targetPrice, overrides, ...input } = req.body;
        validateInput(input);
        if (!targetPrice) throw new Error('targetPrice is required for reverse calculation');
        const result = calculateReverseQuotation(input, Number(targetPrice), overrides || {});
        res.json(result);
    } catch (err) {
        res.status(400).json({ error: err.message });
    }
});

// ── Calculate + save ──────────────────────────────────────────────────────────

router.post('/save', (req, res) => {
    try {
        const { notes, overrides, ...inputs } = req.body;
        validateInput(inputs);
        const result = calculateQuotation(inputs, overrides || {});
        const id = saveToHistory(result, notes || '');
        res.status(201).json({ id, ...result });
    } catch (err) {
        res.status(400).json({ error: err.message });
    }
});

// ── Process catalog (for Cost Builder UI) ─────────────────────────────────────

router.get('/processes', (req, res) => {
    try {
        const db = getDb();
        // Attach live DB rates to each catalog entry
        const dbRates = db.prepare('SELECT * FROM process_master').all();
        const rateMap = {};
        dbRates.forEach(r => { rateMap[`${r.process_name}|${r.size_bracket}`] = r.rate; });

        res.json(PROCESS_CATALOG.map(p => ({
            ...p,
            defaultRate: p.sizeBrackets?.all
                || Object.values(p.sizeBrackets || {})[0]
                || 0,
        })));
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// ── History list ──────────────────────────────────────────────────────────────

router.get('/history', (req, res) => {
    try {
        const { limit = 200, offset = 0, search = '' } = req.query;
        res.json(getHistory({ limit: Number(limit), offset: Number(offset), search }));
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// ── History detail ────────────────────────────────────────────────────────────

router.get('/history/:id', (req, res) => {
    try {
        const row = getHistoryById(Number(req.params.id));
        if (!row) return res.status(404).json({ error: 'Record not found' });
        res.json(row);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// ── Delete history ────────────────────────────────────────────────────────────

router.delete('/history/:id', (req, res) => {
    try {
        const deleted = deleteHistoryById(Number(req.params.id));
        if (!deleted) return res.status(404).json({ error: 'Record not found' });
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// ── Dashboard stats ───────────────────────────────────────────────────────────

router.get('/stats', (req, res) => {
    try {
        const db = getDb();
        const totals = db.prepare(`
            SELECT COUNT(*) AS total_all_time,
                   COUNT(CASE WHEN timestamp >= datetime('now','-30 days') THEN 1 END) AS this_month,
                   MAX(timestamp) AS last_calculation_at
            FROM calculation_history
        `).get();
        const lastMaterial = db.prepare("SELECT MAX(last_updated) AS last_update FROM materials").get();
        const recent = db.prepare(`
            SELECT id, timestamp, product_description, quantity, material,
                   incoterm, destination, final_price_per_pc, currency
            FROM calculation_history ORDER BY timestamp DESC LIMIT 5
        `).all();
        res.json({
            total_all_time:       totals.total_all_time,
            this_month:           totals.this_month,
            last_calculation_at:  totals.last_calculation_at,
            last_material_update: lastMaterial.last_update,
            recent,
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// ── Validation ────────────────────────────────────────────────────────────────

function validateInput(body) {
    const required = ['productType','standardName','size','materialType','materialGrade','platingName','quantity','incoterm','currency'];
    const missing  = required.filter(k => body[k] === undefined || body[k] === '');
    if (missing.length) throw new Error(`Missing required fields: ${missing.join(', ')}`);
    if (['hex_bolt','socket_screw'].includes(body.productType) && !body.lengthMm)
        throw new Error('lengthMm is required for bolts and screws');
    if (body.incoterm !== 'EXW' && !body.destination)
        throw new Error('destination is required for incoterms other than EXW');
}

module.exports = router;
