// Admin Dashboard: what needs attention, what is on the website, and recent activity.
// Data: GET /api/admin/overview (backend/routes/admin-overview-routes.js).
(function () {
    const $ = (sel) => document.querySelector(sel);
    const esc = (v) => window.ttAdmin.esc(v);
    const n = (v) => Number(v || 0).toLocaleString();

    const TYPE_LABELS = { contact: 'Contact', service: 'Service enquiry', internship: 'Internship', career: 'Job application', general: 'General', support: 'Support ticket', other: 'Other' };

    const stat = ({ href, label, value, note, icon, tone }) => `
        <a href="${href}" class="tt-admin-card tt-admin-stat ${tone === 'warn' ? 'is-warn' : ''}">
            <div class="flex items-center justify-between mb-2">
                <span class="tt-admin-stat-label">${esc(label)}</span>
                <i data-lucide="${icon}" class="w-4 h-4 ${tone === 'warn' ? 'text-orange-400' : 'text-gray-500'}"></i>
            </div>
            <p class="tt-admin-stat-value">${n(value)}</p>
            ${note ? `<p class="tt-admin-stat-note">${esc(note)}</p>` : ''}
        </a>`;

    function render(d) {
        $('#d-attention').innerHTML = [
            { href: 'support.html', label: 'New submissions', value: d.submissions.new, note: `${n(d.submissions.last7)} received in the last 7 days`, icon: 'inbox', tone: d.submissions.new ? 'warn' : '' },
            { href: 'orders.html', label: 'Open orders', value: d.orders.open, note: `${n(d.orders.last30)} orders in 30 days`, icon: 'shopping-cart', tone: d.orders.open ? 'warn' : '' },
            { href: 'products.html', label: 'Stock alerts', value: d.products.outOfStock + d.products.lowStock, note: `${n(d.products.outOfStock)} out of stock · ${n(d.products.lowStock)} running low`, icon: 'package-x', tone: d.products.outOfStock + d.products.lowStock ? 'warn' : '' },
            { href: 'content.html', label: 'Draft posts', value: d.blog.drafts, note: 'Not yet on the Blog', icon: 'file-pen-line' }
        ].map(stat).join('');

        $('#d-site').innerHTML = [
            { href: 'projects.html', label: 'Projects', value: d.site.projects.visible, note: d.site.projects.hidden ? `${n(d.site.projects.hidden)} hidden` : 'All shown', icon: 'folder-kanban' },
            { href: 'content.html', label: 'Blog posts', value: d.blog.published, note: 'Published', icon: 'newspaper' },
            { href: 'internships.html', label: 'Internships', value: d.site.internships.visible, note: 'Accepting applications', icon: 'graduation-cap' },
            { href: 'careers.html', label: 'Job openings', value: d.site.careers.visible, note: d.site.careers.visible ? 'Open roles' : 'Showing "general application"', icon: 'briefcase' },
            { href: 'products.html', label: 'Products', value: d.products.total, note: d.products.hidden ? `${n(d.products.hidden)} not for sale` : 'In the shop', icon: 'package' }
        ].map(stat).join('');

        $('#d-people').innerHTML = [
            { href: 'users.html', label: 'Users', value: d.users.total, note: `${n(d.users.last30)} joined in 30 days`, icon: 'users' },
            { href: 'users.html', label: 'Team', value: d.users.staff, note: 'With admin access', icon: 'shield-check' },
            { href: 'support.html?type=newsletter', label: 'Newsletter', value: d.newsletter, note: 'Subscribers', icon: 'mail' },
            { href: 'users.html', label: 'Suspended', value: d.users.suspended, note: 'Blocked from sign-in', icon: 'ban' }
        ].map(stat).join('');

        $('#d-recent').innerHTML = d.recentSubmissions.length ? d.recentSubmissions.map(t => {
            const isNew = ['open', 'new', ''].includes(String(t.status || '').toLowerCase());
            return `<a href="support.html" class="flex items-center gap-4 px-5 py-3 hover:bg-white/[0.03]">
                <span class="w-2 h-2 rounded-full flex-shrink-0 ${isNew ? 'bg-orange-500' : 'bg-white/10'}" title="${isNew ? 'New' : ''}"></span>
                <div class="min-w-0 flex-1">
                    <p class="text-sm font-bold text-white truncate">${esc(t.name || t.userEmail || 'Unknown')}</p>
                    <p class="text-xs text-gray-500 truncate">${esc(t.subject || '')}</p>
                </div>
                <span class="tt-admin-chip hidden sm:inline-flex">${esc(TYPE_LABELS[t.form_type] || 'Other')}</span>
                <span class="text-xs text-gray-500 whitespace-nowrap">${esc(ttAdmin.date(t.created_at))}</span>
            </a>`;
        }).join('') : '<p class="px-5 py-8 text-center text-sm text-gray-500">No submissions yet.</p>';

        const types = d.submissions.byType.slice().sort((a, b) => b.total - a.total);
        const max = Math.max(1, ...types.map(t => t.total));
        $('#d-types').innerHTML = types.length ? types.map(t => `
            <a href="support.html?type=${esc(t.type)}" class="block group">
                <div class="flex justify-between text-sm mb-1"><span class="text-gray-300 group-hover:text-white">${esc(TYPE_LABELS[t.type] || t.type)}</span>
                <span class="text-gray-400">${n(t.total)}${t.new ? ` <span class="text-orange-300">· ${n(t.new)} new</span>` : ''}</span></div>
                <div class="h-2 rounded-full bg-white/5 overflow-hidden"><div class="h-full rounded-full bg-orange-500/80" style="width:${Math.max(4, Math.round(t.total / max * 100))}%"></div></div>
            </a>`).join('') : '<p class="text-sm text-gray-500">Nothing yet.</p>';

        $('#d-posts').innerHTML = d.recentPosts.length ? d.recentPosts.map(p => `
            <a href="content.html" class="flex items-center gap-4 px-5 py-3 hover:bg-white/[0.03]">
                <div class="min-w-0 flex-1">
                    <p class="text-sm font-bold text-white truncate">${esc(p.title)}</p>
                    <p class="text-xs text-gray-500">${esc(p.category || 'General')} · ${esc(ttAdmin.date(p.updated_at || p.created_at))}</p>
                </div>
                <span class="tt-admin-badge ${p.status === 'published' ? 'tt-admin-badge-done' : 'tt-admin-badge-new'}">${p.status === 'published' ? 'Published' : 'Draft'}</span>
            </a>`).join('') : '<p class="px-5 py-8 text-center text-sm text-gray-500">No blog posts yet. <a href="content.html" class="underline">Write the first one</a>.</p>';

        if (window.lucide) lucide.createIcons();
    }

    function header() {
        const hour = new Date().getHours();
        let name = '';
        try { name = (JSON.parse(localStorage.getItem('tt_user') || '{}').name || '').split(' ')[0]; } catch { name = ''; }
        $('#d-greeting').textContent = `${hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'}${name ? `, ${name}` : ''}`;
        $('#d-date').textContent = new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    }

    function ready(cb) { if (window.ttAdmin && window.ttAdminRole) cb(); else setTimeout(() => ready(cb), 50); }
    ready(async () => {
        header();
        try {
            render(await ttAdmin.api('/admin/overview'));
        } catch (error) {
            $('#d-error').textContent = `Could not load the dashboard: ${error.message}`;
        }
    });
})();
