/**
 * Weight Calculator — Astratech Pricing Tool
 *
 * All inputs in mm, all volumes in mm³ → converted to cm³ → weight in grams → kg.
 * Density in g/cm³ (from materials table).
 *
 * Geometry notes:
 *   Regular hexagon with across-flats = s:  Area = (√3/2) × s²
 *   Cylinder with diameter d, height h:     Volume = (π/4) × d² × h
 *   Hex prism with AF = s, height h:        Volume = (√3/2) × s² × h
 *   Annular ring (OD, ID, thickness t):     Volume = (π/4) × (OD²−ID²) × t
 *
 * Bolt/screw nominal length = shank length UNDER the head (DIN convention).
 * Head volume is calculated separately from shank volume.
 */

const { getDb } = require('../database/db');

const SQRT3_OVER_2 = Math.sqrt(3) / 2;
const PI_OVER_4 = Math.PI / 4;

// ─── Geometry helpers ──────────────────────────────────────────────────────

function hexPrismVolume(acrossFlats, height) {
    return SQRT3_OVER_2 * acrossFlats * acrossFlats * height;
}

function cylinderVolume(diameter, height) {
    return PI_OVER_4 * diameter * diameter * height;
}

function annularVolume(outerDia, innerDia, thickness) {
    return PI_OVER_4 * (outerDia * outerDia - innerDia * innerDia) * thickness;
}

// mm³ + g/cm³ → kg
function volumeToWeightKg(volumeMm3, densityGPerCm3) {
    const volumeCm3 = volumeMm3 / 1000;
    const weightG = volumeCm3 * densityGPerCm3;
    return weightG / 1000;
}

// ─── Per-type weight formulas ───────────────────────────────────────────────

/**
 * DIN 933 — Hex Bolt (full thread)
 * Head: hexagonal prism (using across_flats, head_height)
 * Shank: cylinder (nominal thread diameter × nominal length)
 * Note: chamfer at tip and thread-relief are small; ignored for pricing accuracy.
 */
function calcHexBoltVolume(dims, lengthMm) {
    const { across_flats_mm: s, head_height_mm: k, thread_diameter_mm: d } = dims;
    const headVol  = hexPrismVolume(s, k);
    const shankVol = cylinderVolume(d, lengthMm);
    return headVol + shankVol;
}

/**
 * DIN 912 — Socket Head Cap Screw
 * Head: solid cylinder minus the hex socket recess
 * Shank: cylinder (nominal thread diameter × nominal length)
 * Socket depth ≈ 65% of head height (standard for metric SHCS).
 */
function calcSocketScrewVolume(dims, lengthMm) {
    const {
        head_diameter_mm: D,
        head_height_mm:   k,
        across_flats_mm:  key,   // hex key / Allen key size
        thread_diameter_mm: d,
    } = dims;
    const headVol     = cylinderVolume(D, k);
    const socketDepth = 0.65 * k;
    // Hex socket is an internal hexagonal recess (across-flats = key size)
    const socketVol   = hexPrismVolume(key, socketDepth);
    const shankVol    = cylinderVolume(d, lengthMm);
    return (headVol - socketVol) + shankVol;
}

/**
 * DIN 934 — Hex Nut
 * Outer: hexagonal prism (using across_flats, nut_thickness)
 * Minus: threaded bore cylinder (using nominal thread diameter)
 * Thread minor diameter is slightly smaller, but nominal dia is standard for pricing.
 */
function calcHexNutVolume(dims) {
    const { across_flats_mm: s, nut_thickness_mm: m, thread_diameter_mm: d } = dims;
    const hexVol  = hexPrismVolume(s, m);
    const boreVol = cylinderVolume(d, m);
    return hexVol - boreVol;
}

/**
 * DIN 125 — Flat Washer (Form A)
 * Simple annular ring: OD, ID, thickness.
 */
function calcFlatWasherVolume(dims) {
    const {
        washer_outer_diameter_mm: OD,
        washer_inner_diameter_mm: ID,
        washer_thickness_mm: t,
    } = dims;
    return annularVolume(OD, ID, t);
}

// ─── Public API ─────────────────────────────────────────────────────────────

/**
 * Look up standard dimensions from the database.
 * @param {string} productType  e.g. 'hex_bolt'
 * @param {string} standardName e.g. 'DIN 933'
 * @param {string} size         e.g. 'M12'
 * @returns {object|null}
 */
function getDimensions(productType, standardName, size) {
    const db = getDb();
    return db.prepare(`
        SELECT * FROM standards_library
        WHERE product_type = ? AND standard_name = ? AND size = ?
        LIMIT 1
    `).get(productType, standardName, size);
}

/**
 * Look up geometry_type for a product type key.
 * Falls back to the type_key itself for backward compatibility.
 */
function getGeometryType(typeKey) {
    const db = getDb();
    const row = db.prepare('SELECT geometry_type FROM product_types WHERE type_key = ?').get(typeKey);
    return row ? row.geometry_type : typeKey;
}

/**
 * Calculate weight per piece in kg.
 *
 * @param {object} params
 * @param {string} params.productType   'hex_bolt' | 'socket_screw' | 'hex_nut' | 'flat_washer'
 * @param {string} params.standardName  'DIN 933' | 'DIN 912' | 'DIN 934' | 'DIN 125'
 * @param {string} params.size          'M4' … 'M24'
 * @param {number} params.lengthMm      Nominal length in mm (bolts/screws only; ignored for nuts/washers)
 * @param {number} params.density       Material density in g/cm³
 *
 * @returns {{ weightKg: number, volumeCm3: number, dims: object }}
 */
function calculateWeightPerPiece({ productType, standardName, size, lengthMm, density }) {
    const dims = getDimensions(productType, standardName, size);
    if (!dims) {
        throw new Error(`No dimensions found for ${standardName} ${size} (${productType})`);
    }

    let volumeMm3;
    const geometryType = getGeometryType(productType);

    switch (geometryType) {
        case 'hex_bolt':
            if (!lengthMm) throw new Error('lengthMm required for hex_bolt geometry');
            volumeMm3 = calcHexBoltVolume(dims, lengthMm);
            break;
        case 'socket_screw':
            if (!lengthMm) throw new Error('lengthMm required for socket_screw geometry');
            volumeMm3 = calcSocketScrewVolume(dims, lengthMm);
            break;
        case 'hex_nut':
            volumeMm3 = calcHexNutVolume(dims);
            break;
        case 'flat_washer':
            volumeMm3 = calcFlatWasherVolume(dims);
            break;
        default:
            throw new Error(`Unsupported geometry type: ${geometryType} (product type: ${productType})`);
    }

    const volumeCm3 = volumeMm3 / 1000;
    const weightKg  = volumeToWeightKg(volumeMm3, density);

    return {
        weightKg:  Math.round(weightKg * 1e8) / 1e8,   // round to 8 decimal places
        volumeCm3: Math.round(volumeCm3 * 1e6) / 1e6,
        dims,
    };
}

/**
 * Returns a list of all sizes available for a given product type + standard.
 */
function getAvailableSizes(productType, standardName) {
    const db = getDb();
    return db.prepare(`
        SELECT size, thread_diameter_mm FROM standards_library
        WHERE product_type = ? AND standard_name = ?
        ORDER BY thread_diameter_mm
    `).all(productType, standardName).map(r => r.size);
}

module.exports = {
    calculateWeightPerPiece,
    getDimensions,
    getAvailableSizes,
    getGeometryType,
};
