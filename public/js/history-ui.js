/**
 * history-ui.js — Calculation History screen
 */

(function() {

let searchTimer  = null;
let currentDetail = null;
let allRows = [];

async function init() {
    loadHistory();
}

async function loadHistory(search = '') {
    const container = document.getElementById('history-table-container');
    container.innerHTML = '<div class="loading">Loading…</div>';

    try {
        allRows = await API.get(`/api/quotations/history?limit=200&search=${encodeURIComponent(search)}`);
        if (!allRows.length) {
            container.innerHTML = search
                ? '<div class="empty-state">No results for that search term.</div>'
                : '<div class="empty-state">No calculations saved yet.<br/><a href="#" onclick="navigateTo(\'calculator\')">Start a calculation →</a></div>';
            return;
        }
        renderTable(allRows, container);
    } catch (err) {
        container.innerHTML = `<div class="empty-state text-error">${err.message}</div>`;
    }
}

function renderTable(rows, container) {
    const sym = code => ({ EUR: '€', USD: '$', GBP: '£' }[code] || code);
    const incoTermColor = t => ({ EXW:'badge-blue', FOB:'badge-green', CIF:'badge-gold', DAP:'badge-yellow', DDP:'badge-red' }[t] || 'badge-blue');

    container.innerHTML = `
        <table class="data-table">
            <thead>
                <tr>
                    <th>Date</th>
                    <th>Product</th>
                    <th>Qty</th>
                    <th>Material</th>
                    <th>Finish</th>
                    <th>Terms</th>
                    <th>Price / pc</th>
                    <th>Notes</th>
                    <th style="width:40px;"></th>
                </tr>
            </thead>
            <tbody>
                ${rows.map(r => `
                    <tr class="history-row" data-id="${r.id}">
                        <td class="text-sm text-muted">${fmt.date(r.timestamp)}</td>
                        <td><strong>${esc(r.product_description || '—')}</strong></td>
                        <td class="mono text-sm">${Number(r.quantity).toLocaleString('en-IN')}</td>
                        <td class="text-sm">${esc(r.material || '—')}</td>
                        <td class="text-sm text-muted">${esc(r.finish || '—')}</td>
                        <td>
                            <span class="badge ${incoTermColor(r.incoterm)}">${r.incoterm || '—'}</span>
                            ${r.destination ? `<span class="text-xs text-muted" style="margin-left:4px;">${r.destination}</span>` : ''}
                        </td>
                        <td class="mono text-accent"><strong>${sym(r.currency)}${Number(r.final_price_per_pc).toFixed(4)}</strong></td>
                        <td class="text-sm text-muted" style="max-width:120px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${esc(r.notes || '')}</td>
                        <td>
                            <button class="btn btn-sm btn-danger btn-del-hist" data-id="${r.id}" title="Delete">✕</button>
                        </td>
                    </tr>
                `).join('')}
            </tbody>
        </table>
        <div style="padding:10px 14px; border-top:1px solid var(--border); font-size:11.5px; color:var(--text-muted);">
            ${rows.length} record${rows.length !== 1 ? 's' : ''}
        </div>
    `;

    container.querySelectorAll('.history-row').forEach(row => {
        row.addEventListener('click', e => {
            if (e.target.closest('.btn-del-hist')) return;
            viewDetail(Number(row.dataset.id));
        });
    });

    container.querySelectorAll('.btn-del-hist').forEach(btn => {
        btn.addEventListener('click', e => {
            e.stopPropagation();
            deleteRecord(Number(btn.dataset.id));
        });
    });
}

async function viewDetail(id) {
    const detail = document.getElementById('history-detail');
    detail.classList.remove('hidden');
    detail.innerHTML = '<div class="loading">Loading breakdown…</div>';
    detail.scrollIntoView({ behavior: 'smooth', block: 'nearest' });

    try {
        const row = await API.get(`/api/quotations/history/${id}`);
        currentDetail = row;
        renderDetail(row, detail);
    } catch (err) {
        detail.innerHTML = `<div class="empty-state text-error">${err.message}</div>`;
    }
}

function renderDetail(row, container) {
    const b   = row.cost_breakdown;
    const sym = { EUR: '€', USD: '$', GBP: '£' }[row.currency] || row.currency;

    if (!b) {
        container.innerHTML = '<div class="empty-state text-muted">No breakdown data available for this record.</div>';
        return;
    }

    const safe = x => (x !== undefined && x !== null) ? x : '—';

    container.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:16px; gap:16px; flex-wrap:wrap;">
            <div>
                <h2 style="font-size:16px; font-weight:700; letter-spacing:-0.02em;">${esc(row.product_description)}</h2>
                <div class="text-muted text-sm" style="margin-top:3px;">
                    ${fmt.datetime(row.timestamp)}
                    &nbsp;·&nbsp;
                    ${Number(row.quantity).toLocaleString('en-IN')} pcs
                    &nbsp;·&nbsp;
                    ${row.incoterm} ${row.destination || ''}
                </div>
            </div>
            <div style="display:flex; gap:8px; align-items:center; flex-shrink:0;">
                <div style="font-family:var(--font-mono); font-size:20px; font-weight:700; color:var(--accent);">
                    ${sym}${Number(row.final_price_per_pc).toFixed(4)}
                    <span class="text-muted" style="font-size:12px; font-weight:400;"> /pc</span>
                </div>
                <button class="btn btn-primary btn-sm" onclick="window._reloadCalc()">Re-Calculate →</button>
                <button class="btn btn-secondary btn-sm" onclick="document.getElementById('history-detail').classList.add('hidden')">✕ Close</button>
            </div>
        </div>

        <div class="history-detail-breakdown">
            ${detailCard('Weight', `${safe(b.step1_weight?.weightKg?.toFixed(6))} kg`, `Vol: ${safe(b.step1_weight?.volumeCm3?.toFixed(4))} cm³ · Density: ${safe(b.step1_weight?.density)} g/cm³`)}
            ${detailCard('Raw Material', fmt.inr(safe(b.step2_rawMaterial?.costPerPc_inr)), `₹${safe(b.step2_rawMaterial?.ratePerKg)}/kg · scrap: ${safe(b.step2_rawMaterial?.wastePct)}`)}
            ${detailCard('Process', fmt.inr(safe(b.step3_process?.costPerPc_inr)), safe(b.step3_process?.primaryProcess))}
            ${detailCard('Heat Treatment', b.step4_heatTreatment?.required ? fmt.inr(b.step4_heatTreatment.costPerPc_inr) : 'Not required', '')}
            ${detailCard('Surface Treatment', fmt.inr(safe(b.step5_plating?.costPerPc_inr)), safe(b.step5_plating?.platingName))}
            ${detailCard('Packaging', fmt.inr(safe(b.step7_packaging?.costPerPc_inr)), safe(b.step7_packaging?.packagingType))}
            ${detailCard('Mfg Subtotal', fmt.inr(safe(b.step8_mfgSubtotal?.costPerPc_inr)), 'Steps 2–7 combined')}
            ${detailCard(`Mfg Margin (${safe(b.step9_mfgMargin?.marginPct)}%)`, fmt.inr(safe(b.step9_mfgMargin?.marginPerPc_inr)), `Mfg price: ${fmt.inr(safe(b.step9_mfgMargin?.mfgPricePerPc_inr))}`)}
            ${detailCard('India Costs', fmt.inr(safe(b.step10_indiaCosts?.totalIndiaCost_inr)), `Before export: ${fmt.inr(safe(b.step10_indiaCosts?.priceBeforeExport_inr))}`)}
            ${detailCard(`Export (${safe(b.step11_exportCosts?.incoterm)})`, fmt.inr(safe(b.step11_exportCosts?.totalExportCost_inr)), `${safe(b.step11_exportCosts?.destination)} · ${safe(b.step11_exportCosts?.freightMode)}`)}
            ${detailCard('Currency', `1 ${row.currency} = ₹${safe(b.step12_currency?.effectiveRate)}`, `Market: ₹${safe(b.step12_currency?.rateVsInr)} · Buffer: ${safe(b.step12_currency?.bufferPct)}%`)}
            ${detailCard(`Astratech Margin (${safe(b.step13_margin?.marginPct)}%)`, `${sym}${Number(b.step13_margin?.marginAmount || 0).toFixed(4)}`, 'Applied on post-conversion price')}
        </div>

        ${row.notes ? `<div class="text-muted text-sm" style="margin-top:14px; padding-top:12px; border-top:1px solid var(--border);">📝 Note: ${esc(row.notes)}</div>` : ''}
    `;
}

function detailCard(title, value, sub) {
    return `
        <div class="detail-step">
            <div class="detail-step-title">${esc(title)}</div>
            <div class="detail-step-value">${value}</div>
            ${sub ? `<div class="text-muted text-xs" style="margin-top:3px;">${esc(sub)}</div>` : ''}
        </div>`;
}

window._reloadCalc = function() {
    if (!currentDetail) return;
    const inputs = currentDetail.saved_input;
    if (!inputs) {
        toast('Input data not available for this record', 'error');
        return;
    }
    toast('Loading into Calculator with current rates…', 'info');
    document.getElementById('history-detail').classList.add('hidden');
    if (typeof loadCalculatorInputs === 'function') {
        loadCalculatorInputs(inputs);
    } else {
        navigateTo('calculator');
    }
};

async function deleteRecord(id) {
    if (!confirm('Delete this calculation from history?')) return;
    try {
        await API.del(`/api/quotations/history/${id}`);
        toast('Record deleted', 'success');
        document.getElementById('history-detail').classList.add('hidden');
        loadHistory(document.getElementById('history-search').value);
    } catch (err) {
        toast('Delete failed: ' + err.message, 'error');
    }
}

// ── CSV Export ────────────────────────────────────────────────────────────

window._exportCSV = function() {
    if (!allRows.length) { toast('No data to export', 'error'); return; }
    const headers = ['Date','Product','Quantity','Material','Finish','Incoterm','Destination','Currency','Price/pc','Notes'];
    const rows = allRows.map(r => [
        fmt.date(r.timestamp),
        r.product_description,
        r.quantity,
        r.material,
        r.finish,
        r.incoterm,
        r.destination || '',
        r.currency,
        Number(r.final_price_per_pc).toFixed(4),
        r.notes || '',
    ].map(v => `"${String(v).replace(/"/g,'""')}"`).join(','));

    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement('a');
    a.href = url;
    a.download = `astratech_history_${new Date().toISOString().slice(0,10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast(`Exported ${allRows.length} records as CSV`, 'success');
};

// ── Dashboard recent ──────────────────────────────────────────────────────

window.renderDashboardRecent = function(rows) {
    const container = document.getElementById('dashboard-recent');
    if (!container) return;
    if (!rows.length) {
        container.innerHTML = '<div class="empty-state" style="padding:24px;">No calculations yet.<br/><a href="#" onclick="navigateTo(\'calculator\')">Start one →</a></div>';
        return;
    }
    const sym = code => ({ EUR: '€', USD: '$', GBP: '£' }[code] || code);
    container.innerHTML = `
        <table class="data-table">
            <thead><tr><th>Date</th><th>Product</th><th>Qty</th><th>Terms</th><th>Price / pc</th></tr></thead>
            <tbody>
                ${rows.map(r => `
                    <tr style="cursor:pointer;" onclick="navigateTo('history')">
                        <td class="text-sm text-muted">${fmt.date(r.timestamp)}</td>
                        <td class="text-sm">${esc(r.product_description || '—')}</td>
                        <td class="mono text-sm">${Number(r.quantity).toLocaleString('en-IN')}</td>
                        <td><span class="badge badge-gold" style="font-size:10px;">${r.incoterm}</span>${r.destination ? ' <span class="text-xs text-muted">'+r.destination+'</span>' : ''}</td>
                        <td class="mono text-accent" style="font-weight:600;">${sym(r.currency)}${Number(r.final_price_per_pc).toFixed(4)}</td>
                    </tr>`).join('')}
            </tbody>
        </table>`;
};

function esc(str) {
    return String(str ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}

// Search
document.addEventListener('DOMContentLoaded', () => {
    document.getElementById('history-search')?.addEventListener('input', function() {
        clearTimeout(searchTimer);
        searchTimer = setTimeout(() => loadHistory(this.value), 320);
    });
});

registerScreen('history', init);

})();
