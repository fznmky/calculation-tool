/**
 * Export Cost — Astratech Pricing Tool
 *
 * Step 11 of the pricing flow. Adds export-side costs on top of the India price
 * based on the selected Incoterm. All amounts are in INR per piece.
 *
 * Incoterm ladder (each level includes everything below it):
 *   EXW → nothing added
 *   FOB → + customs clearance + port handling + documentation  (fixed per shipment ÷ qty)
 *   CIF → + sea/air freight + marine insurance
 *   DAP → + destination port-to-door delivery
 *   DDP → + import duties at destination
 *
 * Typical import duty rates for fasteners (HS 7318) — these are approximate MFN rates.
 * Owner can adjust these in future if needed.
 */

const { getDb } = require('../database/db');

const IMPORT_DUTY_RATES = {
    EU: 0.035,   // EU MFN ~3.5% on CIF
    UK: 0.040,   // UK Global Tariff ~4.0% on CIF
    US: 0.029,   // US HTS ~2.9% on CIF
};

// Fixed destination-side delivery charge per shipment (INR) for DAP/DDP
const DESTINATION_DELIVERY_PER_SHIPMENT = 5000;

function getSetting(db, name) {
    const row = db.prepare('SELECT value FROM overhead_settings WHERE setting_name = ?').get(name);
    if (!row) throw new Error(`Overhead setting not found: "${name}"`);
    return row.value;
}

/**
 * Calculate export cost per piece in INR.
 *
 * @param {object} params
 * @param {string} params.incoterm        'EXW'|'FOB'|'CIF'|'DAP'|'DDP'
 * @param {string} params.destination     'EU'|'UK'|'US'
 * @param {string} params.freightMode     'sea_lcl'|'sea_fcl'|'air'
 * @param {number} params.weightKg        Per-piece weight in kg
 * @param {number} params.quantity        Number of pieces in shipment
 * @param {number} params.fobValuePerPc   India price per piece in INR (before export costs)
 *
 * @returns {{ incoterm, breakdown: [{label, amountPerPc}], totalExportCostPerPc }}
 */
function calculateExportCost({ incoterm, destination, freightMode, weightKg, quantity, fobValuePerPc }) {

    if (incoterm === 'EXW') {
        return { incoterm, breakdown: [], totalExportCostPerPc: 0 };
    }

    const db = getDb();
    const breakdown = [];

    // ── FOB fixed costs (per shipment, split across all pieces) ───────────────
    const customsClearance = getSetting(db, 'customs_clearance_fixed');
    const portHandling     = getSetting(db, 'port_handling_fixed');
    const documentation    = getSetting(db, 'documentation_fixed');
    const fobFixedPerPc    = (customsClearance + portHandling + documentation) / quantity;

    breakdown.push(
        { label: 'Customs Clearance',  amountPerPc: r(customsClearance / quantity) },
        { label: 'Port Handling',      amountPerPc: r(portHandling / quantity) },
        { label: 'Documentation',      amountPerPc: r(documentation / quantity) },
    );

    if (incoterm === 'FOB') {
        return { incoterm, breakdown, totalExportCostPerPc: r(fobFixedPerPc) };
    }

    // ── CIF: add freight + marine insurance ───────────────────────────────────
    const freightRow = db.prepare(
        'SELECT * FROM freight_master WHERE destination_region = ? AND mode = ?'
    ).get(destination, freightMode);
    if (!freightRow) {
        throw new Error(`No freight rate found for ${destination} / ${freightMode}`);
    }

    const totalShipmentWeightKg = weightKg * quantity;
    const freightTotal  = (freightRow.rate_per_kg * totalShipmentWeightKg) + freightRow.handling_charge_fixed;
    const freightPerPc  = freightTotal / quantity;

    // Insurance base = FOB value per piece + FOB fixed costs + freight
    const insurancePct  = getSetting(db, 'insurance_percentage');
    const insuranceBase = fobValuePerPc + fobFixedPerPc + freightPerPc;
    const insurancePerPc = insuranceBase * (insurancePct / 100);

    breakdown.push(
        { label: `Freight (${freightMode.replace('_', ' ').toUpperCase()})`, amountPerPc: r(freightPerPc) },
        { label: 'Marine Insurance',                                          amountPerPc: r(insurancePerPc) },
    );

    const cifExportCostPerPc = fobFixedPerPc + freightPerPc + insurancePerPc;

    if (incoterm === 'CIF') {
        return { incoterm, breakdown, totalExportCostPerPc: r(cifExportCostPerPc) };
    }

    // ── DAP: add destination delivery ─────────────────────────────────────────
    const destDeliveryPerPc = DESTINATION_DELIVERY_PER_SHIPMENT / quantity;
    breakdown.push({ label: 'Destination Delivery', amountPerPc: r(destDeliveryPerPc) });

    const dapExportCostPerPc = cifExportCostPerPc + destDeliveryPerPc;

    if (incoterm === 'DAP') {
        return { incoterm, breakdown, totalExportCostPerPc: r(dapExportCostPerPc) };
    }

    // ── DDP: add import duty ──────────────────────────────────────────────────
    const dutyRate = IMPORT_DUTY_RATES[destination] ?? 0.035;
    // Duty is levied on CIF value (India price + CIF export costs)
    const cifValuePerPc  = fobValuePerPc + cifExportCostPerPc;
    const importDutyPerPc = cifValuePerPc * dutyRate;
    breakdown.push({
        label:       `Import Duty (${(dutyRate * 100).toFixed(1)}% on CIF)`,
        amountPerPc: r(importDutyPerPc),
    });

    return {
        incoterm,
        breakdown,
        totalExportCostPerPc: r(dapExportCostPerPc + importDutyPerPc),
    };
}

/**
 * Returns all freight rates (for Settings screen).
 */
function getAllFreightRates() {
    const db = getDb();
    return db.prepare('SELECT * FROM freight_master ORDER BY destination_region, mode').all();
}

/**
 * Update a freight rate by id.
 */
function updateFreightRate(id, { rate_per_kg, handling_charge_fixed }) {
    const db = getDb();
    const result = db.prepare(
        'UPDATE freight_master SET rate_per_kg = ?, handling_charge_fixed = ? WHERE id = ?'
    ).run(rate_per_kg, handling_charge_fixed ?? 0, id);
    if (result.changes === 0) throw new Error(`Freight rate not found: id ${id}`);
    return db.prepare('SELECT * FROM freight_master WHERE id = ?').get(id);
}

function r(v) { return Math.round(v * 1e6) / 1e6; }

module.exports = { calculateExportCost, getAllFreightRates, updateFreightRate };
