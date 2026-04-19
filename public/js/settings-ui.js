/**
 * settings-ui.js — Settings screen (tabbed editor)
 *
 * Tabs:
 *   Overheads   — percentages & fixed costs
 *   Freight     — sea/air rates by region (add/delete)
 *   Currency    — exchange rates + buffer (add custom)
 *   Plating     — surface treatment rates (add/delete)
 *   Processes   — manufacturing process rates (add/delete)
 *   Backup      — trigger & list backups
 */

(function() {

// ── Common currencies for the add-currency dropdown ──────────────────────────

const COMMON_CURRENCIES = [
    { code: 'AED', name: 'UAE Dirham' },
    { code: 'AUD', name: 'Australian Dollar' },
    { code: 'CAD', name: 'Canadian Dollar' },
    { code: 'CHF', name: 'Swiss Franc' },
    { code: 'CNY', name: 'Chinese Yuan' },
    { code: 'DKK', name: 'Danish Krone' },
    { code: 'HKD', name: 'Hong Kong Dollar' },
    { code: 'JPY', name: 'Japanese Yen' },
    { code: 'KWD', name: 'Kuwaiti Dinar' },
    { code: 'MYR', name: 'Malaysian Ringgit' },
    { code: 'NOK', name: 'Norwegian Krone' },
    { code: 'NZD', name: 'New Zealand Dollar' },
    { code: 'OMR', name: 'Omani Rial' },
    { code: 'PHP', name: 'Philippine Peso' },
    { code: 'QAR', name: 'Qatari Riyal' },
    { code: 'SAR', name: 'Saudi Riyal' },
    { code: 'SEK', name: 'Swedish Krona' },
    { code: 'SGD', name: 'Singapore Dollar' },
    { code: 'THB', name: 'Thai Baht' },
    { code: 'TRY', name: 'Turkish Lira' },
    { code: 'ZAR', name: 'South African Rand' },
];

// ── Init ──────────────────────────────────────────────────────────────────────

function init() {
    const settingsScreen = document.getElementById('screen-settings');
    const activeBtn = settingsScreen?.querySelector('.tab-btn.active');
    const activeTab = activeBtn?.dataset.tab || 'overheads';

    if (!activeBtn) {
        const firstBtn = settingsScreen?.querySelector('.tab-btn[data-tab="overheads"]');
        const firstPane = document.getElementById('tab-overheads');
        settingsScreen?.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
        settingsScreen?.querySelectorAll('.tab-pane').forEach(p => p.classList.remove('active'));
        if (firstBtn) firstBtn.classList.add('active');
        if (firstPane) firstPane.classList.add('active');
    }

    loadTab(activeTab);
}

// ── Tab switching ─────────────────────────────────────────────────────────────

document.addEventListener('DOMContentLoaded', () => {
    const settingsScreen = document.getElementById('screen-settings');
    if (!settingsScreen) return;

    settingsScreen.querySelectorAll('.tab-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            settingsScreen.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
            settingsScreen.querySelectorAll('.tab-pane').forEach(p => p.classList.remove('active'));
            btn.classList.add('active');
            const pane = document.getElementById(`tab-${btn.dataset.tab}`);
            if (pane) pane.classList.add('active');
            loadTab(btn.dataset.tab);
        });
    });
});

function loadTab(tab) {
    if (tab === 'overheads') loadOverheads();
    if (tab === 'freight')   loadFreight();
    if (tab === 'currency')  loadCurrency();
    if (tab === 'plating')   loadPlating();
    if (tab === 'processes') loadProcesses();
    if (tab === 'backup')    loadBackup();
}

// ── Overheads ─────────────────────────────────────────────────────────────────

