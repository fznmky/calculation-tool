/**
 * product-types-ui.js — Product Types management screen
 *
 * Tab 1 — Product Types: CRUD for product type definitions
 * Tab 2 — Standards & Sizes: manage dimensional data per standard/size
 */

(function () {

const GEOMETRY_LABELS = {
    hex_bolt:     'Hex Bolt',
    socket_screw: 'Socket Head Cap Screw',
    hex_nut:      'Hex Nut',
    flat_washer:  'Flat Washer',
};

const GEOMETRY_FIELDS = {
    hex_bolt: [
        { key: 'thread_diameter_mm',  label: 'Thread Dia (mm)',   required: true },
        { key: 'thread_pitch_mm',     label: 'Thread Pitch (mm)', required: true },
        { key: 'across_flats_mm',     label: 'Across Flats s (mm)', required: true },
        { key: 'across_corners_mm',   label: 'Across Corners e (mm)', required: false },
        { key: 'head_height_mm',      label: 'Head Height k (mm)', required: true },
    ],
    socket_screw: [
        { key: 'thread_diameter_mm',  label: 'Thread Dia (mm)',   required: true },
        { key: 'thread_pitch_mm',     label: 'Thread Pitch (mm)', required: true },
        { key: 'head_diameter_mm',    label: 'Head Dia D (mm)',   required: true },
        { key: 'head_height_mm',      label: 'Head Height k (mm)', required: true },
        { key: 'across_flats_mm',     label: 'Key Size (mm)',     required: true },
    ],
    hex_nut: [
        { key: 'thread_diameter_mm',  label: 'Thread Dia (mm)',   required: true },
        { key: 'thread_pitch_mm',     label: 'Thread Pitch (mm)', required: true },
        { key: 'across_flats_mm',     label: 'Across Flats s (mm)', required: true },
        { key: 'across_corners_mm',   label: 'Across Corners e (mm)', required: false },
        { key: 'nut_thickness_mm',    label: 'Nut Thickness m (mm)', required: true },
    ],
    flat_washer: [
        { key: 'thread_diameter_mm',      label: 'Nominal Dia (mm)',   required: true },
        { key: 'washer_outer_diameter_mm', label: 'Outer Dia OD (mm)', required: true },
        { key: 'washer_inner_diameter_mm', label: 'Inner Dia ID (mm)', required: true },
        { key: 'washer_thickness_mm',      label: 'Thickness t (mm)',  required: true },
    ],
};

let allProductTypes = [];
let selectedTypeKey = null;

// ── Init ──────────────────────────────────────────────────────────────────────

async function init() {
    try {
        allProductTypes = await API.get('/api/product-types');
    } catch (err) {
        toast('Failed to load product types: ' + err.message, 'error');
    }
    renderTypesTab();
}

// ── Tab switching ─────────────────────────────────────────────────────────────

document.addEventListener('DOMContentLoaded', () => {
    document.querySelectorAll('[data-pt-tab]').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('[data-pt-tab]').forEach(b => b.classList.remove('active'));
            document.querySelectorAll('#pt-pane-types, #pt-pane-standards').forEach(p => p.classList.remove('active'));
            btn.classList.add('active');
            const pane = document.getElementById(`pt-pane-${btn.dataset.ptTab}`);
            if (pane) pane.classList.add('active');
            if (btn.dataset.ptTab === 'types') renderTypesTab();
            if (btn.dataset.ptTab === 'standards') renderStandardsTab();
        });
    });
});

// ── Tab 1: Product Types ──────────────────────────────────────────────────────

