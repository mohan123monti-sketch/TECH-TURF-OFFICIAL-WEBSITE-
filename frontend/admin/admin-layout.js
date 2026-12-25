// Admin Layout Logic
const isFile = typeof window !== 'undefined' && window.location.protocol === 'file:';
const defaultAdminApiBase = ((() => { const l = window.location, h = l.hostname; const dev = l.protocol === 'file:' || h === 'localhost' || h === '127.0.0.1' || h.endsWith('.local') || /^(10|192\.168|172\.(1[6-9]|2\d|3[01]))\./.test(h); return !dev || l.port === '5001' ? `${l.origin}/api` : `http://${h || 'localhost'}:5001/api`; })());
// On your own computer only, localStorage.tt_api_base can point the admin at another backend port
// (same setting as the public site's layout.js).
const localApiOverride = ['localhost', '127.0.0.1'].includes(window.location.hostname) ? localStorage.getItem('tt_api_base') : null;
const API_BASE_URL = window.API_BASE_URL || localApiOverride || window.__TECHTURF_API_BASE__ || defaultAdminApiBase;
window.API_BASE_URL = API_BASE_URL;

// Files uploaded in the admin panel are saved as "/uploads/..." and served by the backend.
// When the backend is on another address (site on :3601, API on :5001, or a phone on Wi-Fi),
// point every <img>/<video>/<a>/background that uses such a path at the backend, including
// ones that scripts add to the page later. Same code lives in src/js/core/layout.js.
(function fixUploadUrls() {
    let origin;
    try { origin = new URL(window.API_BASE_URL, location.href).origin; } catch { return; }
    if (!origin || origin === 'null' || origin === location.origin) return;
    const fixPath = (v) => v.startsWith('/uploads/') ? origin + v : v.startsWith('uploads/') ? `${origin}/${v}` : v;
    const fixEl = (el) => {
        for (const a of ['src', 'poster', 'href']) {
            const v = el.getAttribute(a);
            if (v && /^\/?uploads\//.test(v)) el.setAttribute(a, fixPath(v));
        }
        const st = el.getAttribute('style');
        if (st && /url\((['"]?)\/?uploads\//.test(st)) el.setAttribute('style', st.replace(/url\((['"]?)\/?uploads\//g, `url($1${origin}/uploads/`));
    };
    const SEL = '[src^="/uploads/"],[src^="uploads/"],[poster^="/uploads/"],[href^="/uploads/"],[href^="uploads/"],[style*="uploads/"]';
    const scan = (node) => {
        if (node.nodeType !== 1) return;
        fixEl(node);
        node.querySelectorAll(SEL).forEach(fixEl);
    };
    scan(document.documentElement);
    new MutationObserver((list) => {
        for (const m of list) {
            if (m.type === 'attributes') fixEl(m.target);
            else m.addedNodes.forEach(scan);
        }
    }).observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['src', 'poster', 'href', 'style'] });
})();

// --- Toast Notification System (Made global for module scripts) ---
window.showToast = function (message, type = 'info') {
    const toast = document.createElement('div');
    const edgeColors = { success: '#22c55e', error: '#ef4444', info: '#3b82f6' };

    toast.className = 'fixed px-6 py-3 rounded-full iphone-glass shadow-2xl text-white text-sm font-semibold border transition-all duration-300';
    toast.textContent = message;
    // Set here because the built stylesheet has no classes for these, which left the message below the screen.
    Object.assign(toast.style, {
        right: '20px', bottom: '20px', zIndex: '9999', maxWidth: 'calc(100vw - 40px)',
        borderColor: edgeColors[type] || edgeColors.info, opacity: '0', transform: 'translateY(16px)'
    });

    document.body.appendChild(toast);

    // Animate in
    setTimeout(() => {
        toast.style.opacity = '1';
        toast.style.transform = 'translateY(0)';
    }, 10);

    // Animate out and remove
    setTimeout(() => {
        toast.style.opacity = '0';
        toast.style.transform = 'translateY(4px)';
        toast.addEventListener('transitionend', () => toast.remove());
    }, 3000);
}

window.showMessage = (type, message) => window.showToast(message, type); // same order as on the public pages
window.getAuthToken = function () {
    return localStorage.getItem('tt_token') || localStorage.getItem('token');
};

// Make API_BASE_URL global
window.API_BASE_URL = API_BASE_URL;

function parseJwtPayload(jwtToken) {
    if (!jwtToken || jwtToken.split('.').length < 2) return null;
    try {
        const payload = jwtToken.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
        const decoded = atob(payload);
        return JSON.parse(decoded);
    } catch {
        return null;
    }
}

function isPrivilegedAdminRole(role) {
    return ['admin', 'superadmin'].includes(role);
}

// Which admin pages each staff role may open. Keep in step with backend/config/roles.js.
// Admins and super-admins can open every page.
const STAFF_PAGES = {
    content_manager: ['projects.html', 'content.html', 'about-editor.html', 'internships.html', 'careers.html', 'announcements.html', 'launches.html', 'media.html'],
    product_manager: ['products.html', 'enhanced-products.html', 'orders.html', 'media.html'],
    support_agent: ['support.html']
};
const STAFF_HOME = { content_manager: 'projects.html', product_manager: 'products.html', support_agent: 'support.html' };

function canOpenAdminPage(role, page) {
    if (isPrivilegedAdminRole(role)) return true;
    return (STAFF_PAGES[role] || []).includes(page);
}
window.ttAdminRole = null;

function ensureSEO() {
    if (typeof window.applySEO === 'function') {
        window.applySEO();
        return;
    }

    if (!document.querySelector('script[data-seo="true"]')) {
        const script = document.createElement('script');
        script.src = '/src/js/features/seo.js';
        script.defer = true;
        script.dataset.seo = 'true';
        script.onload = () => {
            if (typeof window.applySEO === 'function') {
                window.applySEO();
            }
        };
        document.head.appendChild(script);
    }
}

// --- Auth Check ---
function checkAuth() {
    const token = localStorage.getItem('tt_token');
    if (!token) {
        window.location.href = '/pages/login.html';
        return null;
    }

    const role = parseJwtPayload(token)?.role;
    const page = window.location.pathname.split('/').pop() || 'index.html';
    if (!isPrivilegedAdminRole(role) && !STAFF_PAGES[role]) {
        window.location.href = '/pages/login.html';
        return null;
    }
    if (!canOpenAdminPage(role, page)) {
        // Staff member on a page outside their area: send them to their own section.
        window.location.href = STAFF_HOME[role] || '/pages/login.html';
        return null;
    }
    window.ttAdminRole = role;

    // The token's role can be out of date (role removed, account suspended).
    // Ask the server, which checks the database, and leave if access has changed.
    fetch(`${API_BASE_URL}/auth/me`, { headers: { Authorization: `Bearer ${token}` } })
        .then(async (res) => {
            if (res.status === 401 || res.status === 403) {
                localStorage.removeItem('tt_token');
                window.location.href = '/pages/login.html';
                return;
            }
            const me = await res.json().catch(() => null);
            const current = me && (me.role || (me.user && me.user.role));
            if (current && current !== role) {
                // Role changed since sign-in: sign in again to get a fresh session.
                localStorage.removeItem('tt_token');
                window.location.href = '/pages/login.html';
            }
        })
        .catch(() => { /* offline: the server still enforces permissions on every request */ });

    return token;
}

// --- Sidebar Generation ---
// Grouped by job. Each page shows only to roles allowed to open it (see STAFF_PAGES).
const ADMIN_MENU = [
    { group: 'Overview', items: [
        { name: 'Dashboard', icon: 'layout-dashboard', href: 'dashboard.html', title: 'Dashboard' }
    ] },
    { group: 'Website', items: [
        { name: 'Projects', icon: 'folder-kanban', href: 'projects.html', title: 'Projects' },
        { name: 'Blog & Pages', icon: 'newspaper', href: 'content.html', title: 'Blog & Page Content' },
        { name: 'About Us Page', icon: 'info', href: 'about-editor.html', title: 'About Us Page' },
        { name: 'Internships', icon: 'graduation-cap', href: 'internships.html', title: 'Internship Programmes' },
        { name: 'Careers', icon: 'briefcase', href: 'careers.html', title: 'Job Openings' },
        { name: 'Announcements', icon: 'megaphone', href: 'announcements.html', title: 'Announcements' },
        { name: 'Launches', icon: 'rocket', href: 'launches.html', title: 'Aerospace Launches' },
        { name: 'Media Library', icon: 'image', href: 'media.html', title: 'Media Library' }
    ] },
    { group: 'Shop', items: [
        { name: 'Products', icon: 'package', href: 'products.html', title: 'Products & Inventory' },
        { name: 'Orders', icon: 'shopping-cart', href: 'orders.html', title: 'Orders' }
    ] },
    { group: 'Inbox', items: [
        { name: 'Form Submissions', icon: 'inbox', href: 'support.html', title: 'Form Submissions' }
    ] },
    { group: 'People', items: [
        { name: 'Users & Access', icon: 'shield-check', href: 'users.html', title: 'Users & Access' }
    ] },
    { group: 'More tools', collapsible: true, items: [
        { name: 'Advanced Analytics', icon: 'bar-chart-3', href: 'advanced-analytics.html', title: 'Advanced Analytics' },
        { name: 'Reports', icon: 'file-text', href: 'reports.html', title: 'Reports' },
        { name: 'Product Catalogue (advanced)', icon: 'package-2', href: 'enhanced-products.html', title: 'Product Catalogue (advanced)' },
        { name: 'Branches', icon: 'building-2', href: 'branches.html', title: 'Branches' },
        { name: 'User Groups', icon: 'users-2', href: 'user-groups.html', title: 'User Groups' },
        { name: 'Ops Center', icon: 'server-cog', href: 'ops-center.html', title: 'Operations Center' },
        { name: 'Master Admin', icon: 'layout-grid', href: 'master-admin.html', title: 'Master Admin' },
        { name: 'System Settings', icon: 'settings', href: 'system-settings.html', title: 'System Settings' }
    ] }
];

const ROLE_LABELS = {
    superadmin: 'Super admin', admin: 'Admin', content_manager: 'Content manager',
    product_manager: 'Product manager', support_agent: 'Support agent'
};

function renderSidebar() {
    const sidebar = document.getElementById('sidebar-container');
    if (!sidebar) return;

    const role = window.ttAdminRole;
    const currentPath = window.location.pathname.split('/').pop();
    const visible = (item) => item.isCRM ? isPrivilegedAdminRole(role) : canOpenAdminPage(role, item.href);
    const moreOpen = localStorage.getItem('tt_admin_more_open') === '1'
        || ADMIN_MENU.some(g => g.collapsible && g.items.some(i => i.href === currentPath));

    const link = (item) => {
        const active = currentPath === item.href;
        const cls = `tt-side-link text-left ${active ? 'is-active' : ''}`;
        const inner = `<i data-lucide="${item.icon}"></i><span>${item.name}</span>`;
        return item.isCRM
            ? `<button type="button" onclick="openCRMFromSidebar()" class="${cls}">${inner}</button>`
            : `<a href="${item.href}" class="${cls}" ${active ? 'aria-current="page"' : ''}>${inner}</a>`;
    };

    const groups = ADMIN_MENU.map(g => {
        const items = g.items.filter(visible);
        if (!items.length) return '';
        if (g.collapsible) {
            return `<details class="tt-admin-more tt-side-group" ${moreOpen ? 'open' : ''}>
                <summary class="tt-side-heading cursor-pointer select-none flex items-center justify-between">${g.group}<i data-lucide="chevron-down" class="w-3 h-3"></i></summary>
                <div class="space-y-0.5">${items.map(link).join('')}</div>
            </details>`;
        }
        return `<div class="tt-side-group">
            <p class="tt-side-heading">${g.group}</p>
            <div class="space-y-0.5">${items.map(link).join('')}</div>
        </div>`;
    }).join('');

    sidebar.innerHTML = `
        <a href="${isPrivilegedAdminRole(role) ? 'dashboard.html' : (STAFF_HOME[role] || 'dashboard.html')}" class="tt-side-brand">
            <img src="/assets/logos/tech-turf-sm.webp" alt="" width="40" height="40">
            <span>
                <span class="tt-side-brand-name block">Tech Turf</span>
                <span class="tt-side-brand-tag">Admin</span>
            </span>
        </a>
        <nav class="flex-1 px-3 pb-4 overflow-y-auto custom-scrollbar" aria-label="Admin">${groups}</nav>
        <div class="tt-side-foot">
            <a href="/index.html" target="_blank" rel="noopener" class="tt-admin-btn-secondary w-full !py-2">
                <i data-lucide="external-link" class="w-4 h-4"></i> View website
            </a>
            <button id="logout-button" type="button" class="tt-admin-btn-secondary tt-admin-btn-danger w-full !py-2">
                <i data-lucide="log-out" class="w-4 h-4"></i> Log out
            </button>
        </div>
    `;

    const more = sidebar.querySelector('.tt-admin-more');
    if (more) more.addEventListener('toggle', () => localStorage.setItem('tt_admin_more_open', more.open ? '1' : '0'));

    if (window.lucide) lucide.createIcons();

    document.getElementById('logout-button').addEventListener('click', () => {
        localStorage.removeItem('tt_token');
        localStorage.removeItem('tt_user');
        window.location.href = '/pages/login.html';
    });
}

// --- Topbar Generation ---
function renderTopbar() {
    const topbar = document.getElementById('topbar-container');
    if (!topbar) return;

    const currentPath = window.location.pathname.split('/').pop();
    const group = ADMIN_MENU.find(g => g.items.some(i => i.href === currentPath));
    const item = group?.items.find(i => i.href === currentPath);
    const title = item?.title || 'Admin';
    let user = {};
    try { user = JSON.parse(localStorage.getItem('tt_user') || '{}') || {}; } catch { user = {}; }
    const name = user.name || user.email || ROLE_LABELS[window.ttAdminRole] || 'Admin';
    const initials = String(name).split(/[\s@.]+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('') || 'AD';

    topbar.innerHTML = `
        <div class="flex items-center gap-3 min-w-0">
            <button type="button" id="tt-admin-menu-btn" class="md:hidden tt-admin-icon-btn" aria-label="Open menu">
                <i data-lucide="menu" class="w-5 h-5"></i>
            </button>
            <div class="min-w-0 leading-tight">
                <p class="tt-top-crumb hidden sm:block">Admin${group && group.group !== 'Overview' ? ` · ${group.group}` : ''}</p>
                <h2 class="text-white truncate" id="page-title">${title}</h2>
            </div>
        </div>
        <div class="flex items-center gap-3">
            <div class="hidden sm:block text-right leading-tight">
                <p class="text-sm font-bold text-white">${ttAdmin.esc(name)}</p>
                <p class="text-[11px] text-white/45">${ROLE_LABELS[window.ttAdminRole] || ''}</p>
            </div>
            <div class="tt-top-avatar">${ttAdmin.esc(initials)}</div>
        </div>
    `;

    // Small screens: the sidebar is hidden, so the menu button slides it in over the page.
    const btn = document.getElementById('tt-admin-menu-btn');
    const sidebar = document.getElementById('sidebar-container');
    if (btn && sidebar) {
        const setOpen = (open) => {
            sidebar.classList.toggle('tt-admin-sidebar-open', open);
            sidebar.classList.toggle('hidden', !open);
            sidebar.classList.toggle('flex', open);
        };
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            setOpen(!sidebar.classList.contains('tt-admin-sidebar-open'));
        });
        // Tap outside the menu or press Escape to close it.
        document.addEventListener('click', (e) => {
            if (sidebar.classList.contains('tt-admin-sidebar-open') && !sidebar.contains(e.target)) setOpen(false);
        });
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && sidebar.classList.contains('tt-admin-sidebar-open')) setOpen(false);
        });
    }

    if (window.lucide) lucide.createIcons();
}

