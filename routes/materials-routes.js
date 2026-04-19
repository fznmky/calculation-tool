const express = require('express');
const router = express.Router();
const materials = require('../modules/materials');

// GET /api/materials — list all
router.get('/', (req, res) => {
    try {
        res.json(materials.getAllMaterials());
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// GET /api/materials/:id — get one
router.get('/:id', (req, res) => {
    try {
        const mat = materials.getMaterialById(req.params.id);
        if (!mat) return res.status(404).json({ error: 'Material not found' });
        res.json(mat);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// POST /api/materials — create
router.post('/', (req, res) => {
    try {
        const { name, type, density, rate_per_kg } = req.body;
        if (!name || !type || !density || !rate_per_kg) {
            return res.status(400).json({ error: 'name, type, density, and rate_per_kg are required' });
        }
        const created = materials.createMaterial(req.body);
        res.status(201).json(created);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// PATCH /api/materials/:id — update (partial)
router.patch('/:id', (req, res) => {
    try {
        const updated = materials.updateMaterial(req.params.id, req.body);
        if (!updated) return res.status(404).json({ error: 'Material not found' });
        res.json(updated);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// DELETE /api/materials/:id — delete
router.delete('/:id', (req, res) => {
    try {
        const deleted = materials.deleteMaterial(req.params.id);
        if (!deleted) return res.status(404).json({ error: 'Material not found' });
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

module.exports = router;