function renderTypesTab() {
    const el = document.getElementById('pt-pane-types');
    if (!allProductTypes.length) {
        el.innerHTML = '<div class="empty-state">No product types defined.</div>';
        return;
    }

    const rows = allProductTypes.map(pt => `
        <tr id="pt-row-${pt.id}">
            <td class="mono">${esc(pt.type_key)}</td>
            <td>${esc(pt.label)}</td>
            <td><span class="badge badge-info">${esc(GEOMETRY_LABELS[pt.geometry_type] || pt.geometry_type)}</span></td>
            <td>${pt.needs_length ? '<span class="badge badge-yellow">Yes</span>' : '<span class="text-muted">No</span>'}</td>
            <td>
                <button class="btn btn-sm btn-primary btn-edit-pt" data-id="${pt.id}">Edit</button>
                <button class="btn btn-sm btn-danger btn-delete-pt" data-id="${pt.id}">Delete</button>
            </td>
        </tr>
    `).join('');

    el.innerHTML = `
        <div style="display:flex; justify-content:flex-end; margin-bottom:14px;">
            <button class="btn btn-primary" id="btn-add-pt">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
                Add Product Type
            </button>
        </div>
        <table class="data-table">
            <thead>
                <tr>
                    <th>Type Key</th>
                    <th>Display Label</th>
                    <th>Geometry / Formula</th>
                    <th>Needs Length?</th>
                    <th></th>
                </tr>
            </thead>
            <tbody>${rows}</tbody>
        </table>
        <div class="text-muted text-sm" style="margin-top:12px; padding:8px; background:var(--bg-card-2); border-radius:var(--radius);">
            <strong>Geometry</strong> determines which weight formula is used.
            The <strong>Type Key</strong> is the internal ID used in the standards library — choose it carefully and don't change it after adding sizes.
        </div>
    `;

    el.querySelector('#btn-add-pt').addEventListener('click', openAddProductTypeModal);
    el.querySelectorAll('.btn-edit-pt').forEach(btn => {
        btn.addEventListener('click', () => openEditProductTypeModal(Number(btn.dataset.id)));
    });
    el.querySelectorAll('.btn-delete-pt').forEach(btn => {
        btn.addEventListener('click', () => deleteProductType(Number(btn.dataset.id)));
    });
}

function openAddProductTypeModal() {
    openModal('Add Product Type', `
        <div class="form-group">
            <label>Type Key <span class="req">*</span></label>
            <input type="text" id="new-pt-key" placeholder="e.g. hex_flange_bolt (lowercase, underscores only)" />
            <div class="text-muted text-sm" style="margin-top:4px;">Used internally — cannot be changed after sizes are added.</div>
        </div>
        <div class="form-group">
            <label>Display Label <span class="req">*</span></label>
            <input type="text" id="new-pt-label" placeholder="e.g. Hex Flange Bolt" />
        </div>
        <div class="form-row">
            <div class="form-group">
                <label>Geometry / Weight Formula <span class="req">*</span></label>
                <select id="new-pt-geometry">
                    ${Object.entries(GEOMETRY_LABELS).map(([k, v]) =>
                        `<option value="${k}">${v}</option>`
                    ).join('')}
                </select>
                <div class="text-muted text-sm" style="margin-top:4px;">Which formula to use for weight calculation.</div>
            </div>
            <div class="form-group">
                <label>Needs Length Input?</label>
                <select id="new-pt-needslen">
                    <option value="0">No (nut, washer, etc.)</option>
                    <option value="1">Yes (bolt, screw, stud)</option>
                </select>
            </div>
        </div>
        <div class="modal-footer" style="padding:14px 0 0;">
            <button class="btn btn-secondary" onclick="closeModal()">Cancel</button>
            <button class="btn btn-primary" onclick="window._saveNewProductType()">Add Product Type</button>
        </div>
    `);

    // Auto-set needs_length based on geometry
    document.getElementById('new-pt-geometry').addEventListener('change', function() {
        const needsLen = ['hex_bolt', 'socket_screw'].includes(this.value) ? '1' : '0';
        document.getElementById('new-pt-needslen').value = needsLen;
    });
}

