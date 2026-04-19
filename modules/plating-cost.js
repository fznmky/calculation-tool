/**
 * Plating Cost — Astratech Pricing Tool
 *
 * Looks up surface treatment rate from plating_master and returns per-piece INR cost.
 * Rate is per kg, so heavier pieces cost more to plate (Step 5 of pricing flow).
 */

const { getDb } = require('../database/db');

/**
 * Calculate surface treatment cost per piece.
 *
 * @param {object} params
 * @param {string} params.platingName  Must match plating_master.plating_name exactly
 * @param {number} params.weightKg     Weight per piece in kg
 *
 * @returns {{ platingName, ratePerKg, minThicknessUm, costPerPiece }}
 */
function calculatePlatingCost({ platingName, weightKg }) {
    const db  = getDb();
    const row = db.prepare(
        'SELECT * FROM plating_master WHERE plating_name = ? LIMIT 1'
    ).get(platingName);

    if (!row) throw new Error(`Plating not found: "${platingName}"`);

    return {
        platingName:    row.plating_name,
        ratePerKg:      row.rate_per_kg,
        minThicknessUm: row.min_thickness_um,
        costPerPiece:   row.rate_per_kg * weightKg,
    };
}

/**
 * Returns all available plating options (used by frontend dropdown).
 */
function getAllPlatings() {
    const db = getDb();
    return db.prepare('SELECT * FROM plating_master ORDER BY rate_per_kg ASC').all();
}

module.exports = { calculatePlatingCost, getAllPlatings };
