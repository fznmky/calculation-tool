/**
 * Quotation Engine — Astratech Pricing Tool
 *
 * Runs all 14 steps of the pricing flow. Accepts an optional `overrides`
 * object so the frontend Cost Builder can override any individual rate
 * (material, process steps with volume tiers, heat treatment, margins, FX).
 */

const { calculateWeightPerPiece }              = require('./weight-calculator');
const { calculateProcessCost,
        calculateHeatTreatmentCost }           = require('./process-cost');
const { calculatePlatingCost }                 = require('./plating-cost');
const { calculatePackagingCost }               = require('./overhead');
const { calculateExportCost }                  = require('./export-cost');
const { getMaterialByTypeAndGrade }            = require('./materials');
const { getDb }                                = require('../database/db');

// ── Helpers ─────────────────────────────────────────────────────────────────

function r(v) { return Math.round(v * 1e6) / 1e6; }

function getSetting(db, name) {
    const row = db.prepare('SELECT value FROM overhead_settings WHERE setting_name = ?').get(name);
    if (!row) throw new Error(`Overhead setting not found: "${name}"`);
    return row.value;
}

/**
 * Resolve a tiered rate for a given quantity.
 * Tiers: [{ maxQty: number|null, rate: number }, ...]
 * Last tier (maxQty === null) is the "fallback" for all higher quantities.
 */
function resolveTieredRate(tiers, quantity) {
    if (!tiers || tiers.length === 0) return { rate: 0, tierIndex: 0 };
    for (let i = 0; i < tiers.length; i++) {
        const t = tiers[i];
        if (t.maxQty == null || quantity <= Number(t.maxQty)) {
            return { rate: Number(t.rate), tierIndex: i };
        }
    }
    const last = tiers[tiers.length - 1];
    return { rate: Number(last.rate), tierIndex: tiers.length - 1 };
}

/**
 * Run a user-supplied array of custom process steps (with optional volume tiers).
 * Each step: { id?, name, rateType, tiers: [{maxQty, rate}], wasteFactor? }
 */
function runCustomProcessSteps(steps, weightKg, quantity) {
    const results = steps.map((step, idx) => {
        const { rate, tierIndex } = resolveTieredRate(
            step.tiers || [{ maxQty: null, rate: step.rate || 0 }],
            quantity
        );
        let costPerPiece;
        switch (step.rateType) {
            case 'per_kg':    costPerPiece = rate * weightKg; break;
            case 'per_piece': costPerPiece = rate; break;
            default:          costPerPiece = rate / 1000; break; // per_1000pcs
        }
        return {
            id:              step.id || `custom_${idx}`,
            name:            step.name || 'Custom Step',
            rateType:        step.rateType || 'per_1000pcs',
            tiers:           step.tiers || [{ maxQty: null, rate }],
            activeTierIndex: tierIndex,
            rate,
            costPerPiece:    r(costPerPiece),
        };
    });

    const primaryId = steps[0]?.id || 'custom';
    // waste factor: use override if provided, else standard per process type
    const WASTE = { cold_heading: 0.08, hot_forging: 0.12, stamping: 0.20, cnc_turning: 0.25 };
    const wasteFactor = steps[0]?.wasteFactor ?? (WASTE[primaryId] || 0.08);

    return {
        primaryProcess:           primaryId,
        wasteFactor,
        processes:                results,
        totalProcessCostPerPiece: r(results.reduce((s, p) => s + p.costPerPiece, 0)),
        isCustom:                 true,
    };
}

// ── Process catalog (for the /api/processes endpoint) ────────────────────────