window._saveNewProductType = async function() {
    const type_key    = document.getElementById('new-pt-key').value.trim().toLowerCase();
    const label       = document.getElementById('new-pt-label').value.trim();
    const geometry_type = document.getElementById('new-pt-geometry').value;
    const needs_length  = document.getElementById('new-pt-needslen').value === '1';

    if (!type_key || !label) { toast('Type key and label are required', 'error'); return; }
    if (!/^[a-z0-9_]+$/.test(type_key)) {
        toast('Type key must contain only lowercase letters, numbers, and underscores', 'error');
        return;
    }

    try {
        const created = await API.post('/api/product-types', { type_key, label, geometry_type, needs_length });
        allProductTypes.push(created);
        renderTypesTab();
        closeModal();
        window.dispatchEvent(new CustomEvent('productDataChanged'));
        toast('Product type added ✓', 'success');
    } catch (err) {
        toast('Failed: ' + err.message, 'error');
    }
};

function openEditProductTypeModal(id) {
    const pt = allProductTypes.find(p => p.id === id);
    if (!pt) return;

    openModal(`Edit — ${esc(pt.label)}`, `
        <div class="form-group">
            <label>Type Key</label>
            <input type="text" value="${esc(pt.type_key)}" disabled style="opacity:0.5;" />
            <div class="text-muted text-sm" style="margin-top:4px;">Cannot be changed after creation.</div>
        </div>
        <div class="form-group">
            <label>Display Label <span class="req">*</span></label>
            <input type="text" id="edit-pt-label" value="${esc(pt.label)}" />
        </div>
        <div class="form-row">
            <div class="form-group">
                <label>Geometry / Weight Formula</label>
                <select id="edit-pt-geometry">
                    ${Object.entries(GEOMETRY_LABELS).map(([k, v]) =>
                        `<option value="${k}" ${k === pt.geometry_type ? 'selected' : ''}>${v}</option>`
                    ).join('')}
                </select>
            </div>
            <div class="form-group">
                <label>Needs Length Input?</label>
                <select id="edit-pt-needslen">
                    <option value="0" ${!pt.needs_length ? 'selected' : ''}>No</option>
                    <option value="1" ${pt.needs_length ? 'selected' : ''}>Yes</option>
                </select>
            </div>
        </div>
        <div class="modal-footer" style="padding:14px 0 0;">
            <button class="btn btn-secondary" onclick="closeModal()">Cancel</button>
            <button class="btn btn-primary" onclick="window._saveEditProductType(${id})">Save Changes</button>
        </div>
    `);
}

window._saveEditProductType = async function(id) {
    const label        = document.getElementById('edit-pt-label').value.trim();
    const geometry_type = document.getElementById('edit-pt-geometry').value;
    const needs_length  = document.getElementById('edit-pt-needslen').value === '1';

    if (!label) { toast('Label is required', 'error'); return; }

    try {
        const updated = await API.patch(`/api/product-types/${id}`, { label, geometry_type, needs_length });
        const idx = allProductTypes.findIndex(p => p.id === id);
        if (idx >= 0) allProductTypes[idx] = updated;
        renderTypesTab();
        closeModal();
        window.dispatchEvent(new CustomEvent('productDataChanged'));
        toast('Product type updated ✓', 'success');
    } catch (err) {
        toast('Failed: ' + err.message, 'error');
    }
};

async function deleteProductType(id) {
    const pt = allProductTypes.find(p => p.id === id);
    if (!pt) return;
    if (!confirm(`Delete product type "${pt.label}"?\n\nThis will fail if any sizes exist for this type.`)) return;
    try {
        await API.del(`/api/product-types/${id}`);
        allProductTypes = allProductTypes.filter(p => p.id !== id);
        renderTypesTab();
        window.dispatchEvent(new CustomEvent('productDataChanged'));
        toast('Product type deleted', 'success');
    } catch (err) {
        toast('Delete failed: ' + err.message, 'error');
    }
}

// ── Tab 2: Standards & Sizes ──────────────────────────────────────────────────

