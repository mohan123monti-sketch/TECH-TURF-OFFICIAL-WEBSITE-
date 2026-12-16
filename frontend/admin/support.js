// Admin inbox for everything sent through the website (stored as tickets), plus newsletter sign-ups.
(function () {
    const $ = (sel) => document.querySelector(sel);
    const esc = (v) => window.ttAdmin.esc(v);

    const TYPES = {
        contact: 'Contact', service: 'Service enquiry', internship: 'Internship', career: 'Job application',
        general: 'General', support: 'Support ticket'
    };
    const STATUS = {
        new: { label: 'New', cls: 'tt-admin-badge-new' },
        'in progress': { label: 'In progress', cls: 'tt-admin-badge-progress' },
        replied: { label: 'Replied', cls: 'tt-admin-badge-done' },
        approved: { label: 'Approved', cls: 'tt-admin-badge-done' },
        closed: { label: 'Closed', cls: 'tt-admin-badge-muted' }
    };

    let tickets = [];
    let subscribers = [];
    let tab = new URLSearchParams(location.search).get('type') || 'all';
    let current = null;

    // Older submissions kept everything in the message text ("Form: …", "Name: …"); read those too.
    function parseMessage(text) {
        const lines = String(text || '').split('\n');
        const head = {};
        let i = 0;
        for (; i < lines.length && i < 3; i++) {
            const m = lines[i].match(/^(Form|Name|Email): ?(.*)$/);
            if (!m) break;
            head[m[1].toLowerCase()] = m[2];
        }
        let body = lines.slice(i).join('\n');
        if (body.startsWith('Message: ')) body = body.slice(9);
        return { head, body };
    }

    function normalize(t) {
        const parsed = parseMessage(t.message);
        let fields = [];
        try { fields = JSON.parse(t.details || '[]') || []; } catch { fields = []; }
        if (!fields.length && parsed.body) fields = [{ label: 'Message', value: parsed.body }];
        const type = t.form_type || parsed.head.form || (parsed.head.name ? 'general' : 'support');
        const statusKey = (s => (s === 'open' || !s ? 'new' : s))(String(t.status || '').toLowerCase());
        return {
            ...t,
            type: TYPES[type] ? type : 'general',
            sender: t.name || (parsed.head.name && parsed.head.name !== 'N/A' ? parsed.head.name : ''),
            fields,
            statusKey: STATUS[statusKey] ? statusKey : 'new',
            searchText: [t.subject, t.userEmail, t.name, t.phone, t.message, t.notes].join(' ').toLowerCase()
        };
    }

    async function load() {
        try {
            const [t, s] = await Promise.all([
                ttAdmin.api('/tickets'),
                ttAdmin.api('/newsletter/subscribers').catch(() => [])
            ]);
            tickets = (Array.isArray(t) ? t : []).map(normalize);
            subscribers = Array.isArray(s) ? s : [];
            render();
        } catch (error) {
            $('#sub-body').innerHTML = `<tr><td class="text-center text-red-300 py-10">${esc(error.message)}</td></tr>`;
        }
    }

    function renderTabs() {
        const counts = {};
        tickets.forEach(t => { counts[t.type] = counts[t.type] || { all: 0, new: 0 }; counts[t.type].all++; if (t.statusKey === 'new') counts[t.type].new++; });
        const newAll = tickets.filter(t => t.statusKey === 'new').length;
        const tabs = [['all', 'All', tickets.length, newAll],
            ...Object.keys(TYPES).filter(k => counts[k] || ['contact', 'service', 'internship', 'career'].includes(k))
                .map(k => [k, TYPES[k], counts[k]?.all || 0, counts[k]?.new || 0]),
            ['newsletter', 'Newsletter', subscribers.length, 0]];
        $('#sub-tabs').innerHTML = tabs.map(([key, label, n, fresh]) => `
            <button type="button" role="tab" aria-selected="${tab === key}" class="tt-admin-tab ${tab === key ? 'is-active' : ''}" data-tab="${key}">
                ${esc(label)} <span class="tt-admin-tab-count">${n}</span>${fresh ? `<span class="tt-admin-badge tt-admin-badge-new !py-0">${fresh} new</span>` : ''}
            </button>`).join('');
    }

    function filtered() {
        const q = $('#sub-search').value.trim().toLowerCase();
        const status = $('#sub-status').value;
        if (tab === 'newsletter') return subscribers.filter(s => !q || s.email.toLowerCase().includes(q));
        return tickets.filter(t => (tab === 'all' || t.type === tab) && (status === 'all' || t.statusKey === status) && (!q || t.searchText.includes(q)));
    }

    function render() {
        renderTabs();
        const rows = filtered();
        const isNews = tab === 'newsletter';
        $('#sub-status').classList.toggle('hidden', isNews);

        if (isNews) {
            $('#sub-head').innerHTML = '<tr><th>Email</th><th>Status</th><th>Signed up</th><th class="w-12"></th></tr>';
            $('#sub-body').innerHTML = rows.length ? rows.map(s => `
                <tr data-sub="${s.id}">
                    <td><a href="mailto:${esc(s.email)}" class="text-white hover:underline">${esc(s.email)}</a></td>
                    <td><span class="tt-admin-badge ${s.status === 'active' ? 'tt-admin-badge-done' : 'tt-admin-badge-muted'}">${esc(s.status)}</span></td>
                    <td class="text-gray-400 whitespace-nowrap">${esc(ttAdmin.date(s.created_at))}</td>
                    <td><button type="button" class="tt-admin-icon-btn text-red-300" data-remove-sub="${s.id}" aria-label="Remove"><i data-lucide="trash-2" class="w-4 h-4"></i></button></td>
                </tr>`).join('') : '<tr><td colspan="4" class="text-center text-gray-500 py-10">No newsletter sign-ups yet.</td></tr>';
            $('#sub-footnote').textContent = 'People who signed up with the newsletter box in the site footer.';
        } else {
            $('#sub-head').innerHTML = '<tr><th>From</th><th>Type</th><th>Subject</th><th>Status</th><th>Received</th></tr>';
            $('#sub-body').innerHTML = rows.length ? rows.map(t => `
                <tr class="is-clickable ${t.statusKey === 'new' ? 'is-unread' : ''}" data-ticket="${t.id}" tabindex="0">
                    <td class="max-w-[16rem]">
                        <p class="font-bold text-white truncate">${esc(t.sender || t.userEmail || 'Unknown')}</p>
                        ${t.sender ? `<p class="text-xs text-gray-500 truncate">${esc(t.userEmail || '')}</p>` : ''}
                    </td>
                    <td class="whitespace-nowrap"><span class="tt-admin-chip">${esc(TYPES[t.type])}</span></td>
                    <td class="max-w-[22rem]"><p class="truncate">${esc(t.subject || '')}</p></td>
                    <td><span class="tt-admin-badge ${STATUS[t.statusKey].cls}">${STATUS[t.statusKey].label}</span></td>
                    <td class="text-gray-400 whitespace-nowrap">${esc(ttAdmin.date(t.created_at, true))}</td>
                </tr>`).join('') : `<tr><td colspan="5" class="text-center text-gray-500 py-10">${tickets.length ? 'No submissions match this filter.' : 'No submissions yet. Messages from the website forms will appear here.'}</td></tr>`;
            $('#sub-footnote').textContent = `${rows.length} shown. Click a row to read it or change its status.`;
        }
        if (window.lucide) lucide.createIcons();
    }

    // ---------- Viewer ----------
    function open(id) {
        current = tickets.find(t => t.id === id);
        if (!current) return;
        const t = current;
        $('#sub-d-meta').textContent = `${TYPES[t.type]} · #${t.id} · ${ttAdmin.date(t.created_at, true)}`;
        $('#sub-d-title').textContent = t.subject || '(no subject)';
        const contact = [
            ['user', 'Name', t.sender],
            ['mail', 'Email', t.userEmail, `mailto:${t.userEmail}`],
            ['phone', 'Phone', t.phone, `tel:${String(t.phone || '').replace(/[^\d+]/g, '')}`]
        ].filter(c => c[2]);
        $('#sub-d-contact').innerHTML = contact.map(([icon, label, value, href]) => `
            <div class="tt-admin-card px-4 py-3 flex items-center gap-3 min-w-0">
                <i data-lucide="${icon}" class="w-4 h-4 text-gray-400 flex-shrink-0"></i>
                <div class="min-w-0"><p class="text-[11px] text-gray-500">${label}</p>
                ${href ? `<a href="${esc(href)}" class="text-sm text-white hover:underline break-all">${esc(value)}</a>` : `<p class="text-sm text-white break-words">${esc(value)}</p>`}</div>
            </div>`).join('');
        $('#sub-d-fields').innerHTML = t.fields.length ? t.fields.map(f => {
            const value = String(f.value || '');
            const isLink = /^https?:\/\//i.test(value);
            return `<div class="px-4 py-3 grid grid-cols-1 sm:grid-cols-[10rem_1fr] gap-1 sm:gap-4">
                <dt class="text-xs font-semibold text-gray-400">${esc(f.label)}</dt>
                <dd class="text-sm text-white whitespace-pre-wrap break-words">${isLink ? `<a href="${esc(value)}" target="_blank" rel="noopener noreferrer" class="text-orange-300 hover:underline">${esc(value)}</a>` : esc(value)}</dd>
            </div>`;
        }).join('') : '<p class="px-4 py-3 text-sm text-gray-500">No details.</p>';
        $('#sub-d-status').value = { new: 'Open', 'in progress': 'In Progress', replied: 'Replied', approved: 'Approved', closed: 'Closed' }[t.statusKey];
        showOffer(t);
        $('#sub-d-priority').value = ['low', 'medium', 'high'].includes(t.priority) ? t.priority : 'medium';
        $('#sub-d-notes').value = t.notes || '';

        $('#sub-drawer').classList.remove('hidden');
        $('#sub-drawer').classList.add('flex');
        if (window.lucide) lucide.createIcons();
    }

    // ---------- Internship approval ----------
    const field = (t, re) => (t.fields.find(f => re.test(f.label || '')) || {}).value || '';
    function showOffer(t) {
        const box = $('#sub-offer');
        const isInternship = t.type === 'internship' && !!t.userEmail;
        box.classList.toggle('hidden', !isInternship);
        if (!isInternship) return;
        let sent = {};
        try { sent = JSON.parse(t.offer_details || '{}') || {}; } catch { sent = {}; }
        $('#sub-offer-domain').textContent = field(t, /domain/i) || 'their domain';
        const available = field(t, /available|start/i);
        $('#sub-offer-start').value = sent.startDate || (/^\d{4}-\d{2}-\d{2}$/.test(available) ? available : '');
        $('#sub-offer-end').value = sent.endDate || '';
        $('#sub-offer-duration').value = sent.duration || field(t, /duration/i);
        $('#sub-offer-mode').value = sent.mode || '';
        $('#sub-offer-stipend').value = sent.stipend || '';
        $('#sub-offer-report').value = sent.reportTo || '';
        $('#sub-offer-note').value = '';
        const badge = $('#sub-offer-sent');
        badge.classList.toggle('hidden', !t.offer_sent_at);
        badge.textContent = t.offer_sent_at ? `Sent ${ttAdmin.date(t.offer_sent_at, true)}` : '';
        $('#sub-offer-send span').textContent = t.offer_sent_at ? 'Send offer again' : 'Approve & email offer';
    }
    function offerInput() {
        return {
            startDate: $('#sub-offer-start').value,
            endDate: $('#sub-offer-end').value,
            duration: $('#sub-offer-duration').value.trim(),
            mode: $('#sub-offer-mode').value.trim(),
            stipend: $('#sub-offer-stipend').value.trim(),
            reportTo: $('#sub-offer-report').value.trim(),
            note: $('#sub-offer-note').value.trim()
        };
    }
    async function previewOffer() {
        if (!current) return;
        const btn = $('#sub-offer-preview');
        btn.disabled = true;
        // Open the tab now (inside the click) so pop-up blockers allow it, then fill it with the PDF.
        const tabWin = window.open('', '_blank');
        try {
            const { note, ...letter } = offerInput();
            const qs = new URLSearchParams(Object.entries(letter).filter(([, v]) => v)).toString();
            const res = await ttAdmin.api(`/tickets/${current.id}/offer-letter${qs ? `?${qs}` : ''}`, { raw: true });
            if (!res.ok) throw new Error((await res.json().catch(() => ({}))).message || 'Could not build the letter');
            const url = URL.createObjectURL(await res.blob());
            if (tabWin) tabWin.location.href = url; else window.open(url, '_blank');
            setTimeout(() => URL.revokeObjectURL(url), 60000);
        } catch (error) {
            if (tabWin) tabWin.close();
            window.showToast(error.message, 'error');
        } finally {
            btn.disabled = false;
        }
    }
    async function sendOffer() {
        if (!current) return;
        const t = current;
        const resend = !!t.offer_sent_at;
        const question = resend
            ? `An offer was already sent to ${t.userEmail}. Send it again?`
            : `Approve ${t.sender || t.userEmail}'s application and email the offer letter to ${t.userEmail}?`;
        if (!confirm(question)) return;
        const btn = $('#sub-offer-send');
        const label = btn.querySelector('span');
        const old = label.textContent;
        btn.disabled = true;
        label.textContent = 'Sending…';
        try {
            const data = await ttAdmin.api(`/tickets/${t.id}/approve-internship`, { method: 'POST', body: { ...offerInput(), resend } });
            window.showToast(data.message || 'Offer letter sent', 'success');
            close();
            load();
        } catch (error) {
            window.showToast(error.message, 'error');
            label.textContent = old;
        } finally {
            btn.disabled = false;
        }
    }

    function close() {
        $('#sub-drawer').classList.add('hidden');
        $('#sub-drawer').classList.remove('flex');
        current = null;
    }

    async function save() {
        if (!current) return;
        const btn = $('#sub-d-save');
        btn.disabled = true;
        try {
            await ttAdmin.api(`/tickets/${current.id}`, {
                method: 'PUT',
                body: { status: $('#sub-d-status').value, priority: $('#sub-d-priority').value, notes: $('#sub-d-notes').value }
            });
            window.showToast('Saved', 'success');
            close();
            load();
        } catch (error) {
            window.showToast(error.message, 'error');
        } finally {
            btn.disabled = false;
        }
    }

    async function removeTicket() {
        if (!current || !confirm(`Delete this ${TYPES[current.type].toLowerCase()} from ${current.sender || current.userEmail}? This cannot be undone.`)) return;
        try {
            await ttAdmin.api(`/tickets/${current.id}`, { method: 'DELETE' });
            window.showToast('Deleted', 'success');
            close();
            load();
        } catch (error) {
            window.showToast(error.message, 'error');
        }
    }

    async function removeSubscriber(id) {
        const s = subscribers.find(x => x.id === id);
        if (!s || !confirm(`Remove ${s.email} from the newsletter list?`)) return;
        try {
            await ttAdmin.api(`/newsletter/subscribers/${id}`, { method: 'DELETE' });
            window.showToast('Removed', 'success');
            load();
        } catch (error) {
            window.showToast(error.message, 'error');
        }
    }

    function exportCsv() {
        const rows = filtered();
        const stamp = new Date().toISOString().slice(0, 10);
        if (tab === 'newsletter') {
            return ttAdmin.downloadCsv(`newsletter-${stamp}.csv`, [
                { label: 'Email', value: s => s.email }, { label: 'Status', value: s => s.status },
                { label: 'Signed up', value: s => s.created_at }], rows);
        }
        // One column per answer label found in the exported rows.
        const labels = [...new Set(rows.flatMap(t => t.fields.map(f => f.label)))];
        ttAdmin.downloadCsv(`submissions-${tab}-${stamp}.csv`, [
            { label: 'ID', value: t => t.id }, { label: 'Received', value: t => t.created_at },
            { label: 'Type', value: t => TYPES[t.type] }, { label: 'Status', value: t => STATUS[t.statusKey].label },
            { label: 'Name', value: t => t.sender }, { label: 'Email', value: t => t.userEmail },
            { label: 'Phone', value: t => t.phone }, { label: 'Subject', value: t => t.subject },
            ...labels.map(l => ({ label: l, value: t => (t.fields.find(f => f.label === l) || {}).value })),
            { label: 'Internal notes', value: t => t.notes }
        ], rows);
    }

    function ready(cb) { if (window.ttAdmin && window.ttAdminRole) cb(); else setTimeout(() => ready(cb), 50); }
    ready(() => {
        $('#sub-tabs').addEventListener('click', (e) => {
            const b = e.target.closest('[data-tab]');
            if (!b) return;
            tab = b.dataset.tab;
            const url = new URL(location.href);
            if (tab === 'all') url.searchParams.delete('type'); else url.searchParams.set('type', tab);
            history.replaceState(null, '', url);
            render();
        });
        $('#sub-search').addEventListener('input', render);
        $('#sub-status').addEventListener('change', render);
        $('#sub-refresh').addEventListener('click', load);
        $('#sub-export').addEventListener('click', exportCsv);
        $('#sub-body').addEventListener('click', (e) => {
            const rm = e.target.closest('[data-remove-sub]');
            if (rm) return removeSubscriber(Number(rm.dataset.removeSub));
            const row = e.target.closest('[data-ticket]');
            if (row) open(Number(row.dataset.ticket));
        });
        $('#sub-body').addEventListener('keydown', (e) => {
            const row = e.target.closest('[data-ticket]');
            if (row && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); open(Number(row.dataset.ticket)); }
        });
        document.querySelectorAll('[data-close-drawer]').forEach(b => b.addEventListener('click', close));
        $('#sub-drawer').addEventListener('click', (e) => { if (e.target.id === 'sub-drawer') close(); });
        document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && current) close(); });
        $('#sub-d-save').addEventListener('click', save);
        $('#sub-d-delete').addEventListener('click', removeTicket);
        $('#sub-offer-preview').addEventListener('click', previewOffer);
        $('#sub-offer-send').addEventListener('click', sendOffer);
        load();
    });
})();