const PROCESS_CATALOG = [
    {
        id:          'cold_heading',
        name:        'Cold Heading + Thread Rolling',
        rateType:    'per_1000pcs',
        wasteFactor: 0.08,
        description: 'Standard for M4–M16 hex bolts & socket screws. Uses press tooling + thread rolling dies.',
        applicableTo: ['hex_bolt','socket_screw','hex_nut'],
        sizeBrackets: { 'M4-M8': 800, 'M10-M16': 4500 },
    },
    {
        id:          'hot_forging',
        name:        'Hot Forging + Machining',
        rateType:    'per_kg',
        wasteFactor: 0.12,
        description: 'Used for M20+ bolts and heavy sections. Billet heated to 1100°C, press-forged, trimmed, CNC finished.',
        applicableTo: ['hex_bolt','hex_nut'],
        sizeBrackets: { 'M20-M24': 32 },
    },
    {
        id:          'cnc_turning',
        name:        'CNC Turning (Bar Stock)',
        rateType:    'per_1000pcs',
        wasteFactor: 0.25,
        description: 'CNC lathe from bar stock. Higher waste factor. Used for precision turned parts and large socket screws.',
        applicableTo: ['socket_screw'],
        sizeBrackets: { 'M4-M10': 1800, 'M12-M24': 3200 },
    },
    {
        id:          'thread_tapping',
        name:        'Thread Tapping',
        rateType:    'per_1000pcs',
        wasteFactor: 0,
        description: 'Internal thread tapping for nuts. Usually added as a second operation after cold forming.',
        applicableTo: ['hex_nut'],
        sizeBrackets: { 'M4-M8': 480, 'M10-M16': 900, 'M20-M24': 1600 },
    },
    {
        id:          'stamping',
        name:        'Stamping / Blanking',
        rateType:    'per_1000pcs',
        wasteFactor: 0.20,
        description: 'Progressive die stamping for flat washers. High speed, low cost per piece.',
        applicableTo: ['flat_washer'],
        sizeBrackets: { 'M4-M10': 320, 'M12-M24': 680 },
    },
    {
        id:          'deburring',
        name:        'Deburring / Edge Breaking',
        rateType:    'per_1000pcs',
        wasteFactor: 0,
        description: 'Barrel or vibratory deburring. Often required after machining or forging.',
        applicableTo: ['hex_bolt','socket_screw','hex_nut','flat_washer'],
        sizeBrackets: { 'all': 200 },
    },
    {
        id:          'sorting_inspection',
        name:        '100% Visual Sorting / Inspection',
        rateType:    'per_1000pcs',
        wasteFactor: 0,
        description: 'Manual or automated 100% sorting. Common for automotive and aerospace supply.',
        applicableTo: ['hex_bolt','socket_screw','hex_nut','flat_washer'],
        sizeBrackets: { 'all': 350 },
    },
    {
        id:          'passivation',
        name:        'Passivation (SS only)',
        rateType:    'per_kg',
        wasteFactor: 0,
        description: 'Nitric or citric acid passivation for stainless steel fasteners.',
        applicableTo: ['hex_bolt','socket_screw','hex_nut','flat_washer'],
        sizeBrackets: { 'all': 8 },
    },
    {
        id:          'custom',
        name:        'Custom Process',
        rateType:    'per_1000pcs',
        wasteFactor: 0,
        description: 'Define your own process step with a custom name and rate.',
        applicableTo: ['hex_bolt','socket_screw','hex_nut','flat_washer'],
        sizeBrackets: { 'all': 0 },
    },
];

// ── Main calculation function ─────────────────────────────────────────────────

/**
 * Run the full 14-step quotation calculation.
 *
 * @param {object} input   Core product / order inputs
 * @param {object} overrides  Optional user-supplied rate overrides:
 *   {
 *     materialRatePerKg,   // ₹/kg override for raw material
 *     wastePct,            // scrap/waste % override (0–100)
 *     processSteps,        // [{id,name,rateType,tiers:[{maxQty,rate}],wasteFactor?}]
 *     heatTreatment: {     // Step 4 override
 *       enabled,           // force on/off (null = auto based on grade)
 *       ratePerKg,         // ₹/kg override
 *     },
 *     platingRatePerKg,    // ₹/kg override for surface treatment
 *     packagingRatePerKg,  // ₹/kg override for bulk packaging
 *     packagingRatePer1000,// ₹/1000 override for box packaging
 *     mfgMarginPct,        // manufacturer margin % override
 *     inspectionPct,       // 3rd-party inspection % override
 *     transportPerKg,      // domestic transport ₹/kg override
 *     sourcingPct,         // sourcing overhead % override
 *     fxRateVsInr,         // FX market rate override (e.g. 109.45)
 *     fxBufferPct,         // FX buffer % override
 *     yourMarginPct,       // Astratech selling margin % override
 *   }
 */
