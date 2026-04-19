/**
 * Overhead — Astratech Pricing Tool
 *
 * Steps 9 & 10 of the pricing flow:
 *   Step 9:  Apply manufacturer profit margin to the manufacturer subtotal
 *   Step 10: Apply Astratech's India-side costs (inspection, transport, sourcing overhead)
 *
 * Also handles packaging (Step 7) since the rate lives in overhead_settings.
 */

const { getDb } = require('../database/db');

function getSetting(db, name) {
    const row = db.prepare('SELECT value FROM overhead_settings WHERE setting_name = ?').get(name);
    if (!row) throw new Error(`Overhead setting not found: "${name}"`);
    return row.value;
}

/**
 * Apply manufacturer margin and Astratech India costs.
 *
 * @param {object} params
 * @param {number} params.manufacturerSubtotalPerPc  INR — sum of Steps 2–7
 * @param {number} params.weightKg                   Per-piece weight in kg
 *
 * @returns {object} All per-piece INR cost components + combined total
 */
function applyOverheads({ manufacturerSubtotalPerPc, weightKg }) {
    const db = getDb();

    // Step 9 — Manufacturer margin
    const mfgMarginPct   = getSetting(db, 'manufacturer_margin');
    const mfgMarginPerPc = manufacturerSubtotalPerPc * (mfgMarginPct / 100);
    const mfgPricePerPc  = manufacturerSubtotalPerPc + mfgMarginPerPc;

    // Step 10 — Astratech India costs
    const inspectionPct    = getSetting(db, 'third_party_inspection');
    const inspectionPerPc  = mfgPricePerPc * (inspectionPct / 100);

    const domesticRatePerKg     = getSetting(db, 'domestic_transport_per_kg');
    const domesticTransportPerPc = weightKg * domesticRatePerKg;

    const sourcingOverheadPct  = getSetting(db, 'sourcing_overhead');
    const sourcingOverheadPerPc = mfgPricePerPc * (sourcingOverheadPct / 100);

    const totalIndiaCostPerPc   = inspectionPerPc + domesticTransportPerPc + sourcingOverheadPerPc;
    const priceBeforeExportPerPc = mfgPricePerPc + totalIndiaCostPerPc;

    return {
        manufacturerMarginPct:       mfgMarginPct,
        manufacturerMarginPerPc:     r(mfgMarginPerPc),
        manufacturerPricePerPc:      r(mfgPricePerPc),

        thirdPartyInspectionPct:     inspectionPct,
        thirdPartyInspectionPerPc:   r(inspectionPerPc),

        domesticTransportPerKg:      domesticRatePerKg,
        domesticTransportPerPc:      r(domesticTransportPerPc),

        sourcingOverheadPct,
        sourcingOverheadPerPc:       r(sourcingOverheadPerPc),

        totalIndiaCostPerPc:         r(totalIndiaCostPerPc),
        priceBeforeExportPerPc:      r(priceBeforeExportPerPc),
    };
}

/**
 * Calculate packaging cost per piece (Step 7).
 *
 * @param {'bulk'|'box'} packagingType
 * @param {number}        weightKg      Per-piece weight in kg
 */
function calculatePackagingCost({ packagingType, weightKg }) {
    const db = getDb();
    let costPerPiece;

    if (packagingType === 'box') {
        const ratePerBox = getSetting(db, 'packaging_box_per_1000pcs');
        costPerPiece = ratePerBox / 1000;
    } else {
        const ratePerKg = getSetting(db, 'packaging_bulk_per_kg');
        costPerPiece = ratePerKg * weightKg;
    }

    return { packagingType, costPerPiece: r(costPerPiece) };
}

/**
 * Get all overhead settings (for Settings screen CRUD).
 */
function getAllOverheadSettings() {
    const db = getDb();
    return db.prepare('SELECT * FROM overhead_settings ORDER BY id').all();
}

/**
 * Update a single overhead setting value.
 */
function updateOverheadSetting(settingName, value) {
    const db = getDb();
    const result = db.prepare(
        'UPDATE overhead_settings SET value = ? WHERE setting_name = ?'
    ).run(value, settingName);
    if (result.changes === 0) throw new Error(`Setting not found: "${settingName}"`);
    return db.prepare('SELECT * FROM overhead_settings WHERE setting_name = ?').get(settingName);
}

function r(v) { return Math.round(v * 1e6) / 1e6; }

module.exports = {
    applyOverheads,
    calculatePackagingCost,
    getAllOverheadSettings,
    updateOverheadSetting,
};