// --- Shared helpers for admin pages ---
window.ttAdmin = {
    esc(value) {
        return String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    },
    // fetch() against the API with the admin token. Throws an Error with the server's message on failure.
    async api(path, { method = 'GET', body, raw = false } = {}) {
        const headers = { Authorization: `Bearer ${window.getAuthToken()}` };
        if (body !== undefined && !(body instanceof FormData)) headers['Content-Type'] = 'application/json';
        const res = await fetch(`${API_BASE_URL}${path}`, {
            method, headers,
            body: body === undefined ? undefined : (body instanceof FormData ? body : JSON.stringify(body))
        });
        if (res.status === 401) {
            localStorage.removeItem('tt_token');
            window.location.href = '/pages/login.html';
            throw new Error('Your session has ended. Please log in again.');
        }
        if (raw) return res;
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.message || `Request failed (${res.status})`);
        return data;
    },
    // Upload image files; resolves to their URLs.
    async upload(files) {
        const form = new FormData();
        [...files].forEach(f => form.append('files', f));
        const data = await ttAdmin.api('/upload/multi', { method: 'POST', body: form });
        return data.imageUrls || [];
    },
    date(value, withTime = false) {
        if (!value) return '';
        const d = new Date(String(value).includes('T') || String(value).endsWith('Z') ? value : `${String(value).replace(' ', 'T')}Z`);
        if (Number.isNaN(d.getTime())) return String(value);
        return d.toLocaleString(undefined, withTime
            ? { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }
            : { day: 'numeric', month: 'short', year: 'numeric' });
    },
    // Download rows as a CSV file that opens in Excel / Google Sheets.
    downloadCsv(filename, columns, rows) {
        const cell = (v) => {
            let text = String(v ?? '');
            if (/^[=+\-@]/.test(text)) text = `'${text}`; // stop spreadsheet formulas
            return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
        };
        const lines = [columns.map(c => cell(c.label)).join(','), ...rows.map(r => columns.map(c => cell(c.value(r))).join(','))];
        const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
        const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: filename });
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    }
};

// --- Core Initialization ---
document.addEventListener('DOMContentLoaded', () => {
    if (checkAuth()) {
        renderSidebar();
        renderTopbar();
    }

    ensureSEO();
});