const OVERHEAD_META = {
    manufacturer_margin:       { label: 'Manufacturer Margin',  unit: '%',       desc: 'Applied to mfg subtotal — compare with supplier quote' },
    third_party_inspection:    { label: '3rd-Party Inspection', unit: '%',       desc: 'SGS / BV quality inspection fee on mfg price' },
    domestic_transport_per_kg: { label: 'Domestic Transport',   unit: '₹/kg',   desc: 'Factory → ICD / port, per kg' },
    sourcing_overhead:         { label: 'Sourcing Overhead',    unit: '%',       desc: 'Astratech management & sourcing fee' },
    currency_buffer:           { label: 'FX Safety Buffer',     unit: '%',       desc: 'Reduces effective rate to guard against FX moves' },
    your_margin:               { label: 'Astratech Margin',     unit: '%',       desc: 'Applied after currency conversion' },
    packaging_bulk_per_kg:     { label: 'Bulk Packaging',       unit: '₹/kg',   desc: 'Polybag — charged per kg of product' },
    packaging_box_per_1000pcs: { label: 'Box Packaging',        unit: '₹/1000', desc: 'Cardboard box rate per 1,000 pieces' },
    customs_clearance_fixed:   { label: 'Customs Clearance',    unit: '₹',      desc: 'Fixed INR cost per shipment' },
    port_handling_fixed:       { label: 'Port Handling',        unit: '₹',      desc: 'Fixed INR cost per shipment' },
    documentation_fixed:       { label: 'Documentation',        unit: '₹',      desc: 'Fixed INR cost per shipment' },
    insurance_percentage:      { label: 'Cargo Insurance',      unit: '%',       desc: 'Percentage of CIF value' },
};

const OVERHEAD_GROUPS = [
    { title: 'Manufacturer',          icon: '🏭', keys: ['manufacturer_margin'] },
    { title: 'Astratech India',       icon: '🇮🇳', keys: ['third_party_inspection', 'domestic_transport_per_kg', 'sourcing_overhead'] },
    { title: 'Currency & Margin',     icon: '💱', keys: ['currency_buffer', 'your_margin'] },
    { title: 'Packaging',             icon: '📦', keys: ['packaging_bulk_per_kg', 'packaging_box_per_1000pcs'] },
    { title: 'Export (per shipment)', icon: '🚢', keys: ['customs_clearance_fixed', 'port_handling_fixed', 'documentation_fixed', 'insurance_percentage'] },
];

async function loadOverheads() {
    const el = document.getElementById('tab-overheads');
    try {
        const rows = await API.get('/api/settings/overheads');
        const rowMap = Object.fromEntries(rows.map(r => [r.setting_name, r]));

        let html = '<div class="oh-sections">';
        for (const group of OVERHEAD_GROUPS) {
            const meta = group.keys.map(k => ({ key: k, row: rowMap[k], meta: OVERHEAD_META[k] })).filter(x => x.row);
            if (!meta.length) continue;

            html += `<div class="oh-section">
                <div class="oh-section-title">${group.icon} ${group.title}</div>
                <div class="oh-card-grid">`;

            for (const { key, row, meta: m } of meta) {
                const displayFull = m.unit === '%' ? `${row.value}%` : `${row.value} ${m.unit}`;
                html += `
                <div class="oh-card">
                    <div class="oh-card-label">${m.label}</div>
                    <div class="oh-card-value-row">
                        <span class="editable-cell oh-value mono"
                            data-setting="${key}" data-value="${row.value}"
                            data-unit="${m.unit}" title="Click to edit">
                            ${displayFull}
                        </span>
                    </div>
                    <div class="oh-card-desc">${m.desc}</div>
                </div>`;
            }
            html += `</div></div>`;
        }
        html += '</div>';
        el.innerHTML = html;

        el.querySelectorAll('.editable-cell[data-setting]').forEach(cell => {
            cell.addEventListener('click', () => startGenericEdit(cell, editOverhead));
        });
    } catch (err) {
        el.innerHTML = `<div class="empty-state text-error">${err.message}</div>`;
    }
}

async function editOverhead(cell, newVal) {
    const name = cell.dataset.setting;
    const unit = cell.dataset.unit || '';
    const updated = await API.patch(`/api/settings/overheads/${name}`, { value: newVal });
    cell.dataset.value = updated.value;
    return unit === '%' ? `${updated.value}%` : `${updated.value} ${unit}`;
}

// ── Freight ───────────────────────────────────────────────────────────────────

