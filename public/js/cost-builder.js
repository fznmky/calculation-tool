/**
 * cost-builder.js — Interactive Cost Builder
 *
 * Renders the right panel of the Price Calculator as a fully editable,
 * live-recalculating cost breakdown. Each step can be expanded to reveal
 * inline inputs. Changes are debounced and sent to the API as overrides.
 *
 * Exposed as window.CostBuilder for use by calculator-ui.js.
 */

(function() {
'use strict';

// ── State ─────────────────────────────────────────────────────────────────────

const state = {
    result:           null,   // last API response
    overrides:        {},     // current user overrides
    formValues:       null,   // last form values (product/size/qty/etc)
    processCatalog:   [],     // from /api/quotations/processes
    expandedSteps:    new Set(),
    recalcTimer:      null,
    onRecalculate:    null,   // callback(formValues, overrides) → Promise<result>
    isCalculating:    false,
    hasCustom:        false,
};

// ── Color palette (per step) ──────────────────────────────────────────────────

const STEP_COLORS = {
    2:  '#C8A04A',  // raw material — gold
    3:  '#60A5FA',  // process — blue
    4:  '#34D399',  // heat treatment — green
    5:  '#F472B6',  // plating — pink
    7:  '#A78BFA',  // packaging — purple
    8:  '#FBBF24',  // subtotal — yellow
    9:  '#FB923C',  // mfg margin — orange
    10: '#22D3EE',  // india costs — cyan
    11: '#F87171',  // export — red
};

// ── Public API ─────────────────────────────────────────────────────────────────

window.CostBuilder = {

    /**
     * Initialize with a fresh calculation result and form values.
     * Resets overrides; preserves user's expanded steps or opens defaults.
     */
    init(result, formValues, catalog) {
        const isFirstLoad = !state.result;
        state.result       = result;
        state.formValues   = formValues;
        state.overrides    = {};
        if (catalog) state.processCatalog = catalog;
        state.hasCustom    = false;
        // First load: open the most commonly-adjusted steps so user can edit without clicking
        if (isFirstLoad || state.expandedSteps.size === 0) {
            state.expandedSteps = new Set([2, 9, 12, 13]);
        }
        render();
    },

    /** Update display after a recalculation (overrides preserved). */
    update(result) {
        state.result = result;
        state.isCalculating = false;
        render();
    },

    /** Register the recalculation callback. */
    onRecalculate(cb) {
        state.onRecalculate = cb;
    },

    /** Return current overrides (for save). */
    getOverrides() {
        return { ...state.overrides };
    },

    setFormValues(fv) {
        state.formValues = fv;
    },

    setCalculating(flag) {
        state.isCalculating = flag;
        
    },
};

// ── Recalculation trigger ─────────────────────────────────────────────────────

function scheduleRecalc() {
    clearTimeout(state.recalcTimer);
    state.recalcTimer = setTimeout(async () => {
        if (!state.onRecalculate || !state.formValues) return;
        state.isCalculating = true;
        try {
            const result = await state.onRecalculate(state.formValues, state.overrides);
            state.result = result;
        } catch (e) { /* handled upstream */ }
        state.isCalculating = false;
        render();
    }, 380);
}

function setOverride(key, value) {
    if (value === '' || value === null || value === undefined) {
        delete state.overrides[key];
    } else {
        state.overrides[key] = value;
    }
    state.hasCustom = Object.keys(state.overrides).length > 0;
    scheduleRecalc();
}

function setNestedOverride(path, value) {
    // path like 'heatTreatment.enabled'
    const [parent, child] = path.split('.');
    if (!state.overrides[parent]) state.overrides[parent] = {};
    if (value === '' || value === null || value === undefined) {
        delete state.overrides[parent][child];
        if (!Object.keys(state.overrides[parent]).length) delete state.overrides[parent];
    } else {
        state.overrides[parent][child] = value;
    }
    state.hasCustom = Object.keys(state.overrides).length > 0;
    scheduleRecalc();
}

// ── Process step overrides ────────────────────────────────────────────────────

function getEffectiveProcessSteps() {
    if (state.overrides.processSteps) return state.overrides.processSteps;
    if (!state.result) return [];
    // Convert the server-returned process list to override format
    return state.result.breakdown.step3_process.processes.map(p => ({
        id:       p.id || p.name?.toLowerCase().replace(/\W+/g,'_') || 'custom',
        name:     p.name,
        rateType: p.rateType || 'per_1000pcs',
        tiers:    p.tiers || [{ maxQty: null, rate: p.rate }],
        wasteFactor: state.result.breakdown.step2_rawMaterial.defaultWasteFactor,
    }));
}

function commitProcessSteps(steps) {
    state.overrides.processSteps = steps;
    state.hasCustom = true;
    scheduleRecalc();
}

// ── Row & chip helpers ────────────────────────────────────────────────────────

function cbRow(num, title, tag, chips, cost, opts = {}) {
    const color = STEP_COLORS[num];
    const numStyle = color
        ? `background:${color}18;border-color:${color}44;color:${color};`
        : `background:#ffffff08;border-color:#ffffff15;color:#888;`;
    const modDot = opts.modified
        ? `<span class="cb-modified-dot" title="Modified from standard" style="font-size:9px;margin-left:4px;">●</span>` : '';
    return `
    <div class="cb-row${opts.readOnly?' readonly':''}${opts.modified?' modified':''}${opts.accent?' accent':''}" data-step="${num}">
        <div class="cb-row-num" style="${numStyle}">${num}</div>
        <div class="cb-row-info">
            <div class="cb-row-title">${title}</div>
            ${tag ? `<div class="cb-row-tag">${tag}</div>` : ''}
        </div>
        <div class="cb-row-chips">${chips || ''}</div>
        <div class="cb-row-cost${opts.zero?' zero':''}">${cost}${modDot}</div>
    </div>`;
}

function cbChip(prefix, inputId, value, step, min, onInput, suffix, resetFn) {
    const resetBtn = resetFn
        ? `<button class="chip-reset" onclick="${resetFn}" title="Reset to default">↺</button>` : '';
    return `<div class="cb-chip">
        ${prefix ? `<span class="chip-pre">${prefix}</span>` : ''}
        <input class="chip-input" ${inputId ? `id="${inputId}"` : ''} type="number"
            value="${value}" step="${step}" min="${min}"
            oninput="${onInput}">
        ${suffix ? `<span class="chip-suf">${suffix}</span>` : ''}
        ${resetBtn}
    </div>`;
}

function cbToggleChip(checked, onchange, label, resetFn) {
    const resetBtn = resetFn
        ? `<button class="chip-reset" onclick="${resetFn}" title="Reset">↺</button>` : '';
    return `<div class="cb-chip cb-chip-toggle">
        <label class="cb-toggle">
            <input type="checkbox" ${checked ? 'checked' : ''} onchange="${onchange}">
            <span class="cb-toggle-track"></span>
        </label>
        <span class="chip-suf" style="margin-left:4px;">${label}</span>
        ${resetBtn}
    </div>`;
}

// ── Render ─────────────────────────────────────────────────────────────────────

function render() {
    const el = document.getElementById('calc-breakdown');
    if (!el || !state.result) return;

    const { breakdown: b, finalPrice, input } = state.result;
    const sym = { EUR: '€', USD: '$', GBP: '£' }[finalPrice.currency] || finalPrice.currency;

    el.innerHTML = `
        <div class="cb-header-block" style="padding-top:12px;">
            ${renderTopPriceBadge(finalPrice, sym)}
            ${renderCostBar(b, finalPrice)}
        </div>
        <div class="cb-rows">
            <div class="cb-phase-header">Manufacturing</div>
            ${renderStep1(b)}
            ${renderStep2(b)}
            ${renderStep3(b)}
            ${renderStep4(b)}
            ${renderStep5(b)}
            ${renderStep7(b)}
            ${renderStep8(b)}
            <div class="cb-phase-header">India Sourcing</div>
            ${renderStep9(b)}
            ${renderStep10(b)}
            <div class="cb-phase-header">Export &amp; FX</div>
            ${renderStep11(b)}
            ${renderStep12(b, finalPrice)}
            <div class="cb-phase-header">Final Price</div>
            ${renderStep13(b, finalPrice)}
        </div>
        ${renderFinalPrice(finalPrice, b, input, sym)}
    `;

    attachListeners();
}

// ── Cost composition bar ──────────────────────────────────────────────────────

function renderTopPriceBadge(fp, sym) {
    if (!fp || !fp.perPiece_inr) return '';
    const mainPrice = fp.perPiece_inr;
    
    // Safety check just in case we are in local dev and the backend hasn't been reloaded yet
    const displayInr = typeof mainPrice === 'number' ? mainPrice.toFixed(4) : Number(mainPrice || 0).toFixed(4);
    
    return `
        <div style="display:flex; justify-content:space-between; align-items:flex-end; margin-bottom: 24px; padding-bottom: 16px; border-bottom: 1px solid var(--border-subtle);">
            <div>
                <div style="font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.1em; color: var(--text-muted); margin-bottom: 6px;">Live Customer Price</div>
                <div style="display:flex; align-items:baseline; gap: 8px;">
                    <div style="font-size: 32px; font-weight: 300; color: var(--text); letter-spacing: -0.02em;">₹${displayInr}</div>
                    <div style="font-size: 16px; color: var(--text-muted); font-weight: 400;">${sym}${fp.perPiece.toFixed(4)}</div>
                </div>
            </div>
            <div style="text-align: right;">
                <div style="font-size: 10px; color: var(--success); font-weight: 600; text-transform: uppercase; background: var(--success-dim); padding: 3px 8px; border-radius: 4px; display: inline-block;">Real-Time</div>
            </div>
        </div>
    `;
}

function renderCostBar(b, fp) {
    const segs = [
        { label:'Raw Material',  v: b.step2_rawMaterial.costPerPc_inr,      c:'#C8A04A' },
        { label:'Process',       v: b.step3_process.costPerPc_inr,           c:'#60A5FA' },
        { label:'Heat Treat',    v: b.step4_heatTreatment.costPerPc_inr,     c:'#34D399' },
        { label:'Plating',       v: b.step5_plating.costPerPc_inr,           c:'#F472B6' },
        { label:'Packaging',     v: b.step7_packaging.costPerPc_inr,         c:'#A78BFA' },
        { label:'Mfg Margin',    v: b.step9_mfgMargin.marginPerPc_inr,       c:'#FB923C' },
        { label:'India Costs',   v: b.step10_indiaCosts.totalIndiaCost_inr,  c:'#22D3EE' },
        { label:'Export',        v: b.step11_exportCosts.totalExportCost_inr || 0, c:'#F87171' },
    ].filter(s => s.v > 0);

    const total = segs.reduce((s, c) => s + c.v, 0) || 1;

    return `
    <div class="cost-bar-container">
        <div class="cost-bar-label">Cost Composition (INR per piece)</div>
        <div class="cost-bar">
            ${segs.map(s => {
                const pct = Math.max((s.v / total) * 100, 0.5).toFixed(1);
                return `<div class="cost-bar-seg" style="width:${pct}%;background:${s.c};"
                    data-label="${esc(s.label)}: ${fmt.inr(s.v)} (${pct}%)"></div>`;
            }).join('')}
        </div>
        <div class="cost-bar-legend">
            ${segs.map(s => `
                <div class="legend-item">
                    <div class="legend-dot" style="background:${s.c};"></div>
                    ${esc(s.label)} <span class="text-muted">${fmt.inr(s.v)}</span>
                </div>`).join('')}
        </div>
    </div>`;
}

// ── Step renderers ─────────────────────────────────────────────────────────────

window.CostBuilder._toggle = function(num) {
    if (state.expandedSteps.has(num)) state.expandedSteps.delete(num);
    else state.expandedSteps.add(num);
    const isOpen = state.expandedSteps.has(num);
    const btn = document.getElementById('proc-expand-btn');
    if (btn) {
        btn.classList.toggle('open', isOpen);
        btn.textContent = isOpen ? '▲ Collapse' : '▼ Edit steps';
    }
    const panel = document.getElementById(`cbp-${num}`);
    if (panel) panel.classList.toggle('open', isOpen);
};

// Step 1 — Weight (read-only)
function renderStep1(b) {
    const w = b.step1_weight;
    const lengthTxt = state.formValues?.lengthMm ? `×${state.formValues.lengthMm}mm` : '';
    return cbRow(1, 'Weight per piece',
        `${w.dims.thread_diameter_mm}${lengthTxt} · ρ=${w.density}g/cm³`,
        '',
        `${(w.weightKg * 1000).toFixed(2)} g`,
        { readOnly: true }
    );
}

// Step 2 — Raw Material
function renderStep2(b) {
    const rm = b.step2_rawMaterial;
    const isRateModified  = state.overrides.materialRatePerKg != null;
    const isWasteModified = state.overrides.wastePct != null;
    const chips =
        cbChip('₹', 'ov-matRate', rm.ratePerKg, '0.5', '0',
            "CostBuilder._setOv('materialRatePerKg',this.value)", '/kg',
            isRateModified ? "CostBuilder._resetOv('materialRatePerKg')" : null) +
        cbChip('', 'ov-waste', (rm.wasteFactor*100).toFixed(0), '1', '0',
            "CostBuilder._setOv('wastePct',this.value)", '% scrap',
            isWasteModified ? "CostBuilder._resetOv('wastePct')" : null);
    return cbRow(2, 'Raw Material',
        `${rm.materialName} ${rm.materialGrade} · std ₹${rm.defaultRatePerKg}/kg`,
        chips, fmt.inr(rm.costPerPc_inr),
        { modified: isRateModified || isWasteModified }
    );
}

// Step 3 — Manufacturing Processes (expandable)
function renderStep3(b) {
    const pr = b.step3_process;
    const steps = getEffectiveProcessSteps();
    const isCustom = !!state.overrides.processSteps;
    const isOpen = state.expandedSteps.has(3);
    const qty = state.formValues?.quantity || 1000;
    const processTag = pr.processes.map(p => p.name).join(' + ') || '—';

    const catalogOptions = state.processCatalog.map(c =>
        `<option value="${esc(c.id)}">${esc(c.name)}</option>`
    ).join('');

    const stepsHtml = steps.map((step, idx) => {
        const { rate: activeRate, tierIndex } = resolveTieredRateClient(step.tiers || [{ maxQty: null, rate: step.rate || 0 }], qty);
        const costPerPc = step.rateType === 'per_kg'
            ? activeRate * b.step1_weight.weightKg
            : step.rateType === 'per_piece' ? activeRate : activeRate / 1000;

        const tiersHtml = (step.tiers || [{ maxQty: null, rate: activeRate }]).map((tier, ti) => {
            const isActive = ti === tierIndex;
            const prevMax = ti > 0 ? ((step.tiers[ti-1].maxQty || 0) + 1) : 1;
            const rangeLabel = tier.maxQty == null
                ? `Qty ${fmt.qty(prevMax)}+`
                : `Qty ${fmt.qty(prevMax)} – ${fmt.qty(tier.maxQty)}`;
            const unit = step.rateType === 'per_kg' ? '/kg' : step.rateType === 'per_piece' ? '/pc' : '/1000';
            return `
            <div class="cb-tier${isActive?' active':''}">
                <span class="cb-tier-range">${rangeLabel}:</span>
                <span class="cb-unit-pre">₹</span>
                <input class="cb-input cb-tier-rate" type="number" step="0.5" min="0"
                    value="${tier.rate}" data-step-idx="${idx}" data-tier-idx="${ti}"
                    onchange="CostBuilder._setTierRate(${idx},${ti},this.value)">
                <span class="cb-unit-suf">${unit}</span>
                ${isActive ? '<span class="cb-tier-active-badge">← active</span>' : ''}
                ${step.tiers.length > 1 && ti < step.tiers.length - 1 ? `
                    <input class="cb-input cb-tier-maxqty" type="number" step="100" min="1"
                        placeholder="up to qty" value="${tier.maxQty || ''}"
                        data-step-idx="${idx}" data-tier-idx="${ti}"
                        onchange="CostBuilder._setTierMax(${idx},${ti},this.value)">
                    <button class="cb-icon-btn" onclick="CostBuilder._removeTier(${idx},${ti})">×</button>
                ` : ''}
            </div>`;
        }).join('');

        return `
        <div class="cb-process-item" data-pidx="${idx}">
            <div class="cb-process-hdr">
                <div class="cb-process-name-wrap">
                    <select class="cb-select cb-process-name" data-pidx="${idx}"
                        onchange="CostBuilder._setProcessName(${idx},this.value,this.options[this.selectedIndex].text)">
                        ${state.processCatalog.map(c =>
                            `<option value="${esc(c.id)}" ${c.id===step.id?'selected':''}>${esc(c.name)}</option>`
                        ).join('')}
                        <option value="custom" ${step.id==='custom'?'selected':''}>Custom…</option>
                    </select>
                    ${step.id === 'custom' ? `
                        <input class="cb-input cb-process-custom-name" type="text"
                            placeholder="Process name" value="${esc(step.name)}" data-pidx="${idx}"
                            oninput="CostBuilder._setProcessCustomName(${idx},this.value)">
                    ` : ''}
                </div>
                <select class="cb-select cb-rate-type" data-pidx="${idx}"
                    onchange="CostBuilder._setProcessRateType(${idx},this.value)">
                    <option value="per_1000pcs" ${step.rateType==='per_1000pcs'?'selected':''}>₹/1000pcs</option>
                    <option value="per_kg" ${step.rateType==='per_kg'?'selected':''}>₹/kg</option>
                    <option value="per_piece" ${step.rateType==='per_piece'?'selected':''}>₹/pc</option>
                </select>
                <div class="cb-process-cost">${fmt.inr(costPerPc)}/pc</div>
                <button class="cb-icon-btn cb-remove-step" onclick="CostBuilder._removeProcessStep(${idx})" title="Remove">×</button>
            </div>
            <div class="cb-tiers">
                ${tiersHtml}
                <button class="cb-add-tier-btn" onclick="CostBuilder._addTier(${idx})">+ Add quantity tier</button>
            </div>
        </div>`;
    }).join('');

    const processDetail = `
        <div class="cb-process-list" id="cb-process-list">
            ${stepsHtml || '<div class="cb-empty-steps">No process steps. Add one below.</div>'}
        </div>
        <div class="cb-add-process-row">
            <select class="cb-select" id="new-process-sel">
                <option value="">+ Add process step…</option>
                ${catalogOptions}
            </select>
            <button class="btn btn-sm btn-secondary" onclick="CostBuilder._addProcessStep()">Add</button>
            ${isCustom ? `<button class="btn btn-sm" style="color:var(--text-muted);border-color:var(--border);"
                onclick="CostBuilder._resetProcessSteps()">↺ Reset standard</button>` : ''}
        </div>`;

    const chips = `
        <button class="cb-expand-btn${isOpen?' open':''}" id="proc-expand-btn" onclick="CostBuilder._toggle(3)">
            ${isOpen ? '▲ Collapse' : '▼ Edit steps'}
        </button>
        ${isCustom ? '<span style="font-size:10px;color:var(--accent);margin-left:4px;">● custom</span>' : ''}
    `;

    return `
    <div class="cb-row${isCustom?' modified':''}" data-step="3">
        <div class="cb-row-num" style="background:#60A5FA18;border-color:#60A5FA44;color:#60A5FA;">3</div>
        <div class="cb-row-info">
            <div class="cb-row-title">Manufacturing Process</div>
            <div class="cb-row-tag">${esc(processTag)}</div>
        </div>
        <div class="cb-row-chips">${chips}</div>
        <div class="cb-row-cost${pr.costPerPc_inr===0?' zero':''}">${fmt.inr(pr.costPerPc_inr)}</div>
    </div>
    <div class="cb-process-detail${isOpen?' open':''}" id="cbp-3">
        ${processDetail}
    </div>`;
}

// Step 4 — Heat Treatment
function renderStep4(b) {
    const ht = b.step4_heatTreatment;
    const isEnabledMod = state.overrides?.heatTreatment?.enabled != null;
    const isRateMod    = state.overrides?.heatTreatment?.ratePerKg != null;
    const chips =
        cbToggleChip(ht.required,
            "CostBuilder._setNested('heatTreatment.enabled',this.checked)",
            ht.required ? 'On' : 'Off',
            isEnabledMod ? "CostBuilder._resetNested('heatTreatment.enabled')" : null) +
        (ht.required
            ? cbChip('₹', 'ov-ht-rate', ht.ratePerKg, '0.5', '0',
                "CostBuilder._setNested('heatTreatment.ratePerKg',this.value)", '/kg',
                isRateMod ? "CostBuilder._resetNested('heatTreatment.ratePerKg')" : null)
            : '');
    return cbRow(4, 'Heat Treatment',
        ht.required ? `Q&T · std ₹${ht.defaultRatePerKg}/kg` : `Not required for ${state.formValues?.materialGrade||'this grade'}`,
        chips,
        ht.required ? fmt.inr(ht.costPerPc_inr) : '—',
        { modified: isEnabledMod || isRateMod, zero: !ht.required }
    );
}

// Step 5 — Surface Treatment
function renderStep5(b) {
    const pl = b.step5_plating;
    const isModified = state.overrides.platingRatePerKg != null;
    const chips = pl.ratePerKg > 0
        ? cbChip('₹', 'ov-plating-rate', pl.ratePerKg, '0.5', '0',
            "CostBuilder._setOv('platingRatePerKg',this.value)", '/kg',
            isModified ? "CostBuilder._resetOv('platingRatePerKg')" : null)
        : '';
    return cbRow(5, 'Surface Treatment',
        pl.platingName + (pl.ratePerKg > 0 ? ` · std ₹${pl.ratePerKg}/kg` : ' · no cost'),
        chips,
        pl.costPerPc_inr > 0 ? fmt.inr(pl.costPerPc_inr) : '—',
        { modified: isModified, zero: pl.costPerPc_inr === 0 }
    );
}

// Step 7 — Packaging
function renderStep7(b) {
    const pk = b.step7_packaging;
    const isModified = state.overrides.packagingRatePerKg != null || state.overrides.packagingRatePer1000 != null;
    const chips = cbChip('₹', 'ov-pkg-rate',
        pk.ratePerKg || (pk.costPerPc_inr * 1000).toFixed(2), '0.5', '0',
        "CostBuilder._setOv('packagingRatePerKg',this.value)", '/kg',
        isModified ? "CostBuilder._resetOv('packagingRatePerKg');CostBuilder._resetOv('packagingRatePer1000')" : null);
    return cbRow(7, 'Packaging', pk.packagingType, chips, fmt.inr(pk.costPerPc_inr),
        { modified: isModified });
}

// Step 8 — Subtotal (accent separator)
function renderStep8(b) {
    return `
    <div class="cb-row accent" data-step="8" style="cursor:default;">
        <div class="cb-row-num" style="background:#FBBF2418;border-color:#FBBF2444;color:#FBBF24;">8</div>
        <div class="cb-row-info">
            <div class="cb-row-title" style="font-weight:600;color:var(--text-primary);">Manufacturer Subtotal</div>
            <div class="cb-row-tag">Steps 2–7 · compare against supplier quote</div>
        </div>
        <div class="cb-row-chips"></div>
        <div class="cb-row-cost" style="color:#FBBF24;font-size:14px;">${fmt.inr(b.step8_mfgSubtotal.costPerPc_inr)}</div>
    </div>`;
}

// Step 9 — Manufacturer margin
function renderStep9(b) {
    const mg = b.step9_mfgMargin;
    const isModified = state.overrides.mfgMarginPct != null;
    const chips = cbChip('', 'ov-mfg-margin', mg.marginPct, '0.5', '0',
        "CostBuilder._setOv('mfgMarginPct',this.value)", '%',
        isModified ? "CostBuilder._resetOv('mfgMarginPct')" : null);
    return cbRow(9, 'Manufacturer Margin',
        `std ${mg.defaultMarginPct}% · mfg price ${fmt.inr(mg.mfgPricePerPc_inr)}/pc`,
        chips, fmt.inr(mg.marginPerPc_inr), { modified: isModified });
}

// Step 10 — India Costs
function renderStep10(b) {
    const ic = b.step10_indiaCosts;
    const iInsp = state.overrides.inspectionPct != null;
    const iTrans = state.overrides.transportPerKg != null;
    const iSrc   = state.overrides.sourcingPct != null;
    const chips =
        cbChip('', null, ic.thirdPartyInspectionPct, '0.5', '0',
            "CostBuilder._setOv('inspectionPct',this.value)", '% insp',
            iInsp ? "CostBuilder._resetOv('inspectionPct')" : null) +
        cbChip('₹', null, ic.domesticTransportPerKg, '0.5', '0',
            "CostBuilder._setOv('transportPerKg',this.value)", '/kg transport',
            iTrans ? "CostBuilder._resetOv('transportPerKg')" : null) +
        cbChip('', null, ic.sourcingOverheadPct, '0.5', '0',
            "CostBuilder._setOv('sourcingPct',this.value)", '% sourcing',
            iSrc ? "CostBuilder._resetOv('sourcingPct')" : null);
    return cbRow(10, 'India Costs',
        `inspection + transport + sourcing · total ${fmt.inr(ic.totalIndiaCost_inr)}/pc`,
        chips, fmt.inr(ic.totalIndiaCost_inr),
        { modified: iInsp || iTrans || iSrc });
}

// Step 11 — Export costs (read-only)
function renderStep11(b) {
    const ec = b.step11_exportCosts;
    const hasExport = ec.totalExportCost_inr > 0;
    const detail = ec.breakdown?.length
        ? ec.breakdown.map(x => `${esc(x.label)} ${fmt.inr(x.amountPerPc)}/pc`).join(' · ')
        : 'EXW — no freight, duties or insurance';
    return cbRow(11, `Export (${ec.incoterm}${ec.destination ? ' → '+ec.destination : ''})`,
        detail, '', hasExport ? fmt.inr(ec.totalExportCost_inr) : '—',
        { readOnly: true, zero: !hasExport });
}

// Step 12 — Currency + FX
function renderStep12(b, fp) {
    const fx = b.step12_currency;
    const isRateMod   = state.overrides.fxRateVsInr != null;
    const isBufferMod = state.overrides.fxBufferPct != null;
    const chips =
        cbChip('₹', 'ov-fx-rate', fx.rateVsInr, '0.05', '1',
            "CostBuilder._setOv('fxRateVsInr',this.value)", `/${fp.currency}`,
            isRateMod ? "CostBuilder._resetOv('fxRateVsInr')" : null) +
        cbChip('', 'ov-fx-buf', fx.bufferPct, '0.5', '0',
            "CostBuilder._setOv('fxBufferPct',this.value)", '% buffer',
            isBufferMod ? "CostBuilder._resetOv('fxBufferPct')" : null);
    return cbRow(12, `FX Rate (${fp.currency})`,
        `effective ₹${fx.effectiveRate}/${fp.currency} · std ₹${fx.defaultRateVsInr ?? fx.rateVsInr}`,
        chips, `₹${fx.effectiveRate}/${fp.currency}`,
        { modified: isRateMod || isBufferMod });
}

// Step 13 — Astratech margin
function renderStep13(b, fp) {
    const mg = b.step13_margin;
    const sym = { EUR:'€', USD:'$', GBP:'£' }[fp.currency] || fp.currency;
    const isModified = state.overrides.yourMarginPct != null;
    const chips = cbChip('', 'ov-your-margin', mg.marginPct, '0.5', '0',
        "CostBuilder._setOv('yourMarginPct',this.value)", '%',
        isModified ? "CostBuilder._resetOv('yourMarginPct')" : null);
    return cbRow(13, 'Astratech Margin',
        `on ${sym}${b.step12_currency.amountConverted.toFixed(4)}/pc`,
        chips, `${sym}${Number(mg.marginAmount).toFixed(4)}/pc`,
        { modified: isModified });
}

// ── Final price card ──────────────────────────────────────────────────────────

function renderFinalPrice(fp, b, input, sym) {
    const totalQty = input.quantity || state.formValues?.quantity || 1000;
    return `
    <div class="price-card">
        <div class="price-card-header">
            <div class="price-card-label">Final Customer Price</div>
            <div class="price-tag">${esc(input.incoterm)}${input.destination ? ' → '+input.destination : ''}</div>
        </div>
        <div class="price-main" style="display:flex; align-items:baseline; gap:12px;">
            <div style="display:flex; align-items:baseline;">
                <span class="price-symbol">₹</span>
                <span class="price-value">${(fp.perPiece_inr || (fp.perPiece * b.step12_currency.effectiveRate)).toFixed(2)}</span>
            </div>
            <div style="display:flex; align-items:baseline; opacity:0.7; font-size:1.1rem; font-weight:500;">
                <span style="margin-right:2px;">(</span>
                <span class="price-symbol" style="font-size:1.1rem; margin-right:2px;">${sym}</span>
                <span style="margin-right:4px;">${fp.perPiece.toFixed(4)}</span>
                <span>)</span>
            </div>
            <span class="price-unit">per piece</span>
        </div>
        <div class="price-secondary">
            <div class="price-secondary-item">
                <div class="psi-value">${sym}${fmt.num(fp.per1000,2)}</div>
                <div class="psi-label">Per 1,000 pcs</div>
            </div>
            <div class="price-secondary-item">
                <div class="psi-value">${sym}${fmt.num(fp.perPiece * totalQty, 2)}</div>
                <div class="psi-label">Total (${Number(totalQty).toLocaleString('en-IN')} pcs)</div>
            </div>
            <div class="price-secondary-item">
                <div class="psi-value">${sym}${fmt.num(fp.perKg,2)}</div>
                <div class="psi-label">Per kg</div>
            </div>
            <div class="price-secondary-item">
                <div class="psi-value">${fmt.inr(b.step9_mfgMargin.mfgPricePerPc_inr)}</div>
                <div class="psi-label">Mfg quote (INR)</div>
            </div>
        </div>
        <div class="price-actions">
            <input type="text" class="save-note-input" id="save-note"
                placeholder="Optional note — ref. number, customer, revision…" />
            <button class="btn btn-primary" onclick="window._saveCalc()">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
                    <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/>
                    <polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/>
                </svg> Save
            </button>
            <button class="btn btn-secondary" onclick="window._exportCalc()">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <rect x="9" y="9" width="13" height="13" rx="2"/>
                    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>
                </svg> Copy Quote
            </button>
        </div>
    </div>`;
}

// ── Process step mutations ────────────────────────────────────────────────────

window.CostBuilder._addProcessStep = function() {
    const sel = document.getElementById('new-process-sel');
    const id  = sel?.value;
    if (!id) return;

    const catalog = state.processCatalog.find(c => c.id === id);
    const steps = getEffectiveProcessSteps();
    steps.push({
        id,
        name:        catalog?.name || id,
        rateType:    catalog?.rateType || 'per_1000pcs',
        tiers:       [{ maxQty: null, rate: catalog?.defaultRate || 0 }],
        wasteFactor: catalog?.wasteFactor || 0,
    });
    if (sel) sel.value = '';
    commitProcessSteps(steps);
};

window.CostBuilder._removeProcessStep = function(idx) {
    const steps = getEffectiveProcessSteps();
    steps.splice(idx, 1);
    commitProcessSteps(steps.length ? steps : []);
};

window.CostBuilder._setProcessName = function(idx, id, name) {
    const steps   = getEffectiveProcessSteps();
    const catalog = state.processCatalog.find(c => c.id === id);
    steps[idx] = {
        ...steps[idx],
        id,
        name:     id === 'custom' ? steps[idx].name : (catalog?.name || name),
        rateType: catalog?.rateType || steps[idx].rateType,
    };
    commitProcessSteps(steps);
};

window.CostBuilder._setProcessCustomName = function(idx, name) {
    const steps = getEffectiveProcessSteps();
    steps[idx] = { ...steps[idx], name };
    commitProcessSteps(steps);
};

window.CostBuilder._setProcessRateType = function(idx, rateType) {
    const steps = getEffectiveProcessSteps();
    steps[idx] = { ...steps[idx], rateType };
    commitProcessSteps(steps);
};

window.CostBuilder._addTier = function(stepIdx) {
    const steps = getEffectiveProcessSteps();
    const tiers = [...(steps[stepIdx].tiers || [{ maxQty: null, rate: 0 }])];
    const lastRate = tiers[tiers.length - 1]?.rate || 0;
    // Insert a new tier before the last (open-ended) tier
    const insertAt = tiers.length - 1;
    tiers.splice(insertAt, 0, { maxQty: (state.formValues?.quantity || 1000), rate: lastRate });
    steps[stepIdx] = { ...steps[stepIdx], tiers };
    commitProcessSteps(steps);
};

window.CostBuilder._removeTier = function(stepIdx, tierIdx) {
    const steps = getEffectiveProcessSteps();
    const tiers = [...steps[stepIdx].tiers];
    tiers.splice(tierIdx, 1);
    steps[stepIdx] = { ...steps[stepIdx], tiers };
    commitProcessSteps(steps);
};

window.CostBuilder._setTierRate = function(stepIdx, tierIdx, val) {
    const steps = getEffectiveProcessSteps();
    const tiers = [...steps[stepIdx].tiers];
    tiers[tierIdx] = { ...tiers[tierIdx], rate: Number(val) };
    steps[stepIdx] = { ...steps[stepIdx], tiers };
    commitProcessSteps(steps);
};

window.CostBuilder._setTierMax = function(stepIdx, tierIdx, val) {
    const steps = getEffectiveProcessSteps();
    const tiers = [...steps[stepIdx].tiers];
    tiers[tierIdx] = { ...tiers[tierIdx], maxQty: val ? Number(val) : null };
    steps[stepIdx] = { ...steps[stepIdx], tiers };
    commitProcessSteps(steps);
};

window.CostBuilder._resetProcessSteps = function() {
    delete state.overrides.processSteps;
    state.hasCustom = Object.keys(state.overrides).length > 0;
    scheduleRecalc();
};

// ── Override helpers (exposed for inline event handlers) ──────────────────────

window.CostBuilder._setOv = function(key, value) {
    setOverride(key, value === '' ? null : Number(value));
};

window.CostBuilder._resetOv = function(key) {
    delete state.overrides[key];
    if (key.includes(' ')) key.split(' ').forEach(k => delete state.overrides[k]);
    state.hasCustom = Object.keys(state.overrides).length > 0;
    scheduleRecalc();
};

window.CostBuilder._setNested = function(path, value) {
    setNestedOverride(path, value);
};

window.CostBuilder._resetNested = function(path) {
    setNestedOverride(path, null);
};

// ── Client-side tier resolver (mirror of backend) ─────────────────────────────

function resolveTieredRateClient(tiers, quantity) {
    if (!tiers || !tiers.length) return { rate: 0, tierIndex: 0 };
    for (let i = 0; i < tiers.length; i++) {
        const t = tiers[i];
        if (t.maxQty == null || quantity <= Number(t.maxQty)) return { rate: Number(t.rate), tierIndex: i };
    }
    return { rate: Number(tiers[tiers.length-1].rate), tierIndex: tiers.length-1 };
}

// ── Attach listeners after render ─────────────────────────────────────────────

function attachListeners() {
    
    // Tooltip on cost bar segments
    document.querySelectorAll('.cost-bar-seg').forEach(seg => {
        seg.addEventListener('mouseenter', e => {
            seg.title = seg.dataset.label || '';
        });
    });
}

// ── Utilities ─────────────────────────────────────────────────────────────────

function esc(str) {
    return String(str ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}

// Use fmt from app.js (globally available)
const fmt = {
    inr: v => `₹${Number(v||0).toFixed(2)}`,
    num: (v, d=2) => Number(v||0).toFixed(d),
    qty: v => Number(v||0).toLocaleString('en-IN'),
};

})();
