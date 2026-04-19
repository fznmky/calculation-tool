/**
 * Process Cost — Astratech Pricing Tool
 *
 * Determines the correct manufacturing process for each product type/size,
 * looks up rates from process_master, and returns per-piece INR cost.
 * Also handles heat treatment (Steps 3 & 4 of the pricing flow).
 */

const { getDb } = require('../database/db');

// Waste material factors by primary process (used in Step 2 — material cost)
const WASTE_FACTORS = {
    cold_heading: 0.08,
    hot_forging:  0.12,
    stamping:     0.20,
    cnc_turning:  0.25,
};

// Property classes that require heat treatment (quench & temper)
const HEAT_TREAT_GRADES = ['8.8', '10.9', '12.9'];

/**
 * Map thread diameter (mm) to the size bracket string used in process_master.
 * @param {number} d           Thread diameter in mm
 * @param {'standard'|'stamping'} mode  Stamping uses different bracket splits
 */
function getSizeBracket(d, mode = 'standard') {
    if (mode === 'stamping') {
        return d <= 10 ? 'M4-M10' : 'M12-M24';
    }
    if (d <= 8)  return 'M4-M8';
    if (d <= 16) return 'M10-M16';
    return 'M20-M24';
}

function getRate(db, processName, bracket) {
    const row = db.prepare(
        'SELECT * FROM process_master WHERE process_name = ? AND size_bracket = ?'
    ).get(processName, bracket);
    if (!row) throw new Error(`No process rate found: ${processName} / ${bracket}`);
    return row;
}

/**
 * Calculate manufacturing process cost per piece.
 *
 * Process selection logic:
 *   hex_bolt:     M4–M16 → cold_heading;  M20–M24 → hot_forging
 *   socket_screw: M4–M16 → cold_heading;  M20–M24 → cnc_turning
 *   hex_nut:      M4–M16 → cold_heading + tapping;  M20–M24 → hot_forging + tapping
 *   flat_washer:  all sizes → stamping
 *
 * @param {object} params
 * @param {string} params.productType    'hex_bolt'|'socket_screw'|'hex_nut'|'flat_washer'
 * @param {number} params.threadDiaMm   Thread diameter in mm (from standards_library)
 * @param {number} params.weightKg      Weight per piece (needed for per_kg rates)
 *
 * @returns {{ primaryProcess, wasteFactor, processes, totalProcessCostPerPiece }}
 */
function calculateProcessCost({ productType, threadDiaMm, weightKg }) {
    const db = getDb();
    const d  = threadDiaMm;
    const processes = [];
    let primaryProcess;

    switch (productType) {

        case 'hex_bolt': {
            if (d <= 16) {
                primaryProcess = 'cold_heading';
                const row = getRate(db, 'cold_heading', getSizeBracket(d));
                processes.push({
                    id:          'cold_heading',
                    name:        'Cold Heading + Thread Rolling',
                    rateType:    row.rate_type,
                    rate:        row.rate,
                    costPerPiece: row.rate / 1000,
                });
            } else {
                primaryProcess = 'hot_forging';
                const row = getRate(db, 'hot_forging', 'M20-M24');
                processes.push({
                    id:          'hot_forging',
                    name:        'Hot Forging + Machining',
                    rateType:    row.rate_type,
                    rate:        row.rate,
                    costPerPiece: row.rate * weightKg,
                });
            }
            break;
        }

        case 'socket_screw': {
            if (d <= 16) {
                primaryProcess = 'cold_heading';
                const row = getRate(db, 'cold_heading', getSizeBracket(d));
                processes.push({
                    id:          'cold_heading',
                    name:        'Cold Heading + Thread Rolling',
                    rateType:    row.rate_type,
                    rate:        row.rate,
                    costPerPiece: row.rate / 1000,
                });
            } else {
                primaryProcess = 'cnc_turning';
                const row = getRate(db, 'cnc_turning', 'M12-M24');
                processes.push({
                    id:          'cnc_turning',
                    name:        'CNC Turning',
                    rateType:    row.rate_type,
                    rate:        row.rate,
                    costPerPiece: row.rate / 1000,
                });
            }
            break;
        }

        case 'hex_nut': {
            if (d <= 16) {
                primaryProcess = 'cold_heading';
                const bracket = getSizeBracket(d);
                const formRow = getRate(db, 'cold_heading', bracket);
                processes.push({
                    id:          'cold_heading',
                    name:        'Cold Forming (Nut)',
                    rateType:    formRow.rate_type,
                    rate:        formRow.rate,
                    costPerPiece: formRow.rate / 1000,
                });
                const tapRow = getRate(db, 'tapping', bracket);
                processes.push({
                    id:          'thread_tapping',
                    name:        'Thread Tapping',
                    rateType:    tapRow.rate_type,
                    rate:        tapRow.rate,
                    costPerPiece: tapRow.rate / 1000,
                });
            } else {
                primaryProcess = 'hot_forging';
                const forgRow = getRate(db, 'hot_forging', 'M20-M24');
                processes.push({
                    id:          'hot_forging',
                    name:        'Hot Forging (Nut)',
                    rateType:    forgRow.rate_type,
                    rate:        forgRow.rate,
                    costPerPiece: forgRow.rate * weightKg,
                });
                const tapRow = getRate(db, 'tapping', 'M20-M24');
                processes.push({
                    id:          'thread_tapping',
                    name:        'Thread Tapping',
                    rateType:    tapRow.rate_type,
                    rate:        tapRow.rate,
                    costPerPiece: tapRow.rate / 1000,
                });
            }
            break;
        }

        case 'flat_washer': {
            primaryProcess = 'stamping';
            const row = getRate(db, 'stamping', getSizeBracket(d, 'stamping'));
            processes.push({
                id:          'stamping',
                name:        'Stamping / Blanking',
                rateType:    row.rate_type,
                rate:        row.rate,
                costPerPiece: row.rate / 1000,
            });
            break;
        }

        default:
            throw new Error(`Unsupported product type: ${productType}`);
    }

    const totalProcessCostPerPiece = processes.reduce((sum, p) => sum + p.costPerPiece, 0);

    return {
        primaryProcess,
        wasteFactor: WASTE_FACTORS[primaryProcess],
        processes,
        totalProcessCostPerPiece,
    };
}

/**
 * Calculate heat treatment (quench & temper) cost per piece.
 * Only applies to property classes 8.8, 10.9, 12.9.
 *
 * @param {object} params
 * @param {string} params.grade     e.g. '8.8', 'SS304 / A2-70'
 * @param {number} params.weightKg  Weight per piece in kg
 */
function calculateHeatTreatmentCost({ grade, weightKg }) {
    if (!HEAT_TREAT_GRADES.includes(grade)) {
        return { required: false, costPerPiece: 0 };
    }

    const db  = getDb();
    const row = db.prepare(
        "SELECT * FROM process_master WHERE process_name = 'heat_treatment' LIMIT 1"
    ).get();
    if (!row) throw new Error("No heat_treatment rate in process_master");

    return {
        required:     true,
        rate:         row.rate,          // INR per kg
        rateType:     row.rate_type,
        costPerPiece: row.rate * weightKg,
    };
}

module.exports = { calculateProcessCost, calculateHeatTreatmentCost, WASTE_FACTORS };
