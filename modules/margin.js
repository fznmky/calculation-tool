/**
 * Margin — Astratech Pricing Tool
 *
 * Step 13 of the pricing flow. Applies Astratech's profit margin to the
 * post-conversion price (in EUR/USD/GBP). The margin percentage is read
 * from overhead_settings so it can be changed from the Settings screen.
 */

const { getDb } = require('../database/db');

/**
 * Apply Astratech's selling margin to the converted price.
 *
 * @param {number} priceInCurrency  Price in target currency, after conversion
 *
 * @returns {{ marginPct, marginAmount, finalPrice }}
 */
function applyYourMargin(priceInCurrency) {
    const db  = getDb();
    const row = db.prepare(
        "SELECT value FROM overhead_settings WHERE setting_name = 'your_margin'"
    ).get();
    if (!row) throw new Error("Overhead setting 'your_margin' not found");

    const marginPct    = row.value;
    const marginAmount = priceInCurrency * (marginPct / 100);
    const finalPrice   = priceInCurrency + marginAmount;

    return {
        marginPct,
        marginAmount: Math.round(marginAmount * 1e8) / 1e8,
        finalPrice:   Math.round(finalPrice   * 1e8) / 1e8,
    };
}

module.exports = { applyYourMargin };
