/**
 * reverse-calculator-ui.js
 */

(function() {

let debounceTimer = null;
const NEEDS_DEST = ['FOB', 'CIF', 'DAP', 'DDP'];
const NEEDS_FREIGHT = ['CIF', 'DAP', 'DDP'];

function init() {
    triggerCalculate();
}

function onIncotermChange() {
    const incoterm = document.getElementById('rf-incoterm').value;
    document.getElementById('rev-dest-group').style.display = NEEDS_DEST.includes(incoterm) ? '' : 'none';
    document.getElementById('rev-freight-group').style.display = NEEDS_FREIGHT.includes(incoterm) ? '' : 'none';
    triggerCalculate();
}

function getFormValues() {
    const incoterm = document.getElementById('rf-incoterm').value;
    return {
        targetPrice: Number(document.getElementById('rf-targetPrice').value) || 0,
        currency: document.getElementById('rf-currency').value,
        quantity: Number(document.getElementById('rf-qty').value) || 1000,
        incoterm,
        destination: NEEDS_DEST.includes(incoterm) ? document.getElementById('rf-destination').value : undefined,
        freightMode: NEEDS_FREIGHT.includes(incoterm) ? document.getElementById('rf-freightMode').value : 'sea_lcl',
        weight: Number(document.getElementById('rf-weight').value) || 0,
    };
}

function isFormComplete(vals) {
    if (!vals.targetPrice || !vals.weight || !vals.incoterm || !vals.currency) return false;
    if (NEEDS_DEST.includes(vals.incoterm) && !vals.destination) return false;
    return true;
}

function triggerCalculate() {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(calculate, 380);
}

function setCalcStatus(state) {
    const el = document.getElementById('rev-calc-status');
    if (!el) return;
    if (state === 'calculating') {
        el.className = 'calc-status-badge calculating';
        el.innerHTML = '<div class="spinner" style="width:12px;height:12px;border-width:2px;"></div> Calculating...';
    } else if (state === 'done') {
        el.className = 'calc-status-badge done';
        el.innerHTML = '✓ Reverse calc ready';
        setTimeout(() => { el.className = 'calc-status-badge'; el.innerHTML = ''; }, 3000);
    } else {
        el.className = 'calc-status-badge';
        el.innerHTML = '';
    }
}

async function calculate() {
    const vals = getFormValues();
    if (!isFormComplete(vals)) {
        showPlaceholder();
        setCalcStatus('');
        return;
    }

    setCalcStatus('calculating');
    
    try {
        const payload = {
            targetPrice: vals.targetPrice,
            productType: 'hex_bolt',
            standardName: 'DIN 931',
            size: 'M8',
            lengthMm: 40,
            materialType: 'steel',
            materialGrade: '8.8',
            platingName: 'Plain / Self Colour',
            quantity: vals.quantity,
            incoterm: vals.incoterm,
            destination: vals.destination,
            freightMode: vals.freightMode,
            currency: vals.currency,
            overrides: {
                _weightKgOverride: vals.weight
            }
        };

        const result = await API.post('/api/quotations/reverse', payload);
        renderBreakdown(result, vals);
        setCalcStatus('done');
    } catch (err) {
        showError(err.message);
        setCalcStatus('');
    }
}

function showPlaceholder() {
    document.getElementById('rev-calc-breakdown').innerHTML = `
        <div class="breakdown-placeholder">
            <div class="placeholder-icon">
                <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                    <rect x="4" y="2" width="16" height="20" rx="2"/>
                    <line x1="8" y1="6" x2="16" y2="6"/>
                </svg>
            </div>
            <h3>Ready to reverse calculate</h3>
            <p>Enter the target customer price and order details to see what manufacturing cost you need to achieve.</p>
        </div>`;
}

function showError(msg) {
    document.getElementById('rev-calc-breakdown').innerHTML = `
        <div class="breakdown-placeholder" style="border-color:rgba(248,113,113,0.3);">
            <h3 style="color:var(--error);">Calculation error</h3>
            <p class="text-muted">${esc(msg)}</p>
        </div>`;
}

function esc(str) { return String(str ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }

function renderBreakdown(res, vals) {
    if (!res.achievable) {
        document.getElementById('rev-calc-breakdown').innerHTML = `
            <div class="price-card" style="border-color:var(--error); background:rgba(248,113,113,0.05);">
                <h3 style="color:var(--error); margin-bottom:10px;">Target Price Unachievable</h3>
                <p>${esc(res.message)}</p>
            </div>
        `;
        return;
    }

    const { targetCustomerPrice, allowableMfgSubtotal_inr, actualMfgSubtotal_inr, difference_inr, result } = res;
    const b = result.breakdown;
    const sym = { EUR: '€', USD: '$', GBP: '£' }[vals.currency] || vals.currency;
    
    // Build reverse steps block
    const html = `
        <div class="price-card" style="margin-bottom: 24px;">
            <div class="price-card-header">
                <div class="price-card-label">Target Customer Price</div>
                <div class="price-tag">${esc(vals.incoterm)}${vals.destination ? ' -> ' + vals.destination : ''}</div>
            </div>
            <div class="price-main">
                <span class="price-symbol">${sym}</span>
                <span class="price-value">${targetCustomerPrice.toFixed(4)}</span>
                <span class="price-unit">per piece</span>
            </div>
        </div>

        <div class="breakdown-steps">
            <div class="breakdown-step">
                <div class="step-header">
                    <div class="step-label" style="font-weight:600;">Target Sales Price</div>
                    <div class="step-cost">${sym}${targetCustomerPrice.toFixed(4)}</div>
                </div>
            </div>
            <div class="breakdown-step">
                <div class="step-header">
                    <div class="step-label" style="padding-left:24px;">Less: Astratech Margin (${b.step13_margin.marginPct}%)</div>
                    <div class="step-cost" style="color:var(--error);">- ${sym}${b.step13_margin.marginAmount.toFixed(4)}</div>
                </div>
            </div>
            <div class="breakdown-step">
                <div class="step-header">
                    <div class="step-label" style="font-weight:600;">Converted to INR (Rate: ₹${b.step12_currency.effectiveRate})</div>
                    <div class="step-cost">₹${b.step12_currency.fromInr.toFixed(4)}</div>
                </div>
            </div>
            
            <div class="breakdown-step">
                <div class="step-header">
                    <div class="step-label" style="padding-left:24px;">Less: Export Costs</div>
                    <div class="step-cost" style="color:var(--error);">- ₹${b.step11_exportCosts.totalExportCost_inr.toFixed(4)}</div>
                </div>
            </div>
            <div class="breakdown-step">
                <div class="step-header">
                    <div class="step-label" style="padding-left:24px;">Less: India Logistics & Inspection</div>
                    <div class="step-cost" style="color:var(--error);">- ₹${b.step10_indiaCosts.totalIndiaCost_inr.toFixed(4)}</div>
                </div>
            </div>
            <div class="breakdown-step">
                <div class="step-header">
                    <div class="step-label" style="padding-left:24px;">Less: Mfg Margin (${b.step9_mfgMargin.marginPct}%)</div>
                    <div class="step-cost" style="color:var(--error);">- ₹${b.step9_mfgMargin.marginPerPc_inr.toFixed(4)}</div>
                </div>
            </div>

            <div class="breakdown-step" style="background:var(--accent-dim); border-color:var(--border-accent);">
                <div class="step-header">
                    <div class="step-label" style="color:var(--text-primary); font-weight:700;">Allowable Manufacturer Cost</div>
                    <div class="step-cost" style="color:var(--accent); font-weight:700; font-size:18px;">₹${allowableMfgSubtotal_inr.toFixed(4)} <small>per pc</small></div>
                </div>
            </div>
        </div>

        <div style="margin-top:24px; padding:16px; background:var(--bg-elevated); border:1px solid var(--border-light); border-radius:8px;">
            <p style="margin:0 0 8px 0; font-size:14px;"><strong>Target Manufacturing Cost:</strong> ₹${allowableMfgSubtotal_inr.toFixed(4)} per piece (₹${(allowableMfgSubtotal_inr/vals.weight).toFixed(2)} per kg)</p>
            <p style="margin:0; font-size:13px; color:var(--text-secondary);">This is the absolute maximum price you must negotiate with the manufacturer to maintain your desired margins.</p>
        </div>
    `;

    document.getElementById('rev-calc-breakdown').innerHTML = html;
}

document.addEventListener('DOMContentLoaded', () => {
    document.getElementById('rf-incoterm').addEventListener('change', onIncotermChange);
    ['rf-targetPrice','rf-weight','rf-qty','rf-destination','rf-freightMode','rf-currency'].forEach(id => {
        const el = document.getElementById(id);
        if (el) {
            el.addEventListener('change', triggerCalculate);
            el.addEventListener('input', triggerCalculate);
        }
    });
});

registerScreen('reverse-calculator', init);

})();