async function loadFreight() {
    const el = document.getElementById('tab-freight');
    try {
        const rows = await API.get('/api/settings/freight');
        const modeLabels = { sea_lcl: 'Sea LCL', sea_fcl: 'Sea FCL', air: '✈ Air' };

        let html = `
        <div class="tab-toolbar">
            <button class="btn btn-sm btn-primary" onclick="Settings._showAddFreight()">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
                Add Freight Rate
            </button>
        </div>
        <div id="add-freight-form" class="add-form hidden">
            <div class="add-form-title">New Freight Rate</div>
            <div class="add-form-grid">
                <div class="form-group">
                    <label>Destination</label>
                    <input type="text" id="nf-dest" placeholder="e.g. Middle East, AU/NZ" />
                </div>
                <div class="form-group">
                    <label>Mode</label>
                    <select id="nf-mode">
                        <option value="sea_lcl">Sea LCL</option>
                        <option value="sea_fcl">Sea FCL</option>
                        <option value="air">Air</option>
                    </select>
                </div>
                <div class="form-group">
                    <label>Rate (₹/kg)</label>
                    <input type="number" id="nf-rate" min="0" step="0.5" placeholder="0" />
                </div>
                <div class="form-group">
                    <label>Handling (₹ fixed)</label>
                    <input type="number" id="nf-handling" min="0" step="100" placeholder="0" value="0" />
                </div>
                <div class="form-group">
                    <label>Notes (optional)</label>
                    <input type="text" id="nf-notes" placeholder="e.g. includes THC" />
                </div>
            </div>
            <div class="add-form-actions">
                <button class="btn btn-sm btn-primary" onclick="Settings._saveFreight()">Save Rate</button>
                <button class="btn btn-sm btn-secondary" onclick="Settings._hideAddFreight()">Cancel</button>
            </div>
        </div>
        <table class="data-table">
            <thead><tr>
                <th>Destination</th><th>Mode</th>
                <th>Rate (₹/kg)</th><th>Handling (₹)</th><th>Notes</th><th></th>
            </tr></thead>
            <tbody>`;

        for (const r of rows) {
            html += `
            <tr>
                <td><strong>${esc(r.destination_region)}</strong></td>
                <td>${modeLabels[r.mode] || r.mode}</td>
                <td><span class="editable-cell mono" data-id="${r.id}" data-field="rate_per_kg" data-value="${r.rate_per_kg}" title="Click to edit">₹${r.rate_per_kg}</span></td>
                <td><span class="editable-cell mono" data-id="${r.id}" data-field="handling_charge_fixed" data-value="${r.handling_charge_fixed}" title="Click to edit">₹${r.handling_charge_fixed}</span></td>
                <td class="text-muted text-sm">${esc(r.notes || '')}</td>
                <td><button class="btn-row-delete" onclick="Settings._deleteFreight(${r.id}, this)" title="Delete">✕</button></td>
            </tr>`;
        }
        html += '</tbody></table>';
        el.innerHTML = html;

        el.querySelectorAll('.editable-cell[data-field]').forEach(cell => {
            cell.addEventListener('click', () => startFreightEdit(cell));
        });
    } catch (err) {
        el.innerHTML = `<div class="empty-state text-error">${err.message}</div>`;
    }
}

function startFreightEdit(cell) {
    if (cell.querySelector('input')) return;
    const id    = Number(cell.dataset.id);
    const field = cell.dataset.field;
    const val   = cell.dataset.value;
    const originalHtml = cell.innerHTML;

    cell.innerHTML = `<input class="inline-edit-input" type="number" value="${val}" min="0" step="0.5" />`;
    const input = cell.querySelector('input');
    input.focus(); input.select();

    const save = async () => {
        const newVal = parseFloat(input.value);
        if (isNaN(newVal) || newVal < 0) { cell.innerHTML = originalHtml; return; }
        try {
            const row = cell.closest('tr');
            const rateCell = row.querySelector('[data-field="rate_per_kg"]');
            const handCell = row.querySelector('[data-field="handling_charge_fixed"]');
            const body = {
                rate_per_kg:           field === 'rate_per_kg' ? newVal : Number(rateCell.dataset.value),
                handling_charge_fixed: field === 'handling_charge_fixed' ? newVal : Number(handCell.dataset.value),
            };
            await API.patch(`/api/settings/freight/${id}`, body);
            cell.innerHTML = `₹${newVal}`;
            cell.dataset.value = newVal;
            toast('Freight rate updated', 'success');
        } catch (err) {
            toast(err.message, 'error');
            cell.innerHTML = originalHtml;
        }
    };

    input.addEventListener('blur', save);
    input.addEventListener('keydown', e => {
        if (e.key === 'Enter') { e.preventDefault(); input.blur(); }
        if (e.key === 'Escape') { cell.innerHTML = originalHtml; }
    });
}

// ── Currency ──────────────────────────────────────────────────────────────────

