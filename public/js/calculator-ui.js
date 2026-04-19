/**
 * calculator-ui.js — Price Calculator screen with Combobox inputs
 */

(function() {

let lastResult    = null;
let allMaterials  = [];
let allPlatings   = [];
let processCatalog = [];
let debounceTimer = null;
let cbCallbackRegistered = false;

// Combobox instances
let cbProductType, cbStandard, cbSize, cbMaterialGrade, cbPlating;

const NEEDS_DEST    = ['FOB', 'CIF', 'DAP', 'DDP'];
const NEEDS_FREIGHT = ['CIF', 'DAP', 'DDP'];

// Dynamic product type data — loaded from API on init
let productTypesMap = {};  // typeKey → { label, standards[], needs_length, geometry_type }

const BAR_COLORS = [
    '#C8A04A', '#60A5FA', '#34D399', '#F87171',
    '#A78BFA', '#FBBF24', '#FB923C', '#22D3EE',
];

async function init() {
    // Load product types + reference data on first visit
    if (!Object.keys(productTypesMap).length) {
        try {
            const [standards, materials, platings, procs] = await Promise.all([
                API.get('/api/settings/standards'),
                API.get('/api/materials'),
                API.get('/api/settings/plating'),
                API.get('/api/quotations/processes').catch(() => []),
            ]);
            productTypesMap = standards;
            allMaterials    = materials;
            allPlatings     = platings;
            processCatalog  = procs;
        } catch (err) {
            toast('Failed to load reference data: ' + err.message, 'error');
        }
    }

    // Initialize comboboxes once we have product type data
    if (!cbProductType) {
        initComboboxes();
    }
    populatePlating();

    // Register CostBuilder recalculate callback once
    if (!cbCallbackRegistered && window.CostBuilder) {
        cbCallbackRegistered = true;
        CostBuilder.onRecalculate(async (formValues, overrides) => {
            try {
                const result = await API.post('/api/quotations/calculate', {
                    ...formValues,
                    overrides,
                });
                return result;
            } catch (err) {
                toast('Recalculation error: ' + err.message, 'error');
                throw err;
            }
        });
    }
}

function initComboboxes() {
    // Product Type — populated from dynamic productTypesMap
    const ptLabels = Object.values(productTypesMap).map(pt => pt.label);
    cbProductType = new Combobox('f-productType', {
        items: ptLabels,
        placeholder: 'Select product type…',
        allowCustom: false,
    });
    cbProductType.container.addEventListener('change', onProductTypeChange);

    // Standard (initially empty, populated on product type change)
    cbStandard = new Combobox('f-standard', {
        items: [],
        placeholder: 'Select standard…',
        allowCustom: false,
    });
    cbStandard.container.addEventListener('change', onStandardChange);

    // Size (initially empty)
    cbSize = new Combobox('f-size', {
        items: [],
        placeholder: 'Select size…',
        allowCustom: false,
    });
    cbSize.container.addEventListener('change', triggerCalculate);

    // Material Grade (initially empty)
    cbMaterialGrade = new Combobox('f-materialGrade', {
        items: [],
        placeholder: 'Select grade…',
        allowCustom: false,
    });
    cbMaterialGrade.container.addEventListener('change', triggerCalculate);

    // Plating
    cbPlating = new Combobox('f-plating', {
        items: [],
        placeholder: 'Select plating…',
        allowCustom: false,
    });
    cbPlating.container.addEventListener('change', triggerCalculate);

    document.getElementById('btn-add-grade')?.addEventListener('click', (e) => {
        e.preventDefault();
        if (window.openAddMaterialModal) window.openAddMaterialModal();
    });

    document.getElementById('btn-add-finish')?.addEventListener('click', (e) => {
        e.preventDefault();
        if (window.openAddPlatingModal) window.openAddPlatingModal();
    });
}

function populatePlating() {
    const platings = allPlatings.map(p => p.plating_name);
    cbPlating.setItems(platings);
}

// ── Dropdown cascade ──────────────────────────────────────────────────────

function onProductTypeChange() {
    const type = getProductTypeValue();
    const stdGroup = document.getElementById('standard-group');

    if (!type) {
        cbStandard.setValue('');
        cbStandard.setItems([]);
        onStandardChange();
        return;
    }

    const ptInfo = productTypesMap[type];
    const standards = ptInfo ? ptInfo.standards : [];

    if (standards.length > 1) {
        cbStandard.setItems(standards);
        cbStandard.setValue('');
    } else if (standards.length === 1) {
        cbStandard.setItems(standards);
        cbStandard.setValue(standards[0]);
    } else {
        cbStandard.setItems([]);
        cbStandard.setValue('');
    }

    // Show/hide length field based on product type's needs_length flag
    const needsLen = ptInfo ? ptInfo.needs_length : false;
    document.getElementById('length-group').style.display = needsLen ? '' : 'none';
    document.getElementById('f-length').required = needsLen;
    if (!needsLen) document.getElementById('f-length').value = '';

    onStandardChange();
    triggerCalculate();
}

async function onStandardChange() {
    const type     = getProductTypeValue();
    const standard = cbStandard.getValue();
    const sizeSel  = cbSize;

    if (!type || !standard) {
        sizeSel.setItems([]);
        sizeSel.setValue('');
        triggerCalculate();
        return;
    }

    try {
        const sizes = await API.get(`/api/settings/sizes?productType=${type}&standard=${encodeURIComponent(standard)}`);
        sizeSel.setItems(sizes);
        sizeSel.setValue('');
    } catch (err) {
        toast('Error loading sizes: ' + err.message, 'error');
        sizeSel.setItems([]);
    }

    triggerCalculate();
}

function onMaterialTypeChange() {
    const type    = document.getElementById('f-materialType').value;
    const gradeSel = cbMaterialGrade;

    const grades = allMaterials
        .filter(m => m.type === type)
        .map(m => m.grade)
        .filter(Boolean);

    if (grades.length) {
        gradeSel.setItems(grades);
        gradeSel.setValue('');
    } else {
        gradeSel.setItems([]);
        gradeSel.setValue('');
    }

    triggerCalculate();
}

function onIncotermChange() {
    const incoterm = document.getElementById('f-incoterm').value;
    const needsDest = NEEDS_DEST.includes(incoterm);
    const needsFreight = NEEDS_FREIGHT.includes(incoterm);

    document.getElementById('destination-freight-row').style.display = needsDest ? '' : 'none';
    document.getElementById('freight-mode-group').style.display = needsFreight ? '' : 'none';
    triggerCalculate();
}

// ── Calculation ───────────────────────────────────────────────────────────

function getProductTypeValue() {
    const label = cbProductType.getValue();
    if (!label) return '';
    // Map label back to key using dynamic productTypesMap
    for (const [key, pt] of Object.entries(productTypesMap)) {
        if (pt.label === label) return key;
    }
    return '';
}

function getFormValues() {
    const currency = document.querySelector('input[name="currency"]:checked')?.value || 'EUR';
    const incoterm = document.getElementById('f-incoterm').value;

    return {
        productType:   getProductTypeValue(),
        standardName:  cbStandard.getValue(),
        size:          cbSize.getValue(),
        lengthMm:      Number(document.getElementById('f-length').value) || undefined,
        materialType:  document.getElementById('f-materialType').value,
        materialGrade: cbMaterialGrade.getValue(),
        platingName:   cbPlating.getValue(),
        quantity:      Number(document.getElementById('f-quantity').value) || 1000,
        packagingType: document.getElementById('f-packaging').value,
        incoterm,
        destination:   NEEDS_DEST.includes(incoterm) ? document.getElementById('f-destination').value : undefined,
        freightMode:   NEEDS_FREIGHT.includes(incoterm) ? document.getElementById('f-freightMode').value : 'sea_lcl',
        currency,
    };
}

function getMissingFields(vals) {
    const missing = [];
    if (!vals.productType) missing.push('Product Type');
    if (!vals.standardName) missing.push('Standard');
    if (!vals.size) missing.push('Size');
    if (!vals.materialType) missing.push('Material Type');
    if (!vals.materialGrade) missing.push('Material Grade');
    if (!vals.platingName) missing.push('Plating / Finish');
    if (!vals.incoterm) missing.push('Incoterm');

    const ptInfo = productTypesMap[vals.productType];
    if (ptInfo && ptInfo.needs_length && !vals.lengthMm) missing.push('Length (mm)');
    if (NEEDS_DEST.includes(vals.incoterm) && !vals.destination) missing.push('Destination City/Port');
    return missing;
}

function triggerCalculate() {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(calculate, 380);
}

function setCalcStatus(state) {
    // Intentionally silenced to prevent jarring top-left flashes.
    // The Cost Builder handles 'Updating price...' much more elegantly.
    return;
}

async function calculate() {
    const vals = getFormValues();
    const missing = getMissingFields(vals);
    if (missing.length > 0) {
        showPlaceholder(missing);
        setCalcStatus('');
        return;
    }

    if (window.CostBuilder) CostBuilder.setFormValues(vals);

    showLoading();
    setCalcStatus('calculating');
    if (window.CostBuilder) CostBuilder.setCalculating(true);

    try {
        lastResult = await API.post('/api/quotations/calculate', vals);

        if (!processCatalog.length) {
            processCatalog = await API.get('/api/quotations/processes').catch(() => []);
        }

        if (window.CostBuilder) {
            CostBuilder.init(lastResult, vals, processCatalog);
        } else {
            renderBreakdown(lastResult);
        }
        setCalcStatus('done');
    } catch (err) {
        showError(err.message);
        setCalcStatus('');
        if (window.CostBuilder) CostBuilder.setCalculating(false);
    }
}

// ── Breakdown rendering ───────────────────────────────────────────────────

function showPlaceholder(missingFields = []) {
    let missingHtml = '';
    if (missingFields.length > 0 && missingFields.length < 8) {
        missingHtml = `
            <div style="margin-top:20px; text-align:left; background:var(--accent-dim); padding:1rem; border-radius:8px; border:1px solid var(--border-accent);">
                <div style="color:var(--accent); font-weight:600; margin-bottom:8px; font-size:14px;">Waiting for required fields:</div>
                <div style="display:flex; flex-wrap:wrap; gap:8px;">
                    ${missingFields.map(f => `<span style="background:var(--bg-elevated); border:1px solid var(--border-light); padding:2px 8px; border-radius:4px; font-size:12px; color:var(--text-secondary);">${f}</span>`).join('')}
                </div>
            </div>`;
    }

    document.getElementById('calc-breakdown').innerHTML = `
        <div class="breakdown-placeholder">
            <div class="placeholder-icon">
                <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                    <rect x="4" y="2" width="16" height="20" rx="2"/>
                    <line x1="8" y1="6" x2="16" y2="6"/>
                    <line x1="8" y1="10" x2="14" y2="10"/>
                    <line x1="8" y1="14" x2="12" y2="14"/>
                </svg>
            </div>
            <h3>Ready to calculate</h3>
            <p>Select your product, material, finish, and shipping terms to generate a live bottom-up price breakdown.</p>
            ${missingHtml}
        </div>`;
}

function showLoading() {
    document.getElementById('calc-breakdown').innerHTML =
        '<div class="breakdown-loading"><div class="spinner"></div><span>Calculating…</span></div>';
}

function showError(msg) {
    document.getElementById('calc-breakdown').innerHTML = `
        <div class="breakdown-placeholder" style="border-color:rgba(248,113,113,0.3);">
            <div class="placeholder-icon" style="color:var(--error); border-color:rgba(248,113,113,0.25);">
                <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                    <circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/>
                </svg>
            </div>
            <h3 style="color:var(--error);">Calculation error</h3>
            <p class="text-muted">${esc(msg)}</p>
        </div>`;
}

function renderBreakdown(result) {
    const { breakdown: b, finalPrice, input } = result;
    const sym = { EUR: '€', USD: '$', GBP: '£' }[finalPrice.currency] || finalPrice.currency;

    const costSegments = [
        { label: 'Raw Material', value: b.step2_rawMaterial.costPerPc_inr, color: BAR_COLORS[0] },
        { label: 'Process',      value: b.step3_process.costPerPc_inr,     color: BAR_COLORS[1] },
        { label: 'Heat Treat',   value: b.step4_heatTreatment.costPerPc_inr, color: BAR_COLORS[2] },
        { label: 'Plating',      value: b.step5_plating.costPerPc_inr,     color: BAR_COLORS[3] },
        { label: 'Packaging',    value: b.step7_packaging.costPerPc_inr,   color: BAR_COLORS[4] },
        { label: 'Mfg Margin',   value: b.step9_mfgMargin.marginPerPc_inr, color: BAR_COLORS[5] },
        { label: 'India Costs',  value: b.step10_indiaCosts.totalIndiaCost_inr, color: BAR_COLORS[6] },
        { label: 'Export',       value: b.step11_exportCosts.totalExportCost_inr || 0, color: BAR_COLORS[7] },
    ].filter(s => s.value > 0);

    const totalCost = costSegments.reduce((s, c) => s + c.value, 0) || 1;

    const costBarHtml = `
        <div class="cost-bar-container">
            <div class="cost-bar-label">Cost Composition (INR per piece)</div>
            <div class="cost-bar">
                ${costSegments.map(s => {
                    const pct = Math.max((s.value / totalCost) * 100, 0.5).toFixed(1);
                    return `<div class="cost-bar-seg" style="width:${pct}%;background:${s.color};" data-label="${esc(s.label)}: ${fmt.inr(s.value)} (${pct}%)"></div>`;
                }).join('')}
            </div>
            <div class="cost-bar-legend">
                ${costSegments.map(s => `
                    <div class="legend-item">
                        <div class="legend-dot" style="background:${s.color};"></div>
                        ${esc(s.label)} <span class="text-muted">${fmt.inr(s.value)}</span>
                    </div>`).join('')}
            </div>
        </div>`;

    const steps = [
        stepRow(1, 'Weight per piece',
            `${b.step1_weight.weightKg.toFixed(6)} kg`,
            `Volume: ${b.step1_weight.volumeCm3.toFixed(4)} cm³ &nbsp;|&nbsp; Density: ${b.step1_weight.density} g/cm³`),

        stepRow(2, 'Raw material cost',
            fmt.inr(b.step2_rawMaterial.costPerPc_inr),
            `₹${b.step2_rawMaterial.ratePerKg}/kg &nbsp;×&nbsp; ${b.step1_weight.weightKg.toFixed(6)} kg &nbsp;×&nbsp; (1 + ${b.step2_rawMaterial.wastePct} scrap)`,
            false, BAR_COLORS[0]),

        stepRow(3, 'Manufacturing process',
            fmt.inr(b.step3_process.costPerPc_inr),
            b.step3_process.processes.map(p => `${p.name}: ${fmt.inr(p.costPerPiece)}`).join('<br/>'),
            false, BAR_COLORS[1]),

        stepRow(4, 'Heat treatment',
            b.step4_heatTreatment.required ? fmt.inr(b.step4_heatTreatment.costPerPc_inr) : '—',
            b.step4_heatTreatment.required ? 'Q&amp;T required for this property class' : 'Not required for this grade',
            !b.step4_heatTreatment.required, BAR_COLORS[2]),

        stepRow(5, 'Surface treatment',
            fmt.inr(b.step5_plating.costPerPc_inr),
            `${esc(b.step5_plating.platingName)}: ₹${b.step5_plating.ratePerKg}/kg`,
            b.step5_plating.costPerPc_inr === 0, BAR_COLORS[3]),

        stepRow(6, 'Secondary operations',
            '—',
            b.step6_secondary.note,
            true, null),

        stepRow(7, 'Packaging',
            fmt.inr(b.step7_packaging.costPerPc_inr),
            `Type: ${esc(b.step7_packaging.packagingType)}`,
            false, BAR_COLORS[4]),

        `<div class="breakdown-step" style="background:var(--accent-dim2); border-color:var(--border-accent);">
            <div class="step-header" style="cursor:default;">
                <div class="step-num" style="background:var(--accent-dim); border-color:var(--border-accent); color:var(--accent);">8</div>
                <div class="step-label" style="color:var(--text-primary); font-weight:600;">Manufacturer subtotal</div>
                <div class="step-cost" style="color:var(--accent);">${fmt.inr(b.step8_mfgSubtotal.costPerPc_inr)}</div>
            </div>
        </div>`,

        stepRow(9, `Manufacturer margin (${b.step9_mfgMargin.marginPct}%)`,
            fmt.inr(b.step9_mfgMargin.marginPerPc_inr),
            `Manufacturer price: ${fmt.inr(b.step9_mfgMargin.mfgPricePerPc_inr)} /pc`,
            false, BAR_COLORS[5]),

        stepRow(10, 'Astratech India costs',
            fmt.inr(b.step10_indiaCosts.totalIndiaCost_inr),
            [
                `Inspection (${b.step10_indiaCosts.thirdPartyInspectionPct}%): ${fmt.inr(b.step10_indiaCosts.thirdPartyInspection_inr)}`,
                `Domestic transport: ${fmt.inr(b.step10_indiaCosts.domesticTransport_inr)}`,
                `Sourcing overhead (${b.step10_indiaCosts.sourcingOverheadPct}%): ${fmt.inr(b.step10_indiaCosts.sourcingOverhead_inr)}`,
                `<strong style="color:var(--text-primary);">Price before export: ${fmt.inr(b.step10_indiaCosts.priceBeforeExport_inr)}</strong>`,
            ].join('<br/>'),
            false, BAR_COLORS[6]),

        stepRow(11, `Export costs (${b.step11_exportCosts.incoterm})`,
            b.step11_exportCosts.totalExportCost_inr > 0
                ? fmt.inr(b.step11_exportCosts.totalExportCost_inr) : '—',
            b.step11_exportCosts.breakdown.length
                ? b.step11_exportCosts.breakdown.map(x => `${esc(x.label)}: ${fmt.inr(x.amountPerPc)}`).join('<br/>')
                : 'EXW — no export costs included',
            b.step11_exportCosts.totalExportCost_inr === 0, BAR_COLORS[7]),

        stepRow(12, 'Currency conversion',
            `1 ${finalPrice.currency} = ₹${b.step12_currency.effectiveRate}`,
            `Market rate: ₹${b.step12_currency.rateVsInr} &nbsp;|&nbsp; Buffer: ${b.step12_currency.bufferPct}% &nbsp;|&nbsp; Total INR/pc: ${fmt.inr(b.step12_currency.fromInr)}`,
            false, null),

        stepRow(13, `Astratech margin (${b.step13_margin.marginPct}%)`,
            `${sym}${Number(b.step13_margin.marginAmount).toFixed(4)}`,
            `Applied on: ${sym}${b.step12_currency.amountConverted.toFixed(4)} (post-conversion price)`,
            false, null),
    ];

    const html = `
        ${costBarHtml}
        <div class="breakdown-steps">${steps.join('')}</div>

        <div class="price-card">
            <div class="price-card-header">
                <div class="price-card-label">Final Customer Price</div>
                <div class="price-tag">${esc(input.incoterm)}${input.destination ? ' → ' + input.destination : ''}</div>
            </div>
            <div class="price-main">
                <span class="price-symbol">${sym}</span>
                <span class="price-value">${finalPrice.perPiece.toFixed(4)}</span>
                <span class="price-unit">per piece</span>
            </div>
            <div class="price-secondary">
                <div class="price-secondary-item">
                    <div class="psi-value">${sym}${fmt.num(finalPrice.per1000, 2)}</div>
                    <div class="psi-label">Per 1,000 pcs</div>
                </div>
                <div class="price-secondary-item">
                    <div class="psi-value">${sym}${fmt.num(finalPrice.perKg, 2)}</div>
                    <div class="psi-label">Per kg</div>
                </div>
                <div class="price-secondary-item">
                    <div class="psi-value">${fmt.inr(b.step12_currency.fromInr)}</div>
                    <div class="psi-label">Total INR / pc</div>
                </div>
            </div>
            <div class="price-actions">
                <input type="text" class="save-note-input" id="save-note" placeholder="Optional note — ref. number, customer…" />
                <button class="btn btn-primary" onclick="window._saveCalc()">
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg>
                    Save
                </button>
                <button class="btn btn-secondary" onclick="window._exportCalc()">
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
                    Copy Quote
                </button>
            </div>
        </div>
    `;

    document.getElementById('calc-breakdown').innerHTML = html;

    document.querySelectorAll('.step-header[data-toggle]').forEach(hdr => {
        hdr.addEventListener('click', () => {
            const detail = hdr.nextElementSibling;
            const toggle = hdr.querySelector('.step-toggle');
            if (!detail) return;
            const isOpen = detail.classList.toggle('open');
            if (toggle) toggle.classList.toggle('open', isOpen);
        });
    });
}

function stepRow(num, label, cost, detail, isZero = false, accentColor = null) {
    const numStyle = accentColor ? `background:${accentColor}20; border-color:${accentColor}40; color:${accentColor};` : '';
    return `
        <div class="breakdown-step">
            <div class="step-header" data-toggle="1">
                <div class="step-num" style="${numStyle}">${num}</div>
                <div class="step-label">${label}</div>
                <div class="step-cost${isZero ? ' zero' : ''}">${cost}</div>
                <div class="step-toggle">▾</div>
            </div>
            <div class="step-detail">
                <div class="text-muted text-sm">${detail}</div>
            </div>
        </div>`;
}

// ── Save & Export ─────────────────────────────────────────────────────────

window._saveCalc = async function() {
    if (!lastResult) { toast('Nothing to save yet', 'error'); return; }
    const note = document.getElementById('save-note')?.value || '';
    try {
        const vals = getFormValues();
        const overrides = window.CostBuilder ? CostBuilder.getOverrides() : {};
        await API.post('/api/quotations/save', { ...vals, notes: note, overrides });
        toast('Calculation saved to history ✓', 'success');
    } catch (err) {
        toast('Save failed: ' + err.message, 'error');
    }
};

window._exportCalc = function() {
    if (!lastResult) { toast('Nothing to export yet', 'error'); return; }
    const { finalPrice, breakdown: b, input } = lastResult;
    const sym = { EUR: '€', USD: '$', GBP: '£' }[finalPrice.currency] || finalPrice.currency;
    const now = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

    const line = (k, v) => `${k.padEnd(22)}${v}`;
    const text = [
        'ASTRATECH SOLUTIONS — PRICE QUOTATION',
        '='.repeat(44),
        line('Date:', now),
        '',
        line('Product:', `${input.standardName} ${input.size}${input.lengthMm ? ' × ' + input.lengthMm + 'mm' : ''}`),
        line('Material:', `${input.materialName || input.materialType} ${input.materialGrade}`),
        line('Surface Finish:', input.platingName),
        line('Quantity:', `${Number(input.quantity).toLocaleString('en-IN')} pcs`),
        line('Packaging:', input.packagingType || 'bulk'),
        line('Incoterm:', `${input.incoterm}${input.destination ? ' — ' + input.destination : ''}`),
        line('Freight:', input.freightMode ? input.freightMode.replace('_',' ').toUpperCase() : 'N/A'),
        '',
        'QUOTED PRICE:',
        line('  Per piece:', `${sym}${finalPrice.perPiece.toFixed(4)}`),
        line('  Per 1,000 pcs:', `${sym}${fmt.num(finalPrice.per1000, 2)}`),
        line('  Per kg:', `${sym}${fmt.num(finalPrice.perKg, 2)}`),
        '',
        'EXCHANGE RATE:',
        line('  Rate:', `1 ${finalPrice.currency} = ₹${b.step12_currency.rateVsInr}`),
        line('  Buffer:', `${b.step12_currency.bufferPct}%`),
        line('  Effective:', `1 ${finalPrice.currency} = ₹${b.step12_currency.effectiveRate}`),
        '',
        '─'.repeat(44),
        'Astratech Solutions | www.astratechsolutions.net',
        `Generated: ${now}`,
    ].join('\n');

    navigator.clipboard.writeText(text)
        .then(() => toast('Quote copied to clipboard ✓', 'success'))
        .catch(() => toast('Copy failed — try manually', 'error'));
};

// ── Load inputs from history ──────────────────────────────────────────────

window.loadCalculatorInputs = function(inputs) {
    navigateTo('calculator');
    setTimeout(() => {
        // Set product type (use label not key)
        const ptLabel = (productTypesMap[inputs.productType] && productTypesMap[inputs.productType].label) || inputs.productType;
        cbProductType.setValue(ptLabel);
        onProductTypeChange();

        setTimeout(async () => {
            await onStandardChange();
            setTimeout(() => {
                cbSize.setValue(inputs.size);
                if (inputs.lengthMm) document.getElementById('f-length').value = inputs.lengthMm;
                document.getElementById('f-materialType').value = inputs.materialType;
                onMaterialTypeChange();
                setTimeout(() => {
                    cbMaterialGrade.setValue(inputs.materialGrade);
                    cbPlating.setValue(inputs.platingName);
                    document.getElementById('f-quantity').value = inputs.quantity;
                    document.getElementById('f-packaging').value = inputs.packagingType || 'bulk';
                    document.getElementById('f-incoterm').value = inputs.incoterm;
                    onIncotermChange();
                    if (inputs.destination) document.getElementById('f-destination').value = inputs.destination;
                    if (inputs.freightMode) document.getElementById('f-freightMode').value = inputs.freightMode;
                    const radio = document.querySelector(`input[name="currency"][value="${inputs.currency}"]`);
                    if (radio) radio.checked = true;
                    triggerCalculate();
                }, 200);
            }, 200);
        }, 100);
    }, 150);
};

// ── Event wiring ──────────────────────────────────────────────────────────

function esc(str) {
    return String(str ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}

document.addEventListener('DOMContentLoaded', () => {
    document.getElementById('f-materialType').addEventListener('change', onMaterialTypeChange);
    document.getElementById('f-incoterm').addEventListener('change', onIncotermChange);

    ['f-length','f-quantity','f-packaging','f-destination','f-freightMode'].forEach(id => {
        const el = document.getElementById(id);
        if (el) {
            el.addEventListener('change', triggerCalculate);
            el.addEventListener('input', triggerCalculate);
        }
    });

    document.querySelectorAll('input[name="currency"]').forEach(r =>
        r.addEventListener('change', triggerCalculate)
    );
});

window._triggerAddSize = function() {
    const typeKey = getProductTypeValue();
    const standard = cbStandard.getValue();
    if (!typeKey) {
        toast('Select a Product Type first to add a size', 'error');
        return;
    }
    if (window.openAddSizeModal) {
        window.openAddSizeModal(typeKey, standard);
    }
};

window.addEventListener('productDataChanged', async (e) => {
    // Preserve current selections
    const currTypeLabel = cbProductType.getValue();
    const currStd = cbStandard.getValue();
    const currSize = cbSize.getValue();
    const currPlating = cbPlating.getValue();
    const currMatGrade = cbMaterialGrade.getValue();
    
    try {
        const [standards, materials, platings] = await Promise.all([
            API.get('/api/settings/standards'),
            API.get('/api/materials'),
            API.get('/api/settings/plating'),
        ]);

        productTypesMap = standards;
        allMaterials = materials;
        allPlatings = platings;
        
        // Reload Platings
        populatePlating();
        if (currPlating && allPlatings.find(p => p.plating_name === currPlating)) {
            cbPlating.setValue(currPlating);
        }

        // Reload Material Grades based on currently selected Type
        const matType = document.getElementById('f-materialType').value;
        if (matType) {
            const grades = [...new Set(allMaterials.filter(m => m.type === matType).map(m => m.grade).filter(Boolean))];
            cbMaterialGrade.setItems(grades);
            if (currMatGrade && grades.includes(currMatGrade)) {
                cbMaterialGrade.setValue(currMatGrade);
            }
        }
        
        const ptLabels = Object.values(productTypesMap).map(pt => pt.label);
        cbProductType.setItems(ptLabels);
        
        if (currTypeLabel) {
            cbProductType.setValue(currTypeLabel);
            const typeKey = getProductTypeValue();
            if (typeKey) {
                const standardsList = productTypesMap[typeKey].standards || [];
                cbStandard.setItems(standardsList);
                if (currStd && standardsList.includes(currStd)) {
                    cbStandard.setValue(currStd);
                } else if (standardsList.length === 1) {
                    cbStandard.setValue(standardsList[0]);
                }
                
                if (cbStandard.getValue()) {
                     const sizes = await API.get(`/api/settings/sizes?productType=${typeKey}&standard=${encodeURIComponent(cbStandard.getValue())}`);
                     cbSize.setItems(sizes);
                     if (currSize && sizes.includes(currSize)) {
                         cbSize.setValue(currSize);
                     }
                }
            }
        }
    } catch (err) {
        console.error('Failed to reload product data', err);
    }
});

registerScreen('calculator', init);

})();
