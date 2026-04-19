/**
 * app.js — Core SPA logic for Astratech Pricing Tool
 */

// ── API client ─────────────────────────────────────────────────────────────

window.API = {
    async get(path) {
        const res = await fetch(path);
        if (!res.ok) { const e = await res.json().catch(() => ({})); throw new Error(e.error || res.statusText); }
        return res.json();
    },
    async post(path, body) {
        const res = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
        if (!res.ok) { const e = await res.json().catch(() => ({})); throw new Error(e.error || res.statusText); }
        return res.json();
    },
    async patch(path, body) {
        const res = await fetch(path, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
        if (!res.ok) { const e = await res.json().catch(() => ({})); throw new Error(e.error || res.statusText); }
        return res.json();
    },
    async del(path) {
        const res = await fetch(path, { method: 'DELETE' });
        if (!res.ok) { const e = await res.json().catch(() => ({})); throw new Error(e.error || res.statusText); }
        return res.json();
    },
};

// ── Formatting helpers ──────────────────────────────────────────────────────

window.fmt = {
    inr(v) {
        const n = Number(v);
        if (isNaN(n)) return '₹—';
        return '₹' + n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
    },
    currency(v, code) {
        const sym = { EUR: '€', USD: '$', GBP: '£' }[code] || code;
        return sym + Number(v).toFixed(4);
    },
    num(v, dp = 2) {
        return Number(v).toLocaleString('en-IN', { minimumFractionDigits: dp, maximumFractionDigits: dp });
    },
    date(str) {
        if (!str) return '—';
        const d = new Date(str.replace(' ', 'T') + (str.includes('T') ? '' : 'Z'));
        return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
    },
    datetime(str) {
        if (!str) return '—';
        const d = new Date(str.replace(' ', 'T') + (str.includes('T') ? '' : 'Z'));
        return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
             + ' ' + d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
    },
    daysAgo(str) {
        if (!str) return '—';
        const d = new Date(str.replace(' ', 'T') + (str.includes('T') ? '' : 'Z'));
        const days = Math.floor((Date.now() - d.getTime()) / 86400000);
        if (days === 0) return 'Today';
        if (days === 1) return 'Yesterday';
        return `${days}d ago`;
    },
    freshnessBadge(str) {
        if (!str) return '<span class="badge badge-red">Never</span>';
        const d = new Date(str.replace(' ', 'T') + (str.includes('T') ? '' : 'Z'));
        const days = Math.floor((Date.now() - d.getTime()) / 86400000);
        if (days <= 7)  return `<span class="badge badge-green">${days === 0 ? 'Today' : days + 'd ago'}</span>`;
        if (days <= 14) return `<span class="badge badge-yellow">${days}d ago</span>`;
        return `<span class="badge badge-red">${days}d ago</span>`;
    },
    pct(v) { return Number(v).toFixed(1) + '%'; },
};

// ── Toast notifications ─────────────────────────────────────────────────────

window.toast = function(msg, type = 'info') {
    const icons = { success: '✓', error: '✕', info: 'ℹ' };
    const container = document.getElementById('toast-container');
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.innerHTML = `<span class="toast-icon">${icons[type] || icons.info}</span><span class="toast-msg">${msg}</span>`;
    container.appendChild(el);
    setTimeout(() => {
        el.style.animation = 'slideOut 0.28s ease forwards';
        setTimeout(() => el.remove(), 280);
    }, 3200);
};

// ── Modal ───────────────────────────────────────────────────────────────────

window.openModal = function(title, bodyHtml) {
    document.getElementById('modal-title').textContent = title;
    document.getElementById('modal-body').innerHTML = bodyHtml;
    document.getElementById('modal-overlay').classList.remove('hidden');
};

window.closeModal = function(e) {
    if (e && e.target !== document.getElementById('modal-overlay')) return;
    document.getElementById('modal-overlay').classList.add('hidden');
};

// ── Combobox class ──────────────────────────────────────────────────────────

class Combobox {
    constructor(containerId, options = {}) {
        this.container = document.getElementById(containerId);
        if (!this.container) throw new Error(`Container #${containerId} not found`);
        this.options = options || {};
        this.allItems = this.options.items || [];
        this.recentItems = [];
        this.value = null;
        this.isOpen = false;
        this.selectedIndex = -1;
        this.allowCustom = this.options.allowCustom !== false;
        this.render();
        this.attachListeners();
    }

    render() {
        this.container.innerHTML = `
            <div class="cmb-input-wrap">
                <input type="text" class="cmb-input" placeholder="${this.options.placeholder || 'Type to search…'}" />
                <span class="cmb-chevron">▾</span>
                <div class="cmb-dropdown hidden">
                    <div class="cmb-list"></div>
                </div>
            </div>
        `;
        this.input = this.container.querySelector('.cmb-input');
        this.chevron = this.container.querySelector('.cmb-chevron');
        this.dropdown = this.container.querySelector('.cmb-dropdown');
        this.list = this.container.querySelector('.cmb-list');
    }

    attachListeners() {
        this.input.addEventListener('focus', () => {
            this.input.select();
            this.open();
        });
        this.input.addEventListener('click', (e) => {
            if (!this.isOpen) {
                this.open();
            }
        });
        this.chevron.addEventListener('click', (e) => {
            if (this.isOpen) {
                this.close();
            } else {
                this.open();
                this.input.focus();
            }
        });
        this.input.addEventListener('input', () => {
            this.updateList();
            this.open();
        });
        this.input.addEventListener('keydown', e => this.handleKeydown(e));
        document.addEventListener('click', e => this.handleOutsideClick(e));
    }

    open() {
        if (!this.isOpen) {
            this.isOpen = true;
            this.dropdown.classList.remove('hidden');
            this.updateList();
        }
    }

    close() {
        this.isOpen = false;
        this.dropdown.classList.add('hidden');
        this.selectedIndex = -1;
    }

    handleOutsideClick(e) {
        if (!this.container.contains(e.target)) this.close();
    }

    handleKeydown(e) {
        if (!this.isOpen && e.key !== 'ArrowDown') return;

        const items = this.list.querySelectorAll('.cmb-item');

        if (e.key === 'ArrowDown') {
            e.preventDefault();
            if (!this.isOpen) this.open();
            else {
                this.selectedIndex = Math.min(this.selectedIndex + 1, items.length - 1);
                this.highlightItem();
            }
        } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            this.selectedIndex = Math.max(this.selectedIndex - 1, -1);
            this.highlightItem();
        } else if (e.key === 'Enter') {
            e.preventDefault();
            if (this.selectedIndex >= 0) {
                const item = items[this.selectedIndex];
                this.selectItem(item.dataset.value, item.textContent.trim());
            } else if (this.allowCustom && this.input.value.trim()) {
                this.setValue(this.input.value.trim());
                this.close();
            }
        } else if (e.key === 'Escape') {
            e.preventDefault();
            this.close();
        }
    }

    updateList() {
        const query = this.input.value.toLowerCase().trim();
        const isExactMatch = this.allItems.some(item => item.toLowerCase() === query);
        const itemsToShow = (query && !isExactMatch)
            ? this.allItems.filter(item => item.toLowerCase().includes(query))
            : this.allItems;

        let html = '';

        if (itemsToShow.length > 0) {
            for (const item of itemsToShow) {
                html += `<div class="cmb-item" data-value="${esc(item)}">${esc(item)}</div>`;
            }
        }

        // Show "Add new" option
        if (this.allowCustom && query && !this.allItems.includes(query)) {
            html += `<div class="cmb-item cmb-add-new" data-value="${esc(query)}">+ Add "${esc(query)}"</div>`;
        }

        if (!html) {
            html = '<div class="cmb-empty">No matches</div>';
        }

        this.list.innerHTML = html;
        this.selectedIndex = -1;

        // Wire items
        this.list.querySelectorAll('.cmb-item').forEach((item, idx) => {
            item.addEventListener('click', () => {
                this.selectItem(item.dataset.value, item.textContent.trim());
            });
            if (item.classList.contains('cmb-item') && !item.classList.contains('cmb-empty')) {
                item.addEventListener('mouseenter', () => {
                    this.selectedIndex = Array.from(this.list.querySelectorAll('.cmb-item')).indexOf(item);
                    this.highlightItem();
                });
            }
        });
    }

    highlightItem() {
        this.list.querySelectorAll('.cmb-item').forEach(item => item.classList.remove('active'));
        const items = Array.from(this.list.querySelectorAll('.cmb-item'));
        if (items[this.selectedIndex]) {
            items[this.selectedIndex].classList.add('active');
            items[this.selectedIndex].scrollIntoView({ block: 'nearest' });
        }
    }

    selectItem(value, label) {
        this.setValue(value);
        this.input.value = label;

        this.close();
        this.input.focus();

        // Trigger change event
        this.container.dispatchEvent(new CustomEvent('change', { detail: { value } }));
    }

    getValue() {
        return this.value;
    }

    setValue(val) {
        this.value = val || '';
        // Show matching label from allItems, or the raw value if custom
        const matching = this.allItems.find(item => item === val);
        this.input.value = matching || val || '';
    }

    setItems(items) {
        this.allItems = items || [];
        if (this.isOpen) this.updateList();
    }
}