async function loadCurrency() {
    const el = document.getElementById('tab-currency');
    try {
        const rows = await API.get('/api/settings/currency');
        const existingCodes = rows.map(r => r.currency_code);
        const availableCurrencies = COMMON_CURRENCIES.filter(c => !existingCodes.includes(c.code));
        const protectedCodes = ['EUR', 'USD', 'GBP'];

        const currencyOptions = availableCurrencies.map(c =>
            `<option value="${c.code}">${c.code} — ${c.name}</option>`
        ).join('');

        let html = `
        <div class="tab-toolbar">
            ${availableCurrencies.length
                ? `<button class="btn btn-sm btn-primary" onclick="Settings._showAddCurrency()">
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
                    Add Currency
                   </button>`
                : '<span class="text-muted text-sm">All common currencies added</span>'
            }
        </div>
        <div id="add-currency-form" class="add-form hidden">
            <div class="add-form-title">Add Currency</div>
            <div class="add-form-grid">
                <div class="form-group">
                    <label>Currency</label>
                    <select id="nc-code">
                        <option value="">— select —</option>
                        ${currencyOptions}
                    </select>
                </div>
                <div class="form-group">
                    <label>Rate (1 unit = ₹)</label>
                    <input type="number" id="nc-rate" min="0.01" step="0.01" placeholder="e.g. 89.50" />
                </div>
                <div class="form-group">
                    <label>Buffer %</label>
                    <input type="number" id="nc-buffer" min="0" step="0.1" value="2" placeholder="2" />
                </div>
            </div>
            <div class="add-form-actions">
                <button class="btn btn-sm btn-primary" onclick="Settings._saveCurrency()">Add Currency</button>
                <button class="btn btn-sm btn-secondary" onclick="Settings._hideAddCurrency()">Cancel</button>
            </div>
        </div>
        <p class="text-muted text-sm" style="margin-bottom:14px;">
            Update rates manually when the exchange rate changes. Buffer protects against rate movement between quote and payment.
        </p>
        <table class="data-table">
            <thead><tr><th>Currency</th><th>Rate (1 unit = ₹)</th><th>Buffer %</th><th>Effective Rate</th><th>Last Updated</th><th></th></tr></thead>
            <tbody>`;

        for (const r of rows) {
            const eff = (r.rate_vs_inr * (1 - r.buffer_percentage / 100)).toFixed(4);
            const isProtected = protectedCodes.includes(r.currency_code);
            html += `
            <tr>
                <td><strong class="mono">${r.currency_code}</strong></td>
                <td><span class="editable-cell mono" data-code="${r.currency_code}" data-field="rate_vs_inr" data-value="${r.rate_vs_inr}" title="Click to edit">₹${r.rate_vs_inr}</span></td>
                <td><span class="editable-cell mono" data-code="${r.currency_code}" data-field="buffer_percentage" data-value="${r.buffer_percentage}" title="Click to edit">${r.buffer_percentage}%</span></td>
                <td class="mono text-muted">₹${eff}</td>
                <td>${fmt.freshnessBadge(r.last_updated)} <span class="text-muted text-sm">${fmt.datetime(r.last_updated)}</span></td>
                <td>${isProtected
                    ? '<span class="text-muted text-xs" title="Core currency — cannot be deleted">core</span>'
                    : `<button class="btn-row-delete" onclick="Settings._deleteCurrency('${r.currency_code}', this)" title="Delete">✕</button>`
                }</td>
            </tr>`;
        }
        html += '</tbody></table>';
        el.innerHTML = html;

        el.querySelectorAll('.editable-cell[data-code]').forEach(cell => {
            cell.addEventListener('click', () => startCurrencyEdit(cell));
        });
    } catch (err) {
        el.innerHTML = `<div class="empty-state text-error">${err.message}</div>`;
    }
}

function startCurrencyEdit(cell) {
    if (cell.querySelector('input')) return;
    const code  = cell.dataset.code;
    const field = cell.dataset.field;
    const val   = cell.dataset.value;
    const originalHtml = cell.innerHTML;

    cell.innerHTML = `<input class="inline-edit-input" type="number" value="${val}" min="0" step="${field === 'buffer_percentage' ? 0.1 : 0.5}" />`;
    const input = cell.querySelector('input');
    input.focus(); input.select();

    const save = async () => {
        const newVal = parseFloat(input.value);
        if (isNaN(newVal) || newVal <= 0) { cell.innerHTML = originalHtml; return; }
        try {
            const body = {};
            body[field] = newVal;
            await API.patch(`/api/settings/currency/${code}`, body);
            cell.innerHTML = field === 'buffer_percentage' ? `${newVal}%` : `₹${newVal}`;
            cell.dataset.value = newVal;
            toast('Currency rate updated', 'success');
            setTimeout(loadCurrency, 500);
        } catch (err) {
            toast(err.message, 'error');
            cell.innerHTML = originalHtml;
        }
    };

    input.addEventListener('blur', save);
    input.addEventListener('keydown', e => {
        if (e.key === 'Enter') { e.preventDefault(); input.blur(); }
        if (e.key === 'Escape') { cell.innerHTML = originalHtml; }
    });
}

