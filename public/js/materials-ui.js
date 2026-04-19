/**
 * materials-ui.js — Materials management screen
 *
 * Supports:
 *   - List all materials with rate freshness badge
 *   - Inline editing of rate_per_kg (click on the rate cell)
 *   - Add new material via modal
 *   - Delete material
 */

(function() {

const DEFAULT_DENSITIES = { steel: 7.85, stainless: 7.93, brass: 8.50, aluminium: 2.70, nylon: 1.14 };
const TYPE_LABELS = { steel: 'Carbon Steel', stainless: 'Stainless Steel', brass: 'Brass', aluminium: 'Aluminium', nylon: 'Nylon' };

let materials = [];

async function init() {
    try {
        materials = await API.get('/api/materials');
        render();
    } catch (err) {
        document.getElementById('materials-table-container').innerHTML =
            `<div class="empty-state text-error">Failed to load materials: ${err.message}</div>`;
    }
}

function render() {
    const container = document.getElementById('materials-table-container');

    if (!materials.length) {
        container.innerHTML = '<div class="empty-state">No materials found.</div>';
        return;
    }

    container.innerHTML = `
        <table class="data-table">
            <thead>
                <tr>
                    <th>Name</th>
                    <th>Grade / Class</th>
                    <th>Type</th>
                    <th>Density (g/cm³)</th>
                    <th>Rate (₹/kg)</th>
                    <th>Last Updated</th>
                    <th></th>
                </tr>
            </thead>
            <tbody>
                ${materials.map(m => renderRow(m)).join('')}
            </tbody>
        </table>
    `;

    // Wire up editable rate cells
    container.querySelectorAll('.editable-cell[data-id]').forEach(cell => {
        cell.addEventListener('click', () => startInlineEdit(cell));
    });

    // Wire edit buttons (Issue 3)
    container.querySelectorAll('.btn-edit-mat').forEach(btn => {
        btn.addEventListener('click', () => openEditMaterialModal(Number(btn.dataset.id)));
    });

    // Wire delete buttons
    container.querySelectorAll('.btn-delete-mat').forEach(btn => {
        btn.addEventListener('click', () => deleteMaterial(Number(btn.dataset.id)));
    });
}

function renderRow(m) {
    return `
        <tr id="mat-row-${m.id}">
            <td>${esc(m.name)}</td>
            <td class="mono">${esc(m.grade || '—')}</td>
            <td>${TYPE_LABELS[m.type] || m.type}</td>
            <td class="mono">${m.density}</td>
            <td>
                <span class="editable-cell mono" data-id="${m.id}" data-value="${m.rate_per_kg}" title="Click to edit">
                    ₹${Number(m.rate_per_kg).toFixed(2)}
                </span>
            </td>
            <td>${fmt.freshnessBadge(m.last_updated)}</td>
            <td>
                <button class="btn btn-sm btn-primary btn-edit-mat" data-id="${m.id}">Edit</button>
                <button class="btn btn-sm btn-danger btn-delete-mat" data-id="${m.id}">Delete</button>
            </td>
        </tr>
    `;
}

function startInlineEdit(cell) {
    if (cell.querySelector('.inline-edit-input')) return; // already editing

    const id  = Number(cell.dataset.id);
    const val = cell.dataset.value;

    cell.innerHTML = `
        <input class="inline-edit-input" type="number" value="${val}" min="0" step="0.01" />
    `;

    const input = cell.querySelector('input');
    input.focus();
    input.select();

    const save = async () => {
        const newVal = parseFloat(input.value);
        if (isNaN(newVal) || newVal < 0) {
            toast('Invalid rate value', 'error');
            cell.innerHTML = `₹${Number(val).toFixed(2)}`;
            cell.dataset.value = val;
            return;
        }
        try {
            const updated = await API.patch(`/api/materials/${id}`, { rate_per_kg: newVal });
            cell.innerHTML = `₹${Number(updated.rate_per_kg).toFixed(2)}`;
            cell.dataset.value = updated.rate_per_kg;
            // Update freshness badge in same row
            const row = document.getElementById(`mat-row-${id}`);
            const badges = row.querySelectorAll('.badge');
            if (badges.length) badges[badges.length - 1].outerHTML = fmt.freshnessBadge(updated.last_updated);
            // Refresh local data
            const idx = materials.findIndex(m => m.id === id);
            if (idx >= 0) materials[idx] = updated;
            toast('Rate updated', 'success');
        } catch (err) {
            toast('Update failed: ' + err.message, 'error');
            cell.innerHTML = `₹${Number(val).toFixed(2)}`;
            cell.dataset.value = val;
        }
    };

    input.addEventListener('blur', save);
    input.addEventListener('keydown', e => {
        if (e.key === 'Enter') { e.preventDefault(); input.blur(); }
        if (e.key === 'Escape') { cell.innerHTML = `₹${Number(val).toFixed(2)}`; cell.dataset.value = val; }
    });
}

async function deleteMaterial(id) {
    if (!confirm('Delete this material? This cannot be undone.')) return;
    try {
        await API.del(`/api/materials/${id}`);
        materials = materials.filter(m => m.id !== id);
        render();
        toast('Material deleted', 'success');
    } catch (err) {
        toast('Delete failed: ' + err.message, 'error');
    }
}

function openEditMaterialModal(id) {
    const material = materials.find(m => m.id === id);
    if (!material) { toast('Material not found', 'error'); return; }

    openModal(`Edit Material — ${esc(material.name)}`, `
        <div class="form-group">
            <label>Name</label>
            <input type="text" id="edit-mat-name" value="${esc(material.name)}" />
        </div>
        <div class="form-group">
            <label>Grade / Property Class</label>
            <input type="text" id="edit-mat-grade" value="${esc(material.grade || '')}" />
        </div>
        <div class="form-row">
            <div class="form-group">
                <label>Type</label>
                <select id="edit-mat-type">
                    <option value="steel" ${material.type === 'steel' ? 'selected' : ''}>Carbon Steel</option>
                    <option value="stainless" ${material.type === 'stainless' ? 'selected' : ''}>Stainless Steel</option>
                    <option value="brass" ${material.type === 'brass' ? 'selected' : ''}>Brass</option>
                    <option value="aluminium" ${material.type === 'aluminium' ? 'selected' : ''}>Aluminium</option>
                    <option value="nylon" ${material.type === 'nylon' ? 'selected' : ''}>Nylon</option>
                </select>
            </div>
            <div class="form-group">
                <label>Density (g/cm³)</label>
                <input type="number" id="edit-mat-density" value="${material.density}" step="0.01" min="0.1" />
            </div>
        </div>
        <div class="form-group">
            <label>Rate per kg (₹)</label>
            <input type="number" id="edit-mat-rate" value="${material.rate_per_kg}" step="0.01" min="0" />
        </div>
        <div class="modal-footer" style="padding:14px 0 0;">
            <button class="btn btn-secondary" onclick="closeModal()">Cancel</button>
            <button class="btn btn-primary" onclick="window._saveMaterialEdit(${id})">Save Changes</button>
        </div>
    `);
}

window._saveMaterialEdit = async function(id) {
    const data = {
        name:       document.getElementById('edit-mat-name').value.trim(),
        grade:      document.getElementById('edit-mat-grade').value.trim(),
        type:       document.getElementById('edit-mat-type').value,
        density:    parseFloat(document.getElementById('edit-mat-density').value),
        rate_per_kg: parseFloat(document.getElementById('edit-mat-rate').value),
    };

    if (!data.name || !data.type || isNaN(data.density) || isNaN(data.rate_per_kg)) {
        toast('Please fill in all required fields', 'error');
        return;
    }

    try {
        const updated = await API.patch(`/api/materials/${id}`, data);
        const idx = materials.findIndex(m => m.id === id);
        if (idx >= 0) materials[idx] = updated;
        render();
        closeModal();
        toast('Material updated', 'success');
    } catch (err) {
        toast('Update failed: ' + err.message, 'error');
    }
};

window.openAddMaterialModal = function() {
    openModal('Add Material', `
        <div class="form-group">
            <label>Name</label>
            <input type="text" id="new-mat-name" placeholder="e.g. Carbon Steel" />
        </div>
        <div class="form-group">
            <label>Grade / Property Class</label>
            <input type="text" id="new-mat-grade" placeholder="e.g. 8.8 or SS316 / A4-80" />
        </div>
        <div class="form-row">
            <div class="form-group">
                <label>Type</label>
                <select id="new-mat-type">
                    <option value="steel">Carbon Steel</option>
                    <option value="stainless">Stainless Steel</option>
                    <option value="brass">Brass</option>
                    <option value="aluminium">Aluminium</option>
                    <option value="nylon">Nylon</option>
                </select>
            </div>
            <div class="form-group">
                <label>Density (g/cm³)</label>
                <input type="number" id="new-mat-density" step="0.01" min="0.1" value="7.85" />
            </div>
        </div>
        <div class="form-group">
            <label>Rate per kg (₹)</label>
            <input type="number" id="new-mat-rate" step="0.01" min="0" placeholder="e.g. 65.00" />
        </div>
        <div class="modal-footer" style="padding:14px 0 0;">
            <button class="btn btn-secondary" onclick="closeModal()">Cancel</button>
            <button class="btn btn-primary" onclick="window._saveMaterial()">Add Material</button>
        </div>
    `);

    // Auto-fill density when type changes
    document.getElementById('new-mat-type').addEventListener('change', function() {
        document.getElementById('new-mat-density').value = DEFAULT_DENSITIES[this.value] || '';
    });
}

window._saveMaterial = async function() {
    const data = {
        name:       document.getElementById('new-mat-name').value.trim(),
        grade:      document.getElementById('new-mat-grade').value.trim(),
        type:       document.getElementById('new-mat-type').value,
        density:    parseFloat(document.getElementById('new-mat-density').value),
        rate_per_kg: parseFloat(document.getElementById('new-mat-rate').value),
    };

    if (!data.name || !data.type || isNaN(data.density) || isNaN(data.rate_per_kg)) {
        toast('Please fill in all required fields', 'error');
        return;
    }

    try {
        const created = await API.post('/api/materials', data);
        materials.push(created);
        render();
        closeModal();
        toast('Material added', 'success');
        window.dispatchEvent(new CustomEvent('productDataChanged'));
    } catch (err) {
        toast('Failed to add: ' + err.message, 'error');
    }
};

function esc(str) {
    return String(str ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}

// Register with app router
registerScreen('materials', init);

// Wire add button
document.addEventListener('DOMContentLoaded', () => {
    document.getElementById('btn-add-material')?.addEventListener('click', window.openAddMaterialModal);
});

})();