function calculateQuotation(input, overrides = {}) {
    const {
        productType,
        standardName,
        size,
        lengthMm,
        materialType,
        materialGrade,
        platingName,
        quantity,
        incoterm,
        destination,
        freightMode   = 'sea_lcl',
        currency,
        packagingType = 'bulk',
    } = input;

    const db = getDb();

    // ── Step 1: Weight per piece ─────────────────────────────────────────────
    const material = getMaterialByTypeAndGrade(materialType, materialGrade);
    if (!material) throw new Error(`Material not found: type="${materialType}", grade="${materialGrade}"`);

    const weightResult = calculateWeightPerPiece({ productType, standardName, size, lengthMm, density: material.density });
    let { weightKg, volumeCm3, dims } = weightResult;
    if (overrides._weightKgOverride != null) weightKg = Number(overrides._weightKgOverride);

    // ── Step 3: Process (needed before Step 2 to get wasteFactor) ───────────
    let processResult;
    if (overrides.processSteps && overrides.processSteps.length > 0) {
        processResult = runCustomProcessSteps(overrides.processSteps, weightKg, quantity);
    } else {
        processResult = calculateProcessCost({ productType, threadDiaMm: dims.thread_diameter_mm, weightKg });
        // Attach tiers = single tier for display consistency
        processResult.processes = processResult.processes.map(p => ({
            ...p,
            tiers: [{ maxQty: null, rate: p.rateType === 'per_kg' ? p.rate : p.rate }],
            activeTierIndex: 0,
        }));
    }

    // ── Step 2: Raw material ─────────────────────────────────────────────────
    const effectiveMaterialRate = overrides.materialRatePerKg != null
        ? Number(overrides.materialRatePerKg)
        : material.rate_per_kg;
    const effectiveWasteFactor = overrides.wastePct != null
        ? Number(overrides.wastePct) / 100
        : processResult.wasteFactor;
    const rawMaterialCostPerPc = weightKg * effectiveMaterialRate * (1 + effectiveWasteFactor);

    // ── Step 4: Heat treatment ───────────────────────────────────────────────
    const HEAT_TREAT_GRADES = ['8.8', '10.9', '12.9'];
    const htAutoRequired = HEAT_TREAT_GRADES.includes(materialGrade);
    const htEnabled = overrides.heatTreatment?.enabled != null
        ? Boolean(overrides.heatTreatment.enabled)
        : htAutoRequired;

    let htCostPerPiece = 0;
    let htRatePerKg = 0;
    if (htEnabled) {
        const defaultHtRow = db.prepare(
            "SELECT rate FROM process_master WHERE process_name='heat_treatment' LIMIT 1"
        ).get();
        htRatePerKg = overrides.heatTreatment?.ratePerKg != null
            ? Number(overrides.heatTreatment.ratePerKg)
            : (defaultHtRow?.rate || 18);
        htCostPerPiece = htRatePerKg * weightKg;
    }

    // ── Step 5: Surface treatment ────────────────────────────────────────────
    let platingResult;
    if (overrides.platingRatePerKg != null) {
        const baseResult = calculatePlatingCost({ platingName, weightKg });
        platingResult = {
            ...baseResult,
            ratePerKg: Number(overrides.platingRatePerKg),
            costPerPiece: r(Number(overrides.platingRatePerKg) * weightKg),
        };
    } else {
        platingResult = calculatePlatingCost({ platingName, weightKg });
    }

    // ── Step 7: Packaging ────────────────────────────────────────────────────
    let packagingResult;
    if (packagingType === 'box') {
        const rate = overrides.packagingRatePer1000 != null
            ? Number(overrides.packagingRatePer1000)
            : getSetting(db, 'packaging_box_per_1000pcs');
        packagingResult = { packagingType, costPerPiece: r(rate / 1000) };
    } else {
        const rate = overrides.packagingRatePerKg != null
            ? Number(overrides.packagingRatePerKg)
            : getSetting(db, 'packaging_bulk_per_kg');
        packagingResult = { packagingType, costPerPiece: r(rate * weightKg), ratePerKg: rate };
    }

    // ── Step 8: Manufacturer subtotal ────────────────────────────────────────
    let mfgSubtotalPerPc = r(
        rawMaterialCostPerPc +
        processResult.totalProcessCostPerPiece +
        htCostPerPiece +
        platingResult.costPerPiece +
        packagingResult.costPerPiece
    );
    if (overrides._mfgSubtotalOverride != null) {
        mfgSubtotalPerPc = Number(overrides._mfgSubtotalOverride);
    }

    // ── Step 9: Manufacturer margin ──────────────────────────────────────────
    const mfgMarginPct = overrides.mfgMarginPct != null
        ? Number(overrides.mfgMarginPct)
        : getSetting(db, 'manufacturer_margin');
    const mfgMarginPerPc  = r(mfgSubtotalPerPc * (mfgMarginPct / 100));
    const mfgPricePerPc   = r(mfgSubtotalPerPc + mfgMarginPerPc);

    // ── Step 10: Astratech India costs ───────────────────────────────────────
    const inspectionPct     = overrides.inspectionPct != null ? Number(overrides.inspectionPct) : getSetting(db, 'third_party_inspection');
    const transportPerKg    = overrides.transportPerKg != null ? Number(overrides.transportPerKg) : getSetting(db, 'domestic_transport_per_kg');
    const sourcingPct       = overrides.sourcingPct != null ? Number(overrides.sourcingPct) : getSetting(db, 'sourcing_overhead');

    const inspectionPerPc    = r(mfgPricePerPc * (inspectionPct / 100));
    const transportPerPc     = r(weightKg * transportPerKg);
    const sourcingPerPc      = r(mfgPricePerPc * (sourcingPct / 100));
    const totalIndiaCostPerPc = r(inspectionPerPc + transportPerPc + sourcingPerPc);
    const priceBeforeExportPerPc = r(mfgPricePerPc + totalIndiaCostPerPc);

    // ── Step 11: Export costs ────────────────────────────────────────────────
    const exportCost = calculateExportCost({
        incoterm, destination, freightMode, weightKg, quantity,
        fobValuePerPc: priceBeforeExportPerPc,
    });
    const totalInrPerPc = r(priceBeforeExportPerPc + exportCost.totalExportCostPerPc);

    // ── Step 12: Currency conversion ─────────────────────────────────────────
    const fxRow = db.prepare('SELECT * FROM currency_rates WHERE currency_code = ?').get(currency);
    if (!fxRow) throw new Error(`Currency not found: ${currency}`);
    const fxRateVsInr  = overrides.fxRateVsInr != null ? Number(overrides.fxRateVsInr) : fxRow.rate_vs_inr;
    const fxBufferPct  = overrides.fxBufferPct != null ? Number(overrides.fxBufferPct) : fxRow.buffer_percentage;
    const effectiveFxRate = fxRateVsInr * (1 - fxBufferPct / 100);
    const amountConverted = totalInrPerPc / effectiveFxRate;

    // ── Step 13: Astratech margin ─────────────────────────────────────────────
    const yourMarginPct  = overrides.yourMarginPct != null ? Number(overrides.yourMarginPct) : getSetting(db, 'your_margin');
    const marginAmount   = amountConverted * (yourMarginPct / 100);
    const finalPerPc     = amountConverted + marginAmount;

    // ── Final price ───────────────────────────────────────────────────────────
    const finalPer1000 = finalPerPc * 1000;
    const finalPerKg   = finalPerPc / weightKg;

    // ── Full breakdown ────────────────────────────────────────────────────────
    const breakdown = {
        step1_weight: {
            label: 'Weight per piece', weightKg, volumeCm3, density: material.density, dims,
        },
        step2_rawMaterial: {
            label: 'Raw material cost',
            materialName: material.name,
            materialGrade,
            ratePerKg: effectiveMaterialRate,
            defaultRatePerKg: material.rate_per_kg,
            wasteFactor: effectiveWasteFactor,
            defaultWasteFactor: processResult.wasteFactor,
            wastePct: `${(effectiveWasteFactor * 100).toFixed(0)}%`,
            costPerPc_inr: r(rawMaterialCostPerPc),
        },
        step3_process: {
            label: 'Manufacturing processes',
            primaryProcess: processResult.primaryProcess,
            processes: processResult.processes,
            isCustom: processResult.isCustom || false,
            costPerPc_inr: r(processResult.totalProcessCostPerPiece),
        },
        step4_heatTreatment: {
            label: 'Heat treatment',
            required: htEnabled,
            autoRequired: htAutoRequired,
            ratePerKg: htRatePerKg,
            defaultRatePerKg: 18,
            costPerPc_inr: r(htCostPerPiece),
        },
        step5_plating: {
            label: 'Surface treatment',
            platingName: platingResult.platingName,
            ratePerKg: platingResult.ratePerKg,
            costPerPc_inr: r(platingResult.costPerPiece),
        },
        step6_secondary: {
            label: 'Secondary operations',
            costPerPc_inr: 0,
            note: 'Add extra steps above (e.g. deburring, sorting) in Manufacturing Processes',
        },
        step7_packaging: {
            label: 'Packaging',
            packagingType,
            ratePerKg: packagingResult.ratePerKg || null,
            costPerPc_inr: packagingResult.costPerPiece,
        },
        step8_mfgSubtotal: {
            label: 'Manufacturer subtotal',
            costPerPc_inr: mfgSubtotalPerPc,
        },
        step9_mfgMargin: {
            label: 'Manufacturer margin',
            marginPct: mfgMarginPct,
            defaultMarginPct: getSetting(db, 'manufacturer_margin'),
            marginPerPc_inr: mfgMarginPerPc,
            mfgPricePerPc_inr: mfgPricePerPc,
        },
        step10_indiaCosts: {
            label: 'Astratech India costs',
            thirdPartyInspectionPct: inspectionPct,
            thirdPartyInspection_inr: inspectionPerPc,
            domesticTransportPerKg: transportPerKg,
            domesticTransport_inr: transportPerPc,
            sourcingOverheadPct: sourcingPct,
            sourcingOverhead_inr: sourcingPerPc,
            totalIndiaCost_inr: totalIndiaCostPerPc,
            priceBeforeExport_inr: priceBeforeExportPerPc,
        },
        step11_exportCosts: {
            label: 'Export costs',
            incoterm, destination, freightMode,
            breakdown: exportCost.breakdown,
            totalExportCost_inr: exportCost.totalExportCostPerPc,
            totalInrPerPc,
        },
        step12_currency: {
            label: 'Currency conversion',
            fromInr: totalInrPerPc,
            currency,
            rateVsInr: fxRateVsInr,
            defaultRateVsInr: fxRow.rate_vs_inr,
            bufferPct: fxBufferPct,
            effectiveRate: Math.round(effectiveFxRate * 10000) / 10000,
            amountConverted: Math.round(amountConverted * 1e8) / 1e8,
            lastUpdated: fxRow.last_updated,
        },
        step13_margin: {
            label: 'Astratech margin',
            marginPct: yourMarginPct,
            defaultMarginPct: getSetting(db, 'your_margin'),
            marginAmount: Math.round(marginAmount * 1e8) / 1e8,
            currency,
        },
        step14_final: {
            label: 'Final customer price',
            currency,
            perPiece: finalPerPc,
            per1000: Math.round(finalPer1000 * 100) / 100,
            perKg: Math.round(finalPerKg * 100) / 100,
        },
    };

    return {
        input: { ...input, materialName: material.name },
        finalPrice: {
            currency,
            perPiece: Math.round(finalPerPc * 10000) / 10000,
            perPiece_inr: Math.round((finalPerPc * effectiveFxRate) * 100) / 100,
            per1000:  Math.round(finalPer1000 * 100) / 100,
            perKg:    Math.round(finalPerKg * 100) / 100,
        },
        breakdown,
        overridesApplied: Object.keys(overrides).filter(k => overrides[k] != null),
    };
}