// ── Plating ───────────────────────────────────────────────────────────────────

async function loadPlating() {
    const el = document.getElementById('tab-plating');
    try {
        const rows = await API.get('/api/settings/plating');

        let html = `
        <div class="tab-toolbar">
            <button class="btn btn-sm btn-primary" onclick="Settings._showAddPlating()">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
                Add Plating
            </button>
        </div>
        <div id="add-plating-form" class="add-form hidden">
            <div class="add-form-title">New Plating / Surface Treatment</div>
            <div class="add-form-grid">
                <div class="form-group">
                    <label>Treatment Name</label>
                    <input type="text" id="np-name" placeholder="e.g. Hot Dip Galvanizing" />
                </div>
                <div class="form-group">
                    <label>Rate (₹/kg)</label>
                    <input type="number" id="np-rate" min="0" step="0.5" placeholder="0" />
                </div>
                <div class="form-group">
                    <label>Min Thickness (µm)</label>
                    <input type="number" id="np-thickness" min="0" step="1" placeholder="optional" />
                </div>
                <div class="form-group">
                    <label>Notes (optional)</label>
                    <input type="text" id="np-notes" placeholder="e.g. ISO 1461 compliant" />
                </div>
            </div>
            <div class="add-form-actions">
                <button class="btn btn-sm btn-primary" onclick="Settings._savePlating()">Save</button>
                <button class="btn btn-sm btn-secondary" onclick="Settings._hideAddPlating()">Cancel</button>
            </div>
        </div>
        <table class="data-table">
            <thead><tr><th>Treatment</th><th>Rate (₹/kg)</th><th>Min Thickness (µm)</th><th>Notes</th><th></th></tr></thead>
            <tbody>`;

        for (const r of rows) {
            html += `
            <tr>
                <td>${esc(r.plating_name)}</td>
                <td><span class="editable-cell mono" data-id="${r.id}" data-value="${r.rate_per_kg}" title="Click to edit">₹${r.rate_per_kg}</span></td>
                <td class="text-muted mono">${r.min_thickness_um ?? '—'}</td>
                <td class="text-muted text-sm">${esc(r.notes || '')}</td>
                <td><button class="btn-row-delete" onclick="Settings._deletePlating(${r.id}, this)" title="Delete">✕</button></td>
            </tr>`;
        }
        html += '</tbody></table>';
        el.innerHTML = html;
        wireEditable(el, editPlating);
    } catch (err) {
        el.innerHTML = `<div class="empty-state text-error">${err.message}</div>`;
    }
}

async function editPlating(cell, newVal) {
    const id = Number(cell.dataset.id);
    await API.patch(`/api/settings/plating/${id}`, { rate_per_kg: newVal });
    cell.dataset.value = newVal;
    return `₹${newVal}`;
}

// ── Processes ─────────────────────────────────────────────────────────────────

