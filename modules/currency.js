/**
 * Currency — Astratech Pricing Tool
 *
 * Step 12 of the pricing flow. Converts a total INR amount to EUR/USD/GBP
 * using the manually-entered rate from currency_rates, then applies a buffer
 * percentage to protect against exchange rate movement.
 *
 * Buffer logic:
 *   If 1 EUR = 90 INR and buffer = 2%, we use 90 × (1 − 0.02) = 88.2 INR/EUR.
 *   Dividing by a lower effective rate produces a higher price in EUR,
 *   so Astratech is covered if EUR strengthens before the invoice is paid.
 */

const { getDb } = require('../database/db');

/**
 * Convert an INR amount to the target currency with buffer.
 *
 * @param {number} amountInr    Total price in INR per piece
 * @param {string} currencyCode 'EUR'|'USD'|'GBP'
 *
 * @returns {{
 *   currencyCode, rateVsInr, bufferPct, effectiveRate,
 *   amountConverted, lastUpdated
 * }}
 */
function convertFromInr(amountInr, currencyCode) {
    const db  = getDb();
    const row = db.prepare(
        'SELECT * FROM currency_rates WHERE currency_code = ?'
    ).get(currencyCode);
    if (!row) throw new Error(`Currency not found: ${currencyCode}`);

    const effectiveRate   = row.rate_vs_inr * (1 - row.buffer_percentage / 100);
    const amountConverted = amountInr / effectiveRate;

    return {
        currencyCode,
        rateVsInr:      row.rate_vs_inr,
        bufferPct:       row.buffer_percentage,
        effectiveRate:   Math.round(effectiveRate * 10000) / 10000,
        amountConverted: Math.round(amountConverted * 1e8) / 1e8,
        lastUpdated:     row.last_updated,
    };
}

/**
 * Returns all three currency rows (for Settings screen).
 */
function getAllCurrencyRates() {
    const db = getDb();
    return db.prepare('SELECT * FROM currency_rates ORDER BY currency_code').all();
}

/**
 * Update exchange rate and/or buffer for a currency.
 *
 * @param {string} currencyCode   'EUR'|'USD'|'GBP'
 * @param {object} data           { rate_vs_inr?, buffer_percentage? }
 */
function updateCurrencyRate(currencyCode, data) {
    const db  = getDb();
    const row = db.prepare('SELECT * FROM currency_rates WHERE currency_code = ?').get(currencyCode);
    if (!row) throw new Error(`Currency not found: ${currencyCode}`);

    const newRate   = data.rate_vs_inr       ?? row.rate_vs_inr;
    const newBuffer = data.buffer_percentage  ?? row.buffer_percentage;

    db.prepare(`
        UPDATE currency_rates
        SET rate_vs_inr = ?, buffer_percentage = ?, last_updated = datetime('now')
        WHERE currency_code = ?
    `).run(newRate, newBuffer, currencyCode);

    return db.prepare('SELECT * FROM currency_rates WHERE currency_code = ?').get(currencyCode);
}

module.exports = { convertFromInr, getAllCurrencyRates, updateCurrencyRate };
