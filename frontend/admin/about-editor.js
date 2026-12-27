/**
 * Admin editor for the public About Us page (/pages/about.html).
 *
 * The page's built-in text and this form's fields live in /src/js/data/about-data.js.
 * This editor loads the saved version (GET /api/content/about), shows a form per section and
 * saves the whole page with PUT /api/content/about. The About page merges it over the defaults.
 */
(function () {
    'use strict';

    const PAGE_ID = 'about';
    const { sections: SECTIONS, parasHelp: PARAS_HELP, icons: ICON_SUGGESTIONS } = window.TT_ABOUT_FORM; // src/js/data/about-data.js

    const esc = (v) => window.ttAdmin.esc(v);
    const clone = (v) => JSON.parse(JSON.stringify(v));
    const getPath = (obj, path) => path.split('.').reduce((o, k) => (o == null ? o : o[k]), obj);
    const setPath = (obj, path, value) => {
        const keys = path.split('.');
        const last = keys.pop();
        keys.reduce((o, k) => (o[k] = o[k] || {}), obj)[last] = value;
    };
    const titleOf = ({ title }, item) => {
        const parts = title.keys.map((k) => item[k]).filter(Boolean);
        return (title.join ? parts.join(title.join) : parts[0]) || title.empty;
    };
    const fieldsOf = (section) => section.fields.flatMap((f) => f.row || [f]);
    const parseParas = (text) => String(text).split(/\n\s*\n/).map((p) => p.replace(/\s*\n\s*/g, ' ').trim()).filter(Boolean);

    let content = null;      // what the form shows
    let savedJson = '';      // last saved version, to know what changed
    let activeId = SECTIONS[0].id;
    let saving = false;

    const $ = (id) => document.getElementById(id);

    function sectionChanged(section) {
        if (!content) return false;
        const saved = JSON.parse(savedJson);
        return fieldsOf(section).some((f) => JSON.stringify(getPath(content, f.path)) !== JSON.stringify(getPath(saved, f.path)));
    }
    const isDirty = () => content && JSON.stringify(content) !== savedJson;

    function updateStatus(message) {
        const dirty = isDirty();
        $('ae-save').disabled = !dirty || saving;
        $('ae-discard').disabled = !dirty || saving;
        const status = $('ae-status');
        status.classList.toggle('is-dirty', dirty && !message);
        status.textContent = message || (dirty ? 'You have unsaved changes.' : 'All changes saved.');
        // Dots in the section list mark sections with unsaved edits.
        SECTIONS.forEach((s) => {
            const btn = document.querySelector(`#ae-nav [data-section="${s.id}"]`);
            if (!btn) return;
            const has = sectionChanged(s);
            let dot = btn.querySelector('.ae-dot');
            if (has && !dot) { dot = document.createElement('span'); dot.className = 'ae-dot'; dot.title = 'Unsaved changes'; btn.appendChild(dot); }
            if (!has && dot) dot.remove();
        });
    }

    function renderNav() {
        $('ae-nav').innerHTML = SECTIONS.map((s) => `
            <button type="button" data-section="${s.id}" class="${s.id === activeId ? 'is-active' : ''}" aria-current="${s.id === activeId ? 'true' : 'false'}">
                <i data-lucide="${s.icon}"></i>${esc(s.name)}
            </button>`).join('');
    }

    // ---------- Form controls ----------
    const inputId = (path) => `ae-f-${path.replace(/[^a-z0-9]/gi, '-')}`;

    function control(field, value, path) {
        const id = inputId(path);
        const attrs = `id="${id}" data-path="${esc(path)}" data-type="${field.type}"`;
        const max = field.maxlength ? ` maxlength="${field.maxlength}"` : '';
        switch (field.type) {
            case 'textarea':
                return `<textarea ${attrs} class="tt-admin-input" rows="${field.rows || 3}">${esc(value)}</textarea>`;
            case 'paras':
                return `<textarea ${attrs} class="tt-admin-input" rows="${field.rows || 6}">${esc((value || []).join('\n\n'))}</textarea>`;
            case 'url':
                return `<input ${attrs} type="url" class="tt-admin-input" placeholder="https://…" value="${esc(value)}">`;
            case 'icon':
                return `<div class="ae-icon-input"><span class="ae-icon-preview"><i data-lucide="${esc(value || 'sparkles')}"></i></span>
                    <input ${attrs} type="text" class="tt-admin-input" list="ae-icons" value="${esc(value)}" placeholder="e.g. rocket" spellcheck="false" autocomplete="off"></div>`;
            case 'image':
                return `<div class="ae-image">
                    ${value ? `<img src="${esc(value)}" alt="">` : '<span class="ae-image-empty"><i data-lucide="image" class="w-5 h-5"></i></span>'}
                    <input ${attrs} type="text" class="tt-admin-input" value="${esc(value)}" placeholder="Upload a photo or paste its link">
                    <label class="tt-admin-btn-secondary cursor-pointer shrink-0"><i data-lucide="upload" class="w-4 h-4"></i> Upload
                        <input type="file" accept="image/*" class="hidden" data-upload-for="${id}"></label>
                    ${value ? `<button type="button" class="tt-admin-icon-btn" data-clear-for="${id}" title="Remove photo" aria-label="Remove photo"><i data-lucide="x" class="w-4 h-4"></i></button>` : ''}
                </div>`;
            default:
                return `<input ${attrs} type="text" class="tt-admin-input" value="${esc(value)}"${max}>`;
        }
    }

    function fieldBlock(field) {
        if (field.row) return `<div class="ae-field ae-row">${field.row.map((f) => `<div>${fieldBlock(f)}</div>`).join('')}</div>`;
        const value = getPath(content, field.path);
        if (field.type === 'list') return listBlock(field, value || []);
        const help = field.type === 'paras' ? PARAS_HELP : field.help;
        return `<div class="ae-field">
            <label class="tt-admin-label" for="${inputId(field.path)}">${esc(field.label)}</label>
            ${control(field, value, field.path)}
            ${help ? `<p class="tt-admin-help">${esc(help)}</p>` : ''}
        </div>`;
    }

    function listBlock(field, items) {
        const n = items.length;
        const cards = items.map((item, i) => `
            <div class="ae-item">
                <div class="ae-item-head">
                    <span class="tt-admin-chip">${i + 1}</span>
                    <span class="ae-item-title">${esc(titleOf(field, item))}</span>
                    <button type="button" class="tt-admin-icon-btn" data-list="${field.path}" data-move="${i}" data-dir="-1" ${i === 0 ? 'disabled' : ''} title="Move up" aria-label="Move up"><i data-lucide="arrow-up" class="w-4 h-4"></i></button>
                    <button type="button" class="tt-admin-icon-btn" data-list="${field.path}" data-move="${i}" data-dir="1" ${i === n - 1 ? 'disabled' : ''} title="Move down" aria-label="Move down"><i data-lucide="arrow-down" class="w-4 h-4"></i></button>
                    <button type="button" class="tt-admin-icon-btn tt-admin-btn-danger" data-list="${field.path}" data-remove="${i}" title="Remove" aria-label="Remove"><i data-lucide="trash-2" class="w-4 h-4"></i></button>
                </div>
                <div class="ae-item-grid">
                    ${field.item.map((f) => {
                        const path = `${field.path}.${i}.${f.key}`;
                        return `<div class="${f.wide ? 'ae-wide' : ''}">
                            <label class="tt-admin-label" for="${inputId(path)}">${esc(f.label)}</label>
                            ${control(f, item[f.key] ?? '', path)}
                        </div>`;
                    }).join('')}
                </div>
            </div>`).join('');
        return `<div class="ae-field">
            <div class="flex items-center justify-between gap-3 mb-3">
                <span class="tt-admin-label" style="margin:0">${esc(field.label)} <span class="text-white/30">(${n})</span></span>
                <button type="button" class="tt-admin-btn-secondary" data-add="${field.path}" ${n >= field.max ? 'disabled' : ''}><i data-lucide="plus" class="w-4 h-4"></i> ${esc(field.addLabel)}</button>
            </div>
            ${cards || '<p class="tt-admin-help">Nothing here yet. This part of the page is hidden until you add something.</p>'}
        </div>`;
    }

    function renderPanel() {
        const section = SECTIONS.find((s) => s.id === activeId);
        $('ae-panel').innerHTML = `
            <h2 class="tt-admin-panel-title text-lg">${esc(section.name)}</h2>
            ${section.help ? `<p class="tt-admin-help mb-6">${esc(section.help)}</p>` : '<div class="mb-6"></div>'}
            ${section.fields.map(fieldBlock).join('')}`;
        if (window.lucide) window.lucide.createIcons();
    }

    function findListField(path) {
        for (const s of SECTIONS) for (const f of fieldsOf(s)) if (f.path === path) return f;
        return null;
    }

    // ---------- Events ----------
    function onInput(event) {
        const el = event.target;
        const path = el.dataset && el.dataset.path;
        if (!path) return;
        const value = el.dataset.type === 'paras' ? parseParas(el.value) : el.value;
        setPath(content, path, value);
        if (el.dataset.type === 'icon') {
            const preview = el.parentElement.querySelector('.ae-icon-preview');
            if (preview) { preview.innerHTML = `<i data-lucide="${esc(el.value.trim() || 'sparkles')}"></i>`; window.lucide && window.lucide.createIcons({ root: preview }); }
        }
        // Keep the card title in step with what is typed.
        const card = el.closest('.ae-item');
        if (card) {
            const m = path.match(/^(.*)\.(\d+)\.[^.]+$/);
            const field = m && findListField(m[1]);
            if (field) card.querySelector('.ae-item-title').textContent = titleOf(field, getPath(content, `${m[1]}.${m[2]}`));
        }
        updateStatus();
    }

    async function onUpload(input) {
        const target = $(input.dataset.uploadFor);
        if (!input.files.length || !target) return;
        try {
            updateStatus('Uploading photo…');
            const [url] = await window.ttAdmin.upload(input.files);
            if (!url) throw new Error('The upload did not return a link.');
            setPath(content, target.dataset.path, url);
            renderPanel();
            updateStatus();
        } catch (err) {
            window.showToast(err.message || 'Upload failed', 'error');
            updateStatus();
        }
    }

    function onClick(event) {
        const nav = event.target.closest('#ae-nav [data-section]');
        if (nav) {
            activeId = nav.dataset.section;
            renderNav();
            renderPanel();
            updateStatus();
            $('ae-scroll').scrollTo({ top: 0 });
            return;
        }
        const btn = event.target.closest('button');
        if (!btn) return;
        if (btn.dataset.add) {
            const field = findListField(btn.dataset.add);
            const list = getPath(content, field.path) || [];
            list.push(clone(field.blank));
            setPath(content, field.path, list);
            renderPanel();
            updateStatus();
            const cards = document.querySelectorAll('#ae-panel .ae-item');
            const last = [...cards].filter((c) => c.querySelector(`[data-list="${field.path}"]`)).pop();
            if (last) { last.scrollIntoView({ block: 'center', behavior: 'smooth' }); last.querySelector('input, textarea')?.focus({ preventScroll: true }); }
        } else if (btn.dataset.remove !== undefined) {
            const list = getPath(content, btn.dataset.list);
            const i = Number(btn.dataset.remove);
            const field = findListField(btn.dataset.list);
            if (!confirm(`Remove "${titleOf(field, list[i])}"?`)) return;
            list.splice(i, 1);
            renderPanel();
            updateStatus();
        } else if (btn.dataset.move !== undefined) {
            const list = getPath(content, btn.dataset.list);
            const i = Number(btn.dataset.move);
            const j = i + Number(btn.dataset.dir);
            if (j < 0 || j >= list.length) return;
            [list[i], list[j]] = [list[j], list[i]];
            renderPanel();
            updateStatus();
        } else if (btn.dataset.clearFor) {
            const target = $(btn.dataset.clearFor);
            setPath(content, target.dataset.path, '');
            renderPanel();
            updateStatus();
        }
    }

    async function save() {
        if (!isDirty() || saving) return;
        saving = true;
        updateStatus('Saving…');
        try {
            await window.ttAdmin.api(`/content/${PAGE_ID}`, { method: 'PUT', body: { sections: content } });
            savedJson = JSON.stringify(content);
            saving = false;
            updateStatus('Saved. The About Us page now shows these changes.');
            window.showToast('About Us page saved', 'success');
        } catch (err) {
            saving = false;
            updateStatus();
            window.showToast(err.message || 'Could not save the page', 'error');
        }
    }

    function resetSection() {
        const section = SECTIONS.find((s) => s.id === activeId);
        if (!confirm(`Put the "${section.name}" section back to the original website text? You can still discard this before saving.`)) return;
        fieldsOf(section).forEach((f) => setPath(content, f.path, clone(getPath(window.TT_ABOUT_DEFAULTS, f.path))));
        renderPanel();
        updateStatus();
    }

    function discard() {
        if (!confirm('Discard all unsaved changes?')) return;
        content = JSON.parse(savedJson);
        renderPanel();
        updateStatus();
    }

    async function init() {
        if (!window.TT_ABOUT_DEFAULTS || !window.ttAdmin) return;
        $('ae-icons').innerHTML = ICON_SUGGESTIONS.map((n) => `<option value="${n}"></option>`).join('');
        renderNav();
        try {
            const data = await window.ttAdmin.api(`/content/${PAGE_ID}`);
            content = window.ttMergeAbout(data.sections || {});
            savedJson = JSON.stringify(content);
            renderPanel();
            updateStatus(data.updatedAt ? `Last saved ${window.ttAdmin.date(data.updatedAt, true)}.` : 'Showing the original website text. Nothing has been changed yet.');
        } catch (err) {
            $('ae-panel').innerHTML = `<p class="text-red-300 text-sm">Could not load the page content: ${esc(err.message)}</p>`;
            $('ae-status').textContent = 'Not loaded.';
            return;
        }

        const panel = $('ae-panel');
        panel.addEventListener('input', onInput);
        panel.addEventListener('change', (e) => { if (e.target.dataset.uploadFor) onUpload(e.target); });
        document.addEventListener('click', onClick);
        $('ae-save').addEventListener('click', save);
        $('ae-reset').addEventListener('click', resetSection);
        $('ae-discard').addEventListener('click', discard);
        document.addEventListener('keydown', (e) => {
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); save(); }
        });
        window.addEventListener('beforeunload', (e) => { if (isDirty()) { e.preventDefault(); e.returnValue = ''; } });
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();