async function renderStandardsTab() {
    const el = document.getElementById('pt-pane-standards');

    if (!allProductTypes.length) {
        el.innerHTML = '<div class="empty-state">No product types defined yet. Add one in the Product Types tab first.</div>';
        return;
    }

    const options = allProductTypes.map(pt =>
        `<option value="${esc(pt.type_key)}" ${pt.type_key === selectedTypeKey ? 'selected' : ''}>${esc(pt.label)}</option>`
    ).join('');

    el.innerHTML = `
        <div style="display:flex; align-items:center; gap:12px; margin-bottom:20px; flex-wrap:wrap;">
            <label style="font-weight:500; white-space:nowrap;">Product Type:</label>
            <select id="pt-type-selector" style="min-width:220px;">
                <option value="">— select —</option>
                ${options}
            </select>
            <button class="btn btn-primary" id="btn-add-standard" style="margin-left:auto;" ${!selectedTypeKey ? 'disabled' : ''}>
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
                Add Size
            </button>
        </div>
        <div id="pt-standards-body">
            ${selectedTypeKey ? '<div class="loading">Loading…</div>' : '<div class="empty-state">Select a product type to view its standards and sizes.</div>'}
        </div>
    `;

    el.querySelector('#pt-type-selector').addEventListener('change', function() {
        selectedTypeKey = this.value || null;
        renderStandardsTab();
    });

    el.querySelector('#btn-add-standard').addEventListener('click', () => {
        if (selectedTypeKey) openAddSizeModal(selectedTypeKey);
    });

    if (selectedTypeKey) {
        await loadStandardsBody(selectedTypeKey);
    }
}

async function loadStandardsBody(typeKey) {
    const bodyEl = document.getElementById('pt-standards-body');
    if (!bodyEl) return;

    try {
        const grouped = await API.get(`/api/product-types/${typeKey}/sizes`);
        const pt = allProductTypes.find(p => p.type_key === typeKey);
        const geometryType = pt ? pt.geometry_type : typeKey;
        const fields = GEOMETRY_FIELDS[geometryType] || GEOMETRY_FIELDS['hex_bolt'];

        const standardNames = Object.keys(grouped).sort();

        if (!standardNames.length) {
            bodyEl.innerHTML = `
                <div class="empty-state">
                    No standards or sizes defined for this product type yet.
                    <br/><br/>
                    <button class="btn btn-primary" onclick="window._openAddSizeModal('${esc(typeKey)}')">
                        + Add First Size
                    </button>
                </div>`;
            return;
        }

        const sectionsHtml = standardNames.map(std => {
            const sizes = grouped[std];
            const colHeaders = fields.map(f => `<th>${esc(f.label)}</th>`).join('');
            const sizeRows = sizes.map(s => {
                const cells = fields.map(f =>
                    `<td class="mono">${s[f.key] != null ? s[f.key] : '<span class="text-muted">—</span>'}</td>`
                ).join('');
                return `
                    <tr id="sl-row-${s.id}">
                        <td class="mono" style="font-weight:600;">${esc(s.size)}</td>
                        ${cells}
                        <td>
                            <button class="btn btn-sm btn-primary btn-edit-size" data-id="${s.id}" data-type="${esc(typeKey)}" data-std="${esc(std)}">Edit</button>
                            <button class="btn btn-sm btn-danger btn-del-size" data-id="${s.id}">✕</button>
                        </td>
                    </tr>`;
            }).join('');

            return `
                <div class="standard-section" style="margin-bottom:24px;">
                    <div class="standard-section-header">
                        <span class="standard-name">${esc(std)}</span>
                        <span class="badge badge-info">${sizes.length} size${sizes.length !== 1 ? 's' : ''}</span>
                        <button class="btn btn-sm btn-primary btn-add-to-std" data-type="${esc(typeKey)}" data-std="${esc(std)}"
                            style="margin-left:auto;">+ Add Size</button>
                    </div>
                    <div style="overflow-x:auto;">
                        <table class="data-table" style="margin-top:8px;">
                            <thead>
                                <tr>
                                    <th>Size</th>
                                    ${colHeaders}
                                    <th></th>
                                </tr>
                            </thead>
                            <tbody>${sizeRows}</tbody>
                        </table>
                    </div>
                </div>`;
        }).join('');

        bodyEl.innerHTML = sectionsHtml;

        // Wire delete buttons
        bodyEl.querySelectorAll('.btn-del-size').forEach(btn => {
            btn.addEventListener('click', () => deleteSizeEntry(Number(btn.dataset.id), typeKey));
        });

        // Wire "Add Size to existing standard" buttons
        bodyEl.querySelectorAll('.btn-add-to-std').forEach(btn => {
            btn.addEventListener('click', () => openAddSizeModal(btn.dataset.type, btn.dataset.std));
        });

        // Wire edit size buttons
        bodyEl.querySelectorAll('.btn-edit-size').forEach(btn => {
            btn.addEventListener('click', () => openEditSizeModal(Number(btn.dataset.id), btn.dataset.type, btn.dataset.std));
        });

    } catch (err) {
        bodyEl.innerHTML = `<div class="empty-state text-error">Failed to load: ${esc(err.message)}</div>`;
    }
}

