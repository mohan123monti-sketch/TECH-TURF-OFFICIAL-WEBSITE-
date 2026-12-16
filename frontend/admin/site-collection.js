// Admin editor for website sections stored in the database: Projects, Internships, Careers.
// The page sets <body data-collection="projects">; the fields come from the server
// (backend/config/site-collections.js), so adding a field there adds it to this form.
(function () {
    const collection = document.body.dataset.collection;
    const $ = (sel, root = document) => root.querySelector(sel);
    const esc = (v) => window.ttAdmin.esc(v);

    let def = null;          // { label, singular, statusLabels, fields, listColumns }
    let entries = [];
    let editing = null;      // entry being edited, or null for a new one
    let filter = { q: '', status: 'all' };

    const PUBLIC_PAGE = { projects: '/pages/projects.html', internships: '/pages/internship.html', careers: '/pages/careers.html' };

    function ready(cb) {
        if (window.ttAdmin && window.ttAdminRole) cb();
        else setTimeout(() => ready(cb), 50);
    }

    async function load() {
        try {
            const data = await ttAdmin.api(`/site/${collection}/manage`);
            def = data;
            entries = data.entries || [];
            $('#sc-title').textContent = def.label;
            $('#sc-add-label').textContent = `Add ${def.singular.toLowerCase()}`;
            $('#sc-view-site').href = PUBLIC_PAGE[collection] || '/';
            $('#sc-status-filter').innerHTML = `<option value="all">All</option>` +
                Object.entries(def.statusLabels).map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join('');
            $('#sc-status-filter').value = filter.status;
            render();
        } catch (error) {
            $('#sc-list').innerHTML = `<div class="p-10 text-center text-red-300">${esc(error.message)}</div>`;
        }
    }

    function fieldText(entry, key) {
        const v = entry.data[key];
        if (Array.isArray(v)) return v.join(', ');
        const f = def.fields.find(x => x.key === key);
        if (f?.type === 'select') return (f.options.find(([val]) => val === v) || [])[1] || v || '';
        return v || '';
    }

    function render() {
        const q = filter.q.toLowerCase();
        const shown = entries.filter(e =>
            (filter.status === 'all' || e.status === filter.status) &&
            (!q || JSON.stringify(e.data).toLowerCase().includes(q)));
        const visibleCount = entries.filter(e => e.status === 'published').length;
        $('#sc-count').textContent = `${entries.length} total · ${visibleCount} ${def.statusLabels.published.toLowerCase()}`;
        const canReorder = filter.status === 'all' && !q;

        if (!entries.length) {
            $('#sc-list').innerHTML = `
                <div class="p-12 text-center">
                    <i data-lucide="inbox" class="w-10 h-10 mx-auto text-white/30 mb-4"></i>
                    <p class="text-white font-bold mb-1">Nothing here yet</p>
                    <p class="text-gray-400 text-sm mb-6">${collection === 'careers' ? 'While there are no openings, the Careers page invites a general application.' : 'Add the first one to show it on the website.'}</p>
                    <button type="button" class="tt-admin-btn-primary" data-action="new"><i data-lucide="plus" class="w-4 h-4"></i> Add ${esc(def.singular.toLowerCase())}</button>
                </div>`;
        } else if (!shown.length) {
            $('#sc-list').innerHTML = '<div class="p-10 text-center text-gray-400">No matches for this search or filter.</div>';
        } else {
            $('#sc-list').innerHTML = shown.map((e, i) => {
                const image = e.data.image || (e.data.images || [])[0];
                const chips = (def.listColumns || []).map(k => fieldText(e, k)).filter(Boolean)
                    .map(t => `<span class="tt-admin-chip">${esc(t.length > 90 ? `${t.slice(0, 90)}…` : t)}</span>`).join('');
                const on = e.status === 'published';
                return `
                <div class="flex items-center gap-4 p-4 md:px-6 hover:bg-white/[0.03] transition-colors" data-id="${e.id}">
                    ${canReorder ? `<div class="flex flex-col gap-1">
                        <button type="button" class="tt-admin-icon-btn w-7 h-7" data-action="up" ${i === 0 ? 'disabled' : ''} aria-label="Move up"><i data-lucide="chevron-up" class="w-4 h-4"></i></button>
                        <button type="button" class="tt-admin-icon-btn w-7 h-7" data-action="down" ${i === shown.length - 1 ? 'disabled' : ''} aria-label="Move down"><i data-lucide="chevron-down" class="w-4 h-4"></i></button>
                    </div>` : ''}
                    <div class="w-16 h-12 rounded-lg overflow-hidden bg-white/5 flex-shrink-0 flex items-center justify-center">
                        ${image ? `<img src="${esc(image)}" alt="" class="w-full h-full object-cover" loading="lazy">`
                                : `<i data-lucide="${esc(e.data.icon || 'file')}" class="w-5 h-5 text-white/40"></i>`}
                    </div>
                    <div class="min-w-0 flex-1">
                        <div class="flex items-center gap-2 flex-wrap">
                            <p class="text-white font-bold truncate">${esc(e.data.title || '(untitled)')}</p>
                            ${e.data.featured ? '<span class="tt-admin-chip tt-admin-chip-accent">Featured</span>' : ''}
                        </div>
                        <div class="flex flex-wrap gap-1.5 mt-1.5">${chips}</div>
                    </div>
                    <button type="button" class="tt-admin-status ${on ? 'is-on' : ''}" data-action="toggle" title="Click to ${on ? 'hide' : 'show'}">
                        <span class="tt-admin-dot"></span>${esc(def.statusLabels[e.status] || e.status)}
                    </button>
                    <button type="button" class="tt-admin-icon-btn" data-action="edit" aria-label="Edit"><i data-lucide="pencil" class="w-4 h-4"></i></button>
                    <button type="button" class="tt-admin-icon-btn text-red-300" data-action="delete" aria-label="Delete"><i data-lucide="trash-2" class="w-4 h-4"></i></button>
                </div>`;
            }).join('');
        }
        if (window.lucide) lucide.createIcons();
    }

    // ---------- Editor ----------
    function inputFor(f, value) {
        const id = `sc-f-${f.key}`;
        const common = `id="${id}" name="${f.key}" ${f.required ? 'required' : ''} ${f.max && !['list', 'images'].includes(f.type) ? `maxlength="${f.max}"` : ''} placeholder="${esc(f.placeholder || '')}"`;
        const label = `<label for="${id}" class="tt-admin-label">${esc(f.label)}${f.required ? ' *' : ''}</label>`;
        const help = f.help ? `<p class="tt-admin-help">${esc(f.help)}</p>` : '';
        switch (f.type) {
            case 'textarea':
                return `<div>${label}<textarea ${common} rows="${f.rows || 4}" class="tt-admin-input">${esc(value)}</textarea>${help}</div>`;
            case 'list':
                return `<div>${label}<textarea ${common} rows="4" class="tt-admin-input">${esc((value || []).join('\n'))}</textarea>${help}</div>`;
            case 'select':
                return `<div>${label}<select ${common} class="tt-admin-input">${f.required ? '' : '<option value="">—</option>'}${f.options.map(([v, l]) => `<option value="${esc(v)}" ${v === value ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>${help}</div>`;
            case 'checkbox':
                return `<label class="flex items-center gap-3 cursor-pointer select-none py-2"><input type="checkbox" id="${id}" name="${f.key}" ${value ? 'checked' : ''} class="w-4 h-4 accent-orange-500"><span class="text-sm text-white font-semibold">${esc(f.label)}</span></label>`;
            case 'icon':
                return `<div>${label}<div class="flex gap-3 items-center"><input type="text" ${common} value="${esc(value)}" class="tt-admin-input" data-icon-input><span class="w-11 h-11 rounded-xl bg-white/5 flex items-center justify-center flex-shrink-0" data-icon-preview><i data-lucide="${esc(value || 'help-circle')}" class="w-5 h-5"></i></span></div>${help}</div>`;
            case 'image':
                return `<div>${label}<div class="flex gap-3"><input type="text" ${common} value="${esc(value)}" class="tt-admin-input" data-image-input>
                    <label class="tt-admin-btn-secondary cursor-pointer flex-shrink-0"><i data-lucide="upload" class="w-4 h-4"></i> Upload<input type="file" accept="image/*" class="hidden" data-upload-for="${f.key}"></label></div>
                    <div class="tt-admin-thumbs mt-3" data-thumbs-for="${f.key}"></div>${help}</div>`;
            case 'images':
                return `<div>${label}<textarea ${common} rows="3" class="tt-admin-input" data-image-input placeholder="One image path or link per line">${esc((value || []).join('\n'))}</textarea>
                    <div class="flex items-center gap-3 mt-2"><label class="tt-admin-btn-secondary cursor-pointer"><i data-lucide="upload" class="w-4 h-4"></i> Upload images<input type="file" accept="image/*" multiple class="hidden" data-upload-for="${f.key}"></label><span class="tt-admin-help !mt-0">${esc(f.help || '')}</span></div>
                    <div class="tt-admin-thumbs mt-3" data-thumbs-for="${f.key}"></div></div>`;
            default:
                return `<div>${label}<input type="${f.type === 'url' ? 'text' : 'text'}" ${common} value="${esc(value)}" class="tt-admin-input">${help}</div>`;
        }
    }

    function refreshThumbs(form) {
        form.querySelectorAll('[data-thumbs-for]').forEach(box => {
            const input = form.elements[box.dataset.thumbsFor];
            const urls = input.value.split('\n').map(s => s.trim()).filter(Boolean);
            box.innerHTML = urls.map((u, i) => `<figure class="relative"><img src="${esc(u)}" alt="" onerror="this.style.opacity=.25">${i === 0 && urls.length > 1 ? '<figcaption>Cover</figcaption>' : ''}</figure>`).join('');
        });
    }

    function openEditor(entry = null) {
        editing = entry;
        const data = entry?.data || {};
        $('#sc-editor-title').textContent = entry ? `Edit ${def.singular.toLowerCase()}` : `New ${def.singular.toLowerCase()}`;
        const form = $('#sc-form');
        form.innerHTML = `
            <div class="space-y-5">${def.fields.map(f => inputFor(f, data[f.key] ?? (f.type === 'select' && f.required ? f.options[0][0] : ''))).join('')}
                <div>
                    <label class="tt-admin-label" for="sc-f-status">On the website</label>
                    <select id="sc-f-status" name="__status" class="tt-admin-input">${Object.entries(def.statusLabels).map(([v, l]) => `<option value="${v}" ${v === (entry?.status || 'published') ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>
                </div>
                ${entry ? `<div>
                    <label class="tt-admin-label" for="sc-f-slug">Link name</label>
                    <input id="sc-f-slug" name="__slug" value="${esc(entry.slug)}" maxlength="60" class="tt-admin-input">
                    <p class="tt-admin-help">Used in web addresses, e.g. ${esc(PUBLIC_PAGE[collection])}${collection === 'projects' ? '#' : collection === 'careers' ? '?role=' : '?domain='}${esc(entry.slug)}. Changing it breaks old links.</p>
                </div>` : ''}
            </div>`;
        refreshThumbs(form);
        $('#sc-editor-error').textContent = '';
        $('#sc-editor').classList.remove('hidden');
        $('#sc-editor').classList.add('flex');
        document.body.style.overflow = 'hidden';
        if (window.lucide) lucide.createIcons();
        setTimeout(() => form.querySelector('input, textarea, select')?.focus(), 50);
    }

    function closeEditor() {
        $('#sc-editor').classList.add('hidden');
        $('#sc-editor').classList.remove('flex');
        document.body.style.overflow = '';
        editing = null;
    }

    async function save(e) {
        e.preventDefault();
        const form = $('#sc-form');
        if (!form.reportValidity()) return;
        const data = {};
        def.fields.forEach(f => {
            const el = form.elements[f.key];
            if (f.type === 'checkbox') data[f.key] = el.checked;
            else if (f.type === 'list' || f.type === 'images') data[f.key] = el.value.split('\n').map(s => s.trim()).filter(Boolean);
            else data[f.key] = el.value.trim();
        });
        const body = { data, status: form.elements.__status.value };
        if (editing && form.elements.__slug) body.slug = form.elements.__slug.value.trim();

        const btn = $('#sc-save');
        btn.disabled = true;
        try {
            if (editing) await ttAdmin.api(`/site/${collection}/${editing.id}`, { method: 'PUT', body });
            else await ttAdmin.api(`/site/${collection}`, { method: 'POST', body });
            window.showToast(`${def.singular} saved`, 'success');
            closeEditor();
            await load();
        } catch (error) {
            $('#sc-editor-error').textContent = error.message;
        } finally {
            btn.disabled = false;
        }
    }

    async function move(id, dir) {
        const i = entries.findIndex(e => e.id === id);
        const j = i + dir;
        if (i < 0 || j < 0 || j >= entries.length) return;
        [entries[i], entries[j]] = [entries[j], entries[i]];
        render();
        try {
            await ttAdmin.api(`/site/${collection}/order`, { method: 'PUT', body: { ids: entries.map(e => e.id) } });
        } catch (error) {
            window.showToast(error.message, 'error');
            load();
        }
    }

    async function toggle(entry) {
        const status = entry.status === 'published' ? 'hidden' : 'published';
        try {
            await ttAdmin.api(`/site/${collection}/${entry.id}`, { method: 'PUT', body: { status } });
            entry.status = status;
            render();
            window.showToast(`"${entry.data.title}" is now ${def.statusLabels[status].toLowerCase()}`, 'success');
        } catch (error) {
            window.showToast(error.message, 'error');
        }
    }

    async function remove(entry) {
        if (!confirm(`Delete "${entry.data.title}"? This removes it from the website and cannot be undone.\n\nTip: use the status switch to hide it instead.`)) return;
        try {
            await ttAdmin.api(`/site/${collection}/${entry.id}`, { method: 'DELETE' });
            window.showToast('Deleted', 'success');
            load();
        } catch (error) {
            window.showToast(error.message, 'error');
        }
    }

    ready(() => {
        $('#sc-add').addEventListener('click', () => openEditor());
        $('#sc-search').addEventListener('input', (e) => { filter.q = e.target.value; render(); });
        $('#sc-status-filter').addEventListener('change', (e) => { filter.status = e.target.value; render(); });
        $('#sc-list').addEventListener('click', (e) => {
            const btn = e.target.closest('[data-action]');
            if (!btn) return;
            if (btn.dataset.action === 'new') return openEditor();
            const id = Number(btn.closest('[data-id]')?.dataset.id);
            const entry = entries.find(x => x.id === id);
            if (!entry) return;
            ({ edit: () => openEditor(entry), toggle: () => toggle(entry), delete: () => remove(entry),
               up: () => move(id, -1), down: () => move(id, 1) })[btn.dataset.action]?.();
        });

        const form = $('#sc-form');
        form.addEventListener('submit', save);
        document.querySelectorAll('[data-close-editor]').forEach(b => b.addEventListener('click', closeEditor));
        document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#sc-editor').classList.contains('hidden')) closeEditor(); });
        form.addEventListener('input', (e) => {
            if (e.target.matches('[data-image-input]')) refreshThumbs(form);
            if (e.target.matches('[data-icon-input]')) {
                const preview = e.target.parentElement.querySelector('[data-icon-preview]');
                preview.innerHTML = `<i data-lucide="${esc(e.target.value.trim() || 'help-circle')}" class="w-5 h-5"></i>`;
                if (window.lucide) lucide.createIcons();
            }
        });
        form.addEventListener('change', async (e) => {
            const picker = e.target.closest('[data-upload-for]');
            if (!picker || !picker.files.length) return;
            const target = form.elements[picker.dataset.uploadFor];
            const label = picker.parentElement;
            label.classList.add('opacity-60', 'pointer-events-none');
            try {
                const urls = await ttAdmin.upload(picker.files);
                target.value = target.tagName === 'TEXTAREA'
                    ? [...target.value.split('\n').map(s => s.trim()).filter(Boolean), ...urls].join('\n')
                    : urls[0] || target.value;
                refreshThumbs(form);
                window.showToast(`${urls.length} image${urls.length === 1 ? '' : 's'} uploaded`, 'success');
            } catch (error) {
                window.showToast(`Upload failed: ${error.message}`, 'error');
            } finally {
                picker.value = '';
                label.classList.remove('opacity-60', 'pointer-events-none');
            }
        });

        load();
    });
})();