// ── History helpers ──────────────────────────────────────────────────────────

function saveToHistory(quotationResult, notes = '') {
    const db = getDb();
    const { input, finalPrice, breakdown } = quotationResult;
    const productDescription = [
        input.standardName, input.size,
        input.lengthMm ? `× ${input.lengthMm}mm` : '',
        input.materialGrade, input.platingName,
    ].filter(Boolean).join(' ');

    const result = db.prepare(`
        INSERT INTO calculation_history
          (product_description, quantity, material, finish,
           incoterm, destination, cost_breakdown_json,
           final_price_per_pc, currency, notes)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
        productDescription, input.quantity,
        `${input.materialType} ${input.materialGrade}`,
        input.platingName, input.incoterm,
        input.destination ?? null,
        JSON.stringify({ input, breakdown }),
        finalPrice.perPiece, finalPrice.currency,
        notes ?? null,
    );
    return result.lastInsertRowid;
}

function getHistory({ limit = 50, offset = 0, search = '' } = {}) {
    const db = getDb();
    const like = `%${search}%`;
    return db.prepare(`
        SELECT id, timestamp, product_description, quantity, material, finish,
               incoterm, destination, final_price_per_pc, currency, notes
        FROM calculation_history
        WHERE product_description LIKE ? OR material LIKE ? OR notes LIKE ?
        ORDER BY timestamp DESC LIMIT ? OFFSET ?
    `).all(like, like, like, limit, offset);
}

function getHistoryById(id) {
    const db  = getDb();
    const row = db.prepare('SELECT * FROM calculation_history WHERE id = ?').get(id);
    if (!row) return null;
    const parsed = JSON.parse(row.cost_breakdown_json);
    const hasInput = parsed && parsed.input && parsed.breakdown;
    return {
        ...row,
        saved_input:    hasInput ? parsed.input    : null,
        cost_breakdown: hasInput ? parsed.breakdown : parsed,
    };
}

function deleteHistoryById(id) {
    const db = getDb();
    return db.prepare('DELETE FROM calculation_history WHERE id = ?').run(id).changes > 0;
}

function calculateReverseQuotation(input, targetPrice, overrides = {}) {
    let low = 0;
    let high = targetPrice * 1000;
    let bestRes = null;
    let mid = 0;
    const zeroRes = calculateQuotation(input, { ...overrides, _mfgSubtotalOverride: 0 });
    if (zeroRes.finalPrice.perPiece > targetPrice) {
        return { achievable: false, message: "Target price is too low. Fixed logistics and margins cost " + zeroRes.finalPrice.perPiece, breakdown: zeroRes.breakdown };
    }
    for (let i = 0; i < 50; i++) {
        mid = (low + high) / 2;
        const res = calculateQuotation(input, { ...overrides, _mfgSubtotalOverride: mid });
        bestRes = res;
        if (res.finalPrice.perPiece > targetPrice) high = mid;
        else low = mid;
    }
    const actualSubtotal = calculateQuotation(input, overrides).breakdown.step8_mfgSubtotal.costPerPc_inr;
    return { achievable: true, targetCustomerPrice: targetPrice, allowableMfgSubtotal_inr: Math.round(mid*1e6)/1e6, actualMfgSubtotal_inr: actualSubtotal, difference_inr: Math.round((mid - actualSubtotal)*1e6)/1e6, result: bestRes };
}

module.exports = {
    calculateReverseQuotation,
    calculateQuotation,
    saveToHistory,
    getHistory,
    getHistoryById,
    deleteHistoryById,
    PROCESS_CATALOG,
    calculateReverseQuotation,
};