// Allow calling from empty-state button
window._openAddSizeModal = function(typeKey) { openAddSizeModal(typeKey); };

function openAddSizeModal(typeKey, prefillStandard = '') {
    const pt = allProductTypes.find(p => p.type_key === typeKey);
    const geometryType = pt ? pt.geometry_type : typeKey;
    const fields = GEOMETRY_FIELDS[geometryType] || GEOMETRY_FIELDS['hex_bolt'];

    const dimFields = fields.map(f => `
        <div class="form-group">
            <label>${esc(f.label)}${f.required ? ' <span class="req">*</span>' : ''}</label>
            <input type="number" id="sf-${f.key}" step="0.001" min="0" placeholder="mm" />
        </div>
    `).join('');

    openModal(`Add Size — ${esc(pt ? pt.label : typeKey)}`, `
        <div class="form-row">
            <div class="form-group">
                <label>Standard Name <span class="req">*</span></label>
                <input type="text" id="sf-standard" value="${esc(prefillStandard)}" placeholder="e.g. DIN 933, ISO 4017" />
            </div>
            <div class="form-group">
                <label>Size <span class="req">*</span></label>
                <input type="text" id="sf-size" placeholder="e.g. M8, M10" />
            </div>
        </div>
        <div class="form-section-label" style="margin:12px 0 8px; font-size:11px; text-transform:uppercase; letter-spacing:0.08em; color:var(--text-muted);">
            Dimensions (mm) — used for weight calculation
        </div>
        <div class="form-row" style="flex-wrap:wrap; gap:10px;">
            ${dimFields}
        </div>
        <div class="modal-footer" style="padding:14px 0 0;">
            <button class="btn btn-secondary" onclick="closeModal()">Cancel</button>
            <button class="btn btn-primary" onclick="window._saveNewSize('${esc(typeKey)}')">Add Size</button>
        </div>
    `);
}

window._saveNewSize = async function(typeKey) {
    const standard_name = document.getElementById('sf-standard').value.trim();
    const size          = document.getElementById('sf-size').value.trim();

    if (!standard_name || !size) { toast('Standard name and size are required', 'error'); return; }

    const pt = allProductTypes.find(p => p.type_key === typeKey);
    const geometryType = pt ? pt.geometry_type : typeKey;
    const fields = GEOMETRY_FIELDS[geometryType] || GEOMETRY_FIELDS['hex_bolt'];

    const body = { standard_name, size };
    let valid = true;
    for (const f of fields) {
        const val = document.getElementById(`sf-${f.key}`)?.value;
        if (f.required && (!val || isNaN(Number(val)))) {
            toast(`${f.label} is required`, 'error');
            valid = false;
            break;
        }
        if (val) body[f.key] = Number(val);
    }
    if (!valid) return;

    try {
        await API.post(`/api/product-types/${typeKey}/sizes`, body);
        closeModal();
        toast('Size added ✓', 'success');
        await loadStandardsBody(typeKey);
        window.dispatchEvent(new CustomEvent('productDataChanged'));
    } catch (err) {
        toast('Failed: ' + err.message, 'error');
    }
};