async function loadProcesses() {
    const el = document.getElementById('tab-processes');
    try {
        const rows = await API.get('/api/settings/processes');
        const processLabels = {
            cold_heading:    'Cold Heading + Thread Rolling',
            hot_forging:     'Hot Forging',
            tapping:         'Thread Tapping',
            stamping:        'Stamping / Blanking',
            cnc_turning:     'CNC Turning',
            heat_treatment:  'Heat Treatment (Q&T)',
        };

        let html = `
        <div class="tab-toolbar">
            <button class="btn btn-sm btn-primary" onclick="Settings._showAddProcess()">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
                Add Process Rate
            </button>
        </div>
        <div id="add-process-form" class="add-form hidden">
            <div class="add-form-title">New Process Rate</div>
            <div class="add-form-grid">
                <div class="form-group">
                    <label>Process Name</label>
                    <input type="text" id="npr-name" placeholder="e.g. CNC Milling" />
                </div>
                <div class="form-group">
                    <label>Size Bracket</label>
                    <input type="text" id="npr-bracket" placeholder="e.g. M6–M12" />
                </div>
                <div class="form-group">
                    <label>Rate Type</label>
                    <select id="npr-type">
                        <option value="per_1000pcs">₹ per 1,000 pcs</option>
                        <option value="per_kg">₹ per kg</option>
                        <option value="per_hour">₹ per hour</option>
                    </select>
                </div>
                <div class="form-group">
                    <label>Rate (₹)</label>
                    <input type="number" id="npr-rate" min="0" step="0.5" placeholder="0" />
                </div>
                <div class="form-group">
                    <label>Notes (optional)</label>
                    <input type="text" id="npr-notes" placeholder="optional" />
                </div>
            </div>
            <div class="add-form-actions">
                <button class="btn btn-sm btn-primary" onclick="Settings._saveProcess()">Save</button>
                <button class="btn btn-sm btn-secondary" onclick="Settings._hideAddProcess()">Cancel</button>
            </div>
        </div>
        <table class="data-table">
            <thead><tr><th>Process</th><th>Size Bracket</th><th>Rate Type</th><th>Rate</th><th></th></tr></thead>
            <tbody>`;

        for (const r of rows) {
            const unit = r.rate_type === 'per_kg' ? '₹/kg' : r.rate_type === 'per_1000pcs' ? '₹/1000pcs' : '₹/hr';
            html += `
            <tr>
                <td>${processLabels[r.process_name] || r.process_name}</td>
                <td class="mono text-muted">${r.size_bracket}</td>
                <td class="text-sm text-muted">${r.rate_type}</td>
                <td><span class="editable-cell mono" data-id="${r.id}" data-value="${r.rate}" title="Click to edit">₹${r.rate} <span class="text-muted text-sm">${unit}</span></span></td>
                <td><button class="btn-row-delete" onclick="Settings._deleteProcess(${r.id}, this)" title="Delete">✕</button></td>
            </tr>`;
        }
        html += '</tbody></table>';
        el.innerHTML = html;
        wireEditable(el, editProcess);
    } catch (err) {
        el.innerHTML = `<div class="empty-state text-error">${err.message}</div>`;
    }
}

async function editProcess(cell, newVal) {
    const id = Number(cell.dataset.id);
    await API.patch(`/api/settings/processes/${id}`, { rate: newVal });
    cell.dataset.value = newVal;
    return `₹${newVal}`;
}

// ── Backup ────────────────────────────────────────────────────────────────────

async function loadBackup() {
    const el = document.getElementById('tab-backup');
    try {
        const backups = await API.get('/api/settings/backups');
        let html = `
            <div style="margin-bottom:20px;">
                <p class="text-muted" style="margin-bottom:12px;">
                    The database is backed up automatically every 24 hours. Click below to take a manual backup now.
                </p>
                <button class="btn btn-primary" id="btn-backup-now">Create Backup Now</button>
            </div>`;

        if (backups.length) {
            html += `
                <div class="settings-section-title">Backup Files (last 30 kept)</div>
                <table class="data-table">
                    <thead><tr><th>File</th><th>Size</th><th>Created</th></tr></thead>
                    <tbody>
                        ${backups.map(b => `
                            <tr>
                                <td class="mono text-sm">${esc(b.filename)}</td>
                                <td class="text-muted">${b.size_kb} KB</td>
                                <td class="text-muted">${fmt.datetime(b.created)}</td>
                            </tr>`).join('')}
                    </tbody>
                </table>`;
        } else {
            html += '<div class="text-muted text-sm">No backups yet.</div>';
        }

        el.innerHTML = html;
        el.querySelector('#btn-backup-now').addEventListener('click', async () => {
            try {
                const r = await API.post('/api/settings/backup', {});
                toast(`Backup created: ${r.file}`, 'success');
                loadBackup();
            } catch (err) {
                toast('Backup failed: ' + err.message, 'error');
            }
        });
    } catch (err) {
        el.innerHTML = `<div class="empty-state text-error">${err.message}</div>`;
    }
}

// ── Global Plating Modal (from Calculator) ────────────────────────────────────

