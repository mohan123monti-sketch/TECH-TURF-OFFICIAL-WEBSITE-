// Users & Access: roles, suspensions and new team accounts. The server re-checks every change
// (backend/config/roles.js), so the limits shown here are for clarity, not security.
(function () {
    const $ = (sel) => document.querySelector(sel);
    const esc = (v) => window.ttAdmin.esc(v);

    const ROLES = {
        superadmin: { label: 'Super admin', can: 'Everything, including managing admins.' },
        admin: { label: 'Admin', can: 'Everything except managing other admins.' },
        content_manager: { label: 'Content manager', can: 'Projects, blog, internships, careers, announcements, media.' },
        product_manager: { label: 'Product manager', can: 'Products, orders, promo codes, media.' },
        support_agent: { label: 'Support agent', can: 'Form submissions and newsletter list.' },
        user: { label: 'Customer', can: 'No admin access.' }
    };
    const STAFF = ['superadmin', 'admin', 'content_manager', 'product_manager', 'support_agent'];
    const BLOCKED = ['suspended', 'banned', 'inactive', 'disabled'];

    let users = [];
    const me = (() => {
        try { return JSON.parse(atob(window.getAuthToken().split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))); } catch { return {}; }
    })();
    const iAmSuper = () => window.ttAdminRole === 'superadmin';
    const isBlocked = (u) => BLOCKED.includes(String(u.account_status || 'active').toLowerCase());
    // Roles this person may hand out: only a super admin can grant admin rights.
    const grantable = () => Object.keys(ROLES).filter(r => iAmSuper() || !['admin', 'superadmin'].includes(r));
    // Can I change this account at all?
    const canManage = (u) => String(u.id) !== String(me.id) && (iAmSuper() || !['admin', 'superadmin'].includes(u.role));

    async function load() {
        try {
            users = await ttAdmin.api('/admin/users/enhanced');
            render();
        } catch (error) {
            $('#u-body').innerHTML = `<tr><td colspan="6" class="text-center text-red-300 py-10">${esc(error.message)}</td></tr>`;
        }
    }

    function renderRoleCards() {
        $('#u-roles').innerHTML = STAFF.map(r => {
            const n = users.filter(u => u.role === r).length;
            return `<div class="tt-admin-card px-4 py-3">
                <div class="flex items-center justify-between"><p class="text-sm font-bold text-white">${ROLES[r].label}</p><span class="text-xs text-gray-400">${n}</span></div>
                <p class="text-xs text-gray-500 mt-1 leading-snug">${ROLES[r].can}</p>
            </div>`;
        }).join('');
    }

    function render() {
        renderRoleCards();
        const q = $('#u-search').value.trim().toLowerCase();
        const f = $('#u-filter').value;
        const rows = users.filter(u =>
            (!q || `${u.name} ${u.email}`.toLowerCase().includes(q)) &&
            (f === 'all' || (f === 'staff' && STAFF.includes(u.role)) || (f === 'user' && !STAFF.includes(u.role)) || (f === 'suspended' && isBlocked(u))))
            .sort((a, b) => (STAFF.indexOf(a.role) + 1 || 99) - (STAFF.indexOf(b.role) + 1 || 99) || String(a.name).localeCompare(String(b.name)));

        $('#u-body').innerHTML = rows.length ? rows.map(u => {
            const manage = canManage(u);
            const roleKey = ROLES[u.role] ? u.role : 'user';
            const options = [...new Set([roleKey, ...grantable()])]
                .map(r => `<option value="${r}" ${r === roleKey ? 'selected' : ''}>${ROLES[r].label}</option>`).join('');
            const blocked = isBlocked(u);
            return `<tr data-id="${u.id}">
                <td class="max-w-[18rem]">
                    <p class="font-bold text-white truncate">${esc(u.name || '—')}${String(u.id) === String(me.id) ? ' <span class="tt-admin-chip">You</span>' : ''}</p>
                    <p class="text-xs text-gray-500 truncate">${esc(u.email)}</p>
                </td>
                <td>${manage
                    ? `<select class="tt-admin-input !py-1.5 !w-44 text-sm" data-role aria-label="Role for ${esc(u.email)}">${options}</select>`
                    : `<span class="tt-admin-chip">${ROLES[roleKey].label}</span>`}</td>
                <td><span class="tt-admin-badge ${blocked ? 'tt-admin-badge-new' : 'tt-admin-badge-done'}">${blocked ? 'Suspended' : 'Active'}</span></td>
                <td class="text-gray-400 whitespace-nowrap">${esc(ttAdmin.date(u.created_at))}</td>
                <td class="text-gray-400 whitespace-nowrap">${esc(u.last_login ? ttAdmin.date(u.last_login, true) : '—')}</td>
                <td class="whitespace-nowrap">${manage ? `
                    <button type="button" class="tt-admin-icon-btn" data-suspend title="${blocked ? 'Reactivate' : 'Suspend (blocks sign-in)'}" aria-label="${blocked ? 'Reactivate' : 'Suspend'}">
                        <i data-lucide="${blocked ? 'unlock' : 'ban'}" class="w-4 h-4"></i></button>
                    <button type="button" class="tt-admin-icon-btn text-red-300" data-delete title="Delete account" aria-label="Delete"><i data-lucide="trash-2" class="w-4 h-4"></i></button>` : ''}
                </td>
            </tr>`;
        }).join('') : '<tr><td colspan="6" class="text-center text-gray-500 py-10">No users match.</td></tr>';
        if (window.lucide) lucide.createIcons();
    }

    async function changeRole(u, select) {
        const role = select.value;
        if (role === u.role) return;
        const promoting = ['admin', 'superadmin'].includes(role);
        if (!confirm(`Change ${u.email} to ${ROLES[role].label}?\n\n${ROLES[role].can}${promoting ? '\n\nThis gives full access to the admin panel.' : ''}`)) {
            select.value = u.role;
            return;
        }
        try {
            await ttAdmin.api(`/admin/users/${u.id}/role`, { method: 'PUT', body: { role } });
            u.role = role;
            window.showToast(`${u.email} is now ${ROLES[role].label}`, 'success');
            render();
        } catch (error) {
            select.value = u.role;
            window.showToast(error.message, 'error');
        }
    }

    async function toggleSuspend(u) {
        const next = isBlocked(u) ? 'active' : 'suspended';
        if (next === 'suspended' && !confirm(`Suspend ${u.email}? They will be signed out and cannot sign in until reactivated.`)) return;
        try {
            await ttAdmin.api(`/admin/users/${u.id}/status`, { method: 'PUT', body: { account_status: next } });
            u.account_status = next;
            window.showToast(next === 'active' ? 'Account reactivated' : 'Account suspended', 'success');
            render();
        } catch (error) {
            window.showToast(error.message, 'error');
        }
    }

    async function remove(u) {
        if (!confirm(`Delete the account ${u.email}? Their orders stay, but the account and its saved data are removed. This cannot be undone.\n\nTip: suspending keeps the account but blocks sign-in.`)) return;
        try {
            await ttAdmin.api(`/users/${u.id}`, { method: 'DELETE' });
            window.showToast('Account deleted', 'success');
            load();
        } catch (error) {
            window.showToast(error.message, 'error');
        }
    }

    // ---------- Add team member ----------
    function generatePassword() {
        const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#%*-_';
        const bytes = crypto.getRandomValues(new Uint32Array(16));
        return [...bytes].map(b => chars[b % chars.length]).join('');
    }
    function openDrawer() {
        const form = $('#u-form');
        form.reset();
        $('#u-role').innerHTML = grantable().filter(r => r !== 'user')
            .map(r => `<option value="${r}" ${r === 'content_manager' ? 'selected' : ''}>${ROLES[r].label}</option>`).join('');
        $('#u-role-help').textContent = ROLES[$('#u-role').value].can;
        $('#u-password').value = generatePassword();
        $('#u-error').textContent = '';
        $('#u-drawer').classList.remove('hidden');
        $('#u-drawer').classList.add('flex');
        if (window.lucide) lucide.createIcons();
        setTimeout(() => $('#u-name').focus(), 50);
    }
    function closeDrawer() {
        $('#u-drawer').classList.add('hidden');
        $('#u-drawer').classList.remove('flex');
    }
    async function create(e) {
        e.preventDefault();
        const form = $('#u-form');
        if (!form.reportValidity()) return;
        const body = { name: form.name.value.trim(), email: form.email.value.trim(), role: form.role.value, password: form.password.value, account_status: 'active' };
        $('#u-save').disabled = true;
        try {
            await ttAdmin.api('/admin/users/enhanced', { method: 'POST', body });
            closeDrawer();
            window.showToast(`Account created for ${body.email}. Share the temporary password with them privately.`, 'success');
            load();
        } catch (error) {
            $('#u-error').textContent = error.message;
        } finally {
            $('#u-save').disabled = false;
        }
    }

    function ready(cb) { if (window.ttAdmin && window.ttAdminRole) cb(); else setTimeout(() => ready(cb), 50); }
    ready(() => {
        $('#u-search').addEventListener('input', render);
        $('#u-filter').addEventListener('change', render);
        $('#u-body').addEventListener('change', (e) => {
            const sel = e.target.closest('[data-role]');
            const u = sel && users.find(x => String(x.id) === e.target.closest('tr').dataset.id);
            if (u) changeRole(u, sel);
        });
        $('#u-body').addEventListener('click', (e) => {
            const u = users.find(x => String(x.id) === e.target.closest('tr')?.dataset.id);
            if (!u) return;
            if (e.target.closest('[data-suspend]')) toggleSuspend(u);
            if (e.target.closest('[data-delete]')) remove(u);
        });
        $('#u-add').addEventListener('click', openDrawer);
        $('#u-form').addEventListener('submit', create);
        $('#u-role').addEventListener('change', () => { $('#u-role-help').textContent = ROLES[$('#u-role').value].can; });
        $('#u-generate').addEventListener('click', () => { $('#u-password').value = generatePassword(); });
        document.querySelectorAll('[data-close-drawer]').forEach(b => b.addEventListener('click', closeDrawer));
        document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeDrawer(); });
        load();
    });
})();
