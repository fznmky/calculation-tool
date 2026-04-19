/**
 * Product Types Routes — Astratech Pricing Tool
 *
 * /api/product-types                             GET, POST
 * /api/product-types/:id                         PATCH, DELETE
 * /api/product-types/:typeKey/standards          GET (distinct standards in standards_library)
 * /api/product-types/:typeKey/sizes              GET (all sizes for a type, grouped by standard)
 * /api/product-types/:typeKey/sizes/:standard    POST (add size), DELETE /:sizeId
 */

const express   = require('express');
const router    = express.Router();
const { getDb } = require('../database/db');

const VALID_GEOMETRIES = ['hex_bolt', 'socket_screw', 'hex_nut', 'flat_washer'];

// ── List all product types ────────────────────────────────────────────────────

router.get('/', (req, res) => {
    try {
        const db = getDb();
        const rows = db.prepare(
            'SELECT * FROM product_types ORDER BY sort_order, id'
        ).all();
        res.json(rows);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// ── Add product type ──────────────────────────────────────────────────────────

router.post('/', (req, res) => {
    try {
        const { type_key, label, geometry_type, needs_length } = req.body;
        if (!type_key || !label || !geometry_type) {
            return res.status(400).json({ error: 'type_key, label, and geometry_type are required' });
        }
        if (!VALID_GEOMETRIES.includes(geometry_type)) {
            return res.status(400).json({ error: `geometry_type must be one of: ${VALID_GEOMETRIES.join(', ')}` });
        }
        if (!/^[a-z0-9_]+$/.test(type_key)) {
            return res.status(400).json({ error: 'type_key must contain only lowercase letters, numbers, and underscores' });
        }
        const db = getDb();
        const maxOrder = db.prepare('SELECT MAX(sort_order) as m FROM product_types').get();
        const result = db.prepare(
            'INSERT INTO product_types (type_key, label, geometry_type, needs_length, sort_order) VALUES (?, ?, ?, ?, ?)'
        ).run(type_key, label, geometry_type, needs_length ? 1 : 0, (maxOrder.m || 0) + 1);
        res.json(db.prepare('SELECT * FROM product_types WHERE id = ?').get(result.lastInsertRowid));
    } catch (err) {
        if (err.message.includes('UNIQUE')) return res.status(409).json({ error: `type_key "${req.body.type_key}" already exists` });
        res.status(500).json({ error: err.message });
    }
});

// ── Update product type ───────────────────────────────────────────────────────

router.patch('/:id', (req, res) => {
    try {
        const { label, geometry_type, needs_length } = req.body;
        if (!label && geometry_type === undefined && needs_length === undefined) {
            return res.status(400).json({ error: 'Nothing to update' });
        }
        if (geometry_type && !VALID_GEOMETRIES.includes(geometry_type)) {
            return res.status(400).json({ error: `geometry_type must be one of: ${VALID_GEOMETRIES.join(', ')}` });
        }
        const db = getDb();
        const existing = db.prepare('SELECT * FROM product_types WHERE id = ?').get(Number(req.params.id));
        if (!existing) return res.status(404).json({ error: 'Product type not found' });

        db.prepare(
            'UPDATE product_types SET label = ?, geometry_type = ?, needs_length = ? WHERE id = ?'
        ).run(
            label || existing.label,
            geometry_type || existing.geometry_type,
            needs_length !== undefined ? (needs_length ? 1 : 0) : existing.needs_length,
            Number(req.params.id)
        );
        res.json(db.prepare('SELECT * FROM product_types WHERE id = ?').get(Number(req.params.id)));
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// ── Delete product type ───────────────────────────────────────────────────────

router.delete('/:id', (req, res) => {
    try {
        const db = getDb();
        const existing = db.prepare('SELECT * FROM product_types WHERE id = ?').get(Number(req.params.id));
        if (!existing) return res.status(404).json({ error: 'Product type not found' });
        // Check if there are sizes in standards_library for this type
        const sizeCount = db.prepare(
            'SELECT COUNT(*) as c FROM standards_library WHERE product_type = ?'
        ).get(existing.type_key);
        if (sizeCount.c > 0) {
            return res.status(409).json({
                error: `Cannot delete: ${sizeCount.c} size(s) exist for this product type. Delete all sizes first.`
            });
        }
        db.prepare('DELETE FROM product_types WHERE id = ?').run(Number(req.params.id));
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// ── List standards for a product type ────────────────────────────────────────

router.get('/:typeKey/standards', (req, res) => {
    try {
        const db = getDb();
        const rows = db.prepare(
            'SELECT DISTINCT standard_name FROM standards_library WHERE product_type = ? ORDER BY standard_name'
        ).all(req.params.typeKey);
        res.json(rows.map(r => r.standard_name));
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// ── List sizes grouped by standard for a product type ─────────────────────────

router.get('/:typeKey/sizes', (req, res) => {
    try {
        const db = getDb();
        const rows = db.prepare(
            'SELECT * FROM standards_library WHERE product_type = ? ORDER BY standard_name, thread_diameter_mm'
        ).all(req.params.typeKey);
        // Group by standard_name
        const grouped = {};
        for (const row of rows) {
            if (!grouped[row.standard_name]) grouped[row.standard_name] = [];
            grouped[row.standard_name].push(row);
        }
        res.json(grouped);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// ── Add size to a standard ────────────────────────────────────────────────────

router.post('/:typeKey/sizes', (req, res) => {
    try {
        const { typeKey } = req.params;
        const {
            standard_name, size, thread_diameter_mm, thread_pitch_mm,
            head_diameter_mm, head_height_mm, across_flats_mm, across_corners_mm,
            nut_thickness_mm, washer_outer_diameter_mm, washer_inner_diameter_mm, washer_thickness_mm,
        } = req.body;

        if (!standard_name || !size || thread_diameter_mm === undefined) {
            return res.status(400).json({ error: 'standard_name, size, and thread_diameter_mm are required' });
        }

        // Verify product type exists
        const db = getDb();
        const pt = db.prepare('SELECT * FROM product_types WHERE type_key = ?').get(typeKey);
        if (!pt) return res.status(404).json({ error: `Product type '${typeKey}' not found` });

        // Check for duplicate
        const dup = db.prepare(
            'SELECT id FROM standards_library WHERE product_type = ? AND standard_name = ? AND size = ?'
        ).get(typeKey, standard_name, size);
        if (dup) return res.status(409).json({ error: `Size ${size} already exists for ${standard_name}` });

        const result = db.prepare(`
            INSERT INTO standards_library
                (product_type, standard_name, size, thread_diameter_mm, thread_pitch_mm,
                 head_diameter_mm, head_height_mm, across_flats_mm, across_corners_mm,
                 nut_thickness_mm, washer_outer_diameter_mm, washer_inner_diameter_mm, washer_thickness_mm)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
            typeKey, standard_name, size,
            thread_diameter_mm || null, thread_pitch_mm || null,
            head_diameter_mm || null, head_height_mm || null,
            across_flats_mm || null, across_corners_mm || null,
            nut_thickness_mm || null,
            washer_outer_diameter_mm || null, washer_inner_diameter_mm || null, washer_thickness_mm || null
        );
        res.json(db.prepare('SELECT * FROM standards_library WHERE id = ?').get(result.lastInsertRowid));
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// ── Delete a size entry ───────────────────────────────────────────────────────

router.delete('/sizes/:id', (req, res) => {
    try {
        const db = getDb();
        const result = db.prepare('DELETE FROM standards_library WHERE id = ?').run(Number(req.params.id));
        if (result.changes === 0) return res.status(404).json({ error: 'Size not found' });
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// ── Update a size entry ───────────────────────────────────────────────────────

router.patch('/sizes/:id', (req, res) => {
    try {
        const db = getDb();
        const existing = db.prepare('SELECT * FROM standards_library WHERE id = ?').get(Number(req.params.id));
        if (!existing) return res.status(404).json({ error: 'Size not found' });

        const fields = [
            'thread_diameter_mm', 'thread_pitch_mm', 'head_diameter_mm', 'head_height_mm',
            'across_flats_mm', 'across_corners_mm', 'nut_thickness_mm',
            'washer_outer_diameter_mm', 'washer_inner_diameter_mm', 'washer_thickness_mm',
        ];
        const updates = {};
        for (const f of fields) {
            if (req.body[f] !== undefined) updates[f] = Number(req.body[f]) || null;
        }
        if (Object.keys(updates).length === 0) return res.status(400).json({ error: 'No valid fields to update' });

        const setClauses = Object.keys(updates).map(k => `${k} = ?`).join(', ');
        db.prepare(`UPDATE standards_library SET ${setClauses} WHERE id = ?`)
          .run(...Object.values(updates), Number(req.params.id));

        res.json(db.prepare('SELECT * FROM standards_library WHERE id = ?').get(Number(req.params.id)));
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

module.exports = router;