window.openAddPlatingModal = function() {
    openModal('Add Surface Treatment', `
        <div class="form-group">
            <label>Treatment Name</label>
            <input type="text" id="g-np-name" placeholder="e.g. Hot Dip Galvanizing" />
        </div>
        <div class="form-group">
            <label>Rate (₹/kg)</label>
            <input type="number" id="g-np-rate" min="0" step="0.5" placeholder="0" />
        </div>
        <div class="form-group">
            <label>Min Thickness (µm)</label>
            <input type="number" id="g-np-thickness" min="0" step="1" placeholder="optional" />
        </div>
        <div class="form-group">
            <label>Notes (optional)</label>
            <input type="text" id="g-np-notes" placeholder="e.g. ISO 1461 compliant" />
        </div>
        <div class="modal-footer" style="padding:14px 0 0;">
            <button class="btn btn-secondary" onclick="closeModal()">Cancel</button>
            <button class="btn btn-primary" onclick="window._saveGlobalPlating()">Add Treatment</button>
        </div>
    `);
};

window._saveGlobalPlating = async function() {
    const name      = document.getElementById('g-np-name').value.trim();
    const rate      = parseFloat(document.getElementById('g-np-rate').value);
    const thickness = document.getElementById('g-np-thickness').value;
    const notes     = document.getElementById('g-np-notes').value.trim();

    if (!name) { toast('Treatment name is required', 'error'); return; }
    if (isNaN(rate) || rate < 0) { toast('Valid rate is required', 'error'); return; }

    try {
        await API.post('/api/settings/plating', {
            plating_name: name, rate_per_kg: rate,
            min_thickness_um: thickness ? Number(thickness) : null, notes,
        });
        closeModal();
        toast('Plating treatment added', 'success');
        // Tell calculator to reload options
        window.dispatchEvent(new CustomEvent('productDataChanged'));
        // If settings tab is active, refresh it
        if (typeof loadPlating === 'function' && document.getElementById('tab-plating')?.classList.contains('active')) {
            loadPlating();
        }
    } catch (err) {
        toast('Failed to add: ' + err.message, 'error');
    }
};

// ── Exposed Settings actions ──────────────────────────────────────────────────