window.Combobox = Combobox;

// Helper to HTML-escape strings
function esc(str) {
    return String(str ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}

// ── Navigation ──────────────────────────────────────────────────────────────

const screenLoaders = {};

window.navigateTo = function(screen) {
    document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
    document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));

    const section = document.getElementById(`screen-${screen}`);
    if (section) section.classList.add('active');

    const navLink = document.querySelector(`.nav-item[data-screen="${screen}"]`);
    if (navLink) navLink.classList.add('active');

    if (screenLoaders[screen]) screenLoaders[screen]();
};

window.registerScreen = function(screen, loader) {
    screenLoaders[screen] = loader;
};

// ── Dashboard ────────────────────────────────────────────────────────────────

async function loadDashboard() {
    try {
        const [stats, rates] = await Promise.all([
            API.get('/api/quotations/stats'),
            API.get('/api/settings/currency'),
        ]);

        document.getElementById('stat-month').textContent  = stats.this_month ?? 0;
        document.getElementById('stat-total').textContent  = stats.total_all_time ?? 0;
        document.getElementById('stat-last-calc').textContent =
            stats.last_calculation_at ? fmt.daysAgo(stats.last_calculation_at) : 'Never';
        document.getElementById('stat-mat-update').textContent =
            stats.last_material_update ? fmt.daysAgo(stats.last_material_update) : '—';

        if (typeof renderDashboardRecent === 'function') {
            renderDashboardRecent(stats.recent || []);
        }

        // Render currency rates panel
        const ratesEl = document.getElementById('dashboard-rates');
        if (ratesEl && rates) {
            const flags = { EUR: '🇪🇺', USD: '🇺🇸', GBP: '🇬🇧' };
            ratesEl.innerHTML = rates.map(r => {
                const eff = (r.rate_vs_inr * (1 - r.buffer_percentage / 100)).toFixed(2);
                return `
                    <div class="rate-item">
                        <span class="rate-code">${flags[r.currency_code] || ''} ${r.currency_code}</span>
                        <div>
                            <div class="rate-value">₹${Number(r.rate_vs_inr).toFixed(2)}</div>
                            <div class="rate-buffer">Eff: ₹${eff} (buf ${r.buffer_percentage}%)</div>
                        </div>
                        <div>${fmt.freshnessBadge(r.last_updated)}</div>
                    </div>`;
            }).join('');
        }
    } catch (err) {
        console.error('Dashboard load error:', err);
    }
}

registerScreen('dashboard', loadDashboard);

// ── Server status check ─────────────────────────────────────────────────────

async function checkServerStatus() {
    const dot  = document.getElementById('status-dot');
    const text = document.getElementById('status-text');
    try {
        await fetch('/api/quotations/stats');
        dot.className  = 'status-dot online';
        text.textContent = 'Connected';
    } catch {
        dot.className  = 'status-dot offline';
        text.textContent = 'Offline';
    }
}

// ── Init ────────────────────────────────────────────────────────────────────

document.addEventListener('DOMContentLoaded', () => {
    // Wire sidebar nav
    document.querySelectorAll('.nav-item[data-screen]').forEach(link => {
        link.addEventListener('click', e => {
            e.preventDefault();
            navigateTo(link.dataset.screen);
        });
    });

    // Start on dashboard
    navigateTo('dashboard');

    // Server status
    checkServerStatus();
    setInterval(checkServerStatus, 30000);
});