function openEditSizeModal(id, typeKey, standardName) {
    const pt = allProductTypes.find(p => p.type_key === typeKey);
    const geometryType = pt ? pt.geometry_type : typeKey;
    const fields = GEOMETRY_FIELDS[geometryType] || GEOMETRY_FIELDS['hex_bolt'];

    // Fetch current values from the table row
    const row = document.getElementById(`sl-row-${id}`);
    const cells = row ? Array.from(row.querySelectorAll('td')) : [];

    // Get current data from API (cells might not align perfectly)
    API.get(`/api/product-types/${typeKey}/sizes`).then(grouped => {
        const sizes = Object.values(grouped).flat();
        const entry = sizes.find(s => s.id === id);
        if (!entry) { toast('Size not found', 'error'); return; }

        const dimFields = fields.map(f => `
            <div class="form-group">
                <label>${esc(f.label)}${f.required ? ' <span class="req">*</span>' : ''}</label>
                <input type="number" id="ef-${f.key}" step="0.001" min="0"
                    value="${entry[f.key] != null ? entry[f.key] : ''}" placeholder="mm" />
            </div>
        `).join('');

        openModal(`Edit Size — ${esc(standardName)} ${esc(entry.size)}`, `
            <div class="form-row">
                <div class="form-group">
                    <label>Standard</label>
                    <input type="text" value="${esc(standardName)}" disabled style="opacity:0.5;" />
                </div>
                <div class="form-group">
                    <label>Size</label>
                    <input type="text" value="${esc(entry.size)}" disabled style="opacity:0.5;" />
                </div>
            </div>
            <div class="form-section-label" style="margin:12px 0 8px; font-size:11px; text-transform:uppercase; letter-spacing:0.08em; color:var(--text-muted);">
                Dimensions (mm)
            </div>
            <div class="form-row" style="flex-wrap:wrap; gap:10px;">
                ${dimFields}
            </div>
            <div class="modal-footer" style="padding:14px 0 0;">
                <button class="btn btn-secondary" onclick="closeModal()">Cancel</button>
                <button class="btn btn-primary" onclick="window._saveEditSize(${id}, '${esc(typeKey)}')">Save Changes</button>
            </div>
        `);
    }).catch(err => toast('Failed to load size data: ' + err.message, 'error'));
}

window._saveEditSize = async function(id, typeKey) {
    const pt = allProductTypes.find(p => p.type_key === typeKey);
    const geometryType = pt ? pt.geometry_type : typeKey;
    const fields = GEOMETRY_FIELDS[geometryType] || GEOMETRY_FIELDS['hex_bolt'];

    const body = {};
    let valid = true;
    for (const f of fields) {
        const val = document.getElementById(`ef-${f.key}`)?.value;
        if (f.required && (!val || isNaN(Number(val)))) {
            toast(`${f.label} is required`, 'error');
            valid = false;
            break;
        }
        if (val !== '' && val != null) body[f.key] = Number(val);
    }
    if (!valid) return;

    try {
        await API.patch(`/api/product-types/sizes/${id}`, body);
        closeModal();
        toast('Size updated ✓', 'success');
        await loadStandardsBody(typeKey);
        window.dispatchEvent(new CustomEvent('productDataChanged'));
    } catch (err) {
        toast('Failed: ' + err.message, 'error');
    }
};

async function deleteSizeEntry(id, typeKey) {
    if (!confirm('Delete this size entry? This cannot be undone.')) return;
    try {
        await API.del(`/api/product-types/sizes/${id}`);
        toast('Size deleted', 'success');
        await loadStandardsBody(typeKey);
        window.dispatchEvent(new CustomEvent('productDataChanged'));
    } catch (err) {
        toast('Delete failed: ' + err.message, 'error');
    }
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function esc(str) {
    return String(str ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// ── Register ──────────────────────────────────────────────────────────────────

registerScreen('product-types', init);

window.openAddProductTypeModal = openAddProductTypeModal;
window.openAddSizeModal = openAddSizeModal;

})();