window.Settings = {
    // ── Freight ──
    _showAddFreight() {
        document.getElementById('add-freight-form')?.classList.remove('hidden');
        document.getElementById('nf-dest')?.focus();
    },
    _hideAddFreight() { document.getElementById('add-freight-form')?.classList.add('hidden'); },
    async _saveFreight() {
        const dest     = document.getElementById('nf-dest').value.trim();
        const mode     = document.getElementById('nf-mode').value;
        const rate     = parseFloat(document.getElementById('nf-rate').value);
        const handling = parseFloat(document.getElementById('nf-handling').value || 0);
        const notes    = document.getElementById('nf-notes').value.trim();
        if (!dest) { toast('Destination is required', 'error'); return; }
        if (isNaN(rate) || rate < 0) { toast('Valid rate is required', 'error'); return; }
        try {
            await API.post('/api/settings/freight', {
                destination_region: dest, mode,
                rate_per_kg: rate, handling_charge_fixed: handling || 0, notes,
            });
            toast('Freight rate added', 'success');
            loadFreight();
        } catch (err) { toast(err.message, 'error'); }
    },
    async _deleteFreight(id, btn) {
        if (!confirm('Delete this freight rate?')) return;
        try {
            await API.del(`/api/settings/freight/${id}`);
            btn.closest('tr').remove();
            toast('Deleted', 'success');
        } catch (err) { toast(err.message, 'error'); }
    },

    // ── Currency ──
    _showAddCurrency() {
        document.getElementById('add-currency-form')?.classList.remove('hidden');
        document.getElementById('nc-code')?.focus();
    },
    _hideAddCurrency() { document.getElementById('add-currency-form')?.classList.add('hidden'); },
    async _saveCurrency() {
        const code   = document.getElementById('nc-code').value;
        const rate   = parseFloat(document.getElementById('nc-rate').value);
        const buffer = parseFloat(document.getElementById('nc-buffer').value || 2);
        if (!code) { toast('Select a currency', 'error'); return; }
        if (isNaN(rate) || rate <= 0) { toast('Valid rate is required', 'error'); return; }
        try {
            await API.post('/api/settings/currency', {
                currency_code: code, rate_vs_inr: rate, buffer_percentage: buffer || 2,
            });
            toast(`${code} added`, 'success');
            loadCurrency();
        } catch (err) { toast(err.message, 'error'); }
    },
    async _deleteCurrency(code, btn) {
        if (!confirm(`Delete ${code}? This cannot be undone.`)) return;
        try {
            await API.del(`/api/settings/currency/${code}`);
            btn.closest('tr').remove();
            toast(`${code} deleted`, 'success');
        } catch (err) { toast(err.message, 'error'); }
    },

    // ── Plating ──
    _showAddPlating() {
        document.getElementById('add-plating-form')?.classList.remove('hidden');
        document.getElementById('np-name')?.focus();
    },
    _hideAddPlating() { document.getElementById('add-plating-form')?.classList.add('hidden'); },
    async _savePlating() {
        const name      = document.getElementById('np-name').value.trim();
        const rate      = parseFloat(document.getElementById('np-rate').value);
        const thickness = document.getElementById('np-thickness').value;
        const notes     = document.getElementById('np-notes').value.trim();
        if (!name) { toast('Treatment name is required', 'error'); return; }
        if (isNaN(rate) || rate < 0) { toast('Valid rate is required', 'error'); return; }
        try {
            await API.post('/api/settings/plating', {
                plating_name: name, rate_per_kg: rate,
                min_thickness_um: thickness ? Number(thickness) : null, notes,
            });
            toast('Plating treatment added', 'success');
            loadPlating();
        } catch (err) { toast(err.message, 'error'); }
    },
    async _deletePlating(id, btn) {
        if (!confirm('Delete this plating treatment?')) return;
        try {
            await API.del(`/api/settings/plating/${id}`);
            btn.closest('tr').remove();
            toast('Deleted', 'success');
        } catch (err) { toast(err.message, 'error'); }
    },

    // ── Processes ──
    _showAddProcess() {
        document.getElementById('add-process-form')?.classList.remove('hidden');
        document.getElementById('npr-name')?.focus();
    },
    _hideAddProcess() { document.getElementById('add-process-form')?.classList.add('hidden'); },
    async _saveProcess() {
        const name    = document.getElementById('npr-name').value.trim();
        const bracket = document.getElementById('npr-bracket').value.trim();
        const type    = document.getElementById('npr-type').value;
        const rate    = parseFloat(document.getElementById('npr-rate').value);
        const notes   = document.getElementById('npr-notes').value.trim();
        if (!name) { toast('Process name is required', 'error'); return; }
        if (!bracket) { toast('Size bracket is required', 'error'); return; }
        if (isNaN(rate) || rate < 0) { toast('Valid rate is required', 'error'); return; }
        try {
            await API.post('/api/settings/processes', {
                process_name: name, size_bracket: bracket,
                rate_type: type, rate, notes,
            });
            toast('Process rate added', 'success');
            loadProcesses();
        } catch (err) { toast(err.message, 'error'); }
    },
    async _deleteProcess(id, btn) {
        if (!confirm('Delete this process rate?')) return;
        try {
            await API.del(`/api/settings/processes/${id}`);
            btn.closest('tr').remove();
            toast('Deleted', 'success');
        } catch (err) { toast(err.message, 'error'); }
    },
};

// ── Shared inline-edit helpers ────────────────────────────────────────────────

function wireEditable(container, saveFn) {
    container.querySelectorAll('.editable-cell[data-id]').forEach(cell => {
        cell.addEventListener('click', () => startGenericEdit(cell, saveFn));
    });
}

function startGenericEdit(cell, saveFn) {
    if (cell.querySelector('input')) return;
    const val = cell.dataset.value;
    const originalHtml = cell.innerHTML;

    cell.innerHTML = `<input class="inline-edit-input" type="number" value="${val}" min="0" step="0.01" />`;
    const input = cell.querySelector('input');
    input.focus(); input.select();

    const save = async () => {
        const newVal = parseFloat(input.value);
        if (isNaN(newVal) || newVal < 0) { cell.innerHTML = originalHtml; return; }
        try {
            const display = await saveFn(cell, newVal);
            cell.innerHTML = display;
            toast('Saved', 'success');
        } catch (err) {
            toast('Save failed: ' + err.message, 'error');
            cell.innerHTML = originalHtml;
        }
    };

    input.addEventListener('blur', save);
    input.addEventListener('keydown', e => {
        if (e.key === 'Enter') { e.preventDefault(); input.blur(); }
        if (e.key === 'Escape') { cell.innerHTML = originalHtml; }
    });
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function esc(str) {
    return String(str ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}

registerScreen('settings', init);

})();
