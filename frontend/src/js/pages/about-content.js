/**
 * About Us page content.
 *
 * The built-in text is TT_ABOUT_DEFAULTS in src/js/data/about-data.js, which must load first.
 * Staff edit the page in the admin panel (admin/about-editor.html) or the Workspace; their
 * version is saved with PUT /api/content/about and replaces the defaults field by field.
 * The admin editor loads this file too, for ttMergeAbout.
 *
 * On the About page, elements are filled from the content by attribute:
 *   data-about="hero.title1"          plain text (hidden when the text is empty)
 *   data-about-paras="story.paragraphs" one <p> per paragraph; **word** becomes bold
 * and the lists (stats, founder, leaders, principles, values, philosophy, journey) are drawn
 * into their containers.
 */
(function () {
    'use strict';

    const DEFAULTS = window.TT_ABOUT_DEFAULTS; // src/js/data/about-data.js

    const isObject = (v) => v && typeof v === 'object' && !Array.isArray(v);

    // Saved values win over defaults; a saved list replaces the whole default list.
    function merge(defaults, saved) {
        if (!isObject(saved)) return defaults;
        const out = {};
        Object.keys(defaults).forEach((key) => {
            const d = defaults[key];
            const s = saved[key];
            if (isObject(d)) out[key] = merge(d, s);
            else if (Array.isArray(d)) out[key] = Array.isArray(s) ? s : d;
            else out[key] = typeof s === 'string' ? s : d;
        });
        return out;
    }

    window.ttMergeAbout = (saved) => merge(DEFAULTS, saved);

    // ------------------------------------------------------------------
    // Rendering (About page only)
    // ------------------------------------------------------------------
    const root = document.getElementById('tt-about');
    if (!root) return;

    const CACHE_KEY = 'tt_about_content_v1';
    const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const rich = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<strong class="text-white">$1</strong>');
    // Only web links and site paths; anything else (e.g. "javascript:") is dropped.
    const safeUrl = (u) => {
        const v = String(u || '').trim();
        return /^https?:\/\//i.test(v) || (/^\/[^/]/.test(v)) || /^uploads\//.test(v) ? v : '';
    };
    const iconName = (v) => (/^[a-z0-9-]{1,40}$/.test(String(v || '')) ? v : 'sparkles');
    const get = (obj, path) => path.split('.').reduce((o, k) => (o == null ? o : o[k]), obj);
    const accent = 'style="color:#F26522"';
    const initials = (name) => String(name || '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || 'TT';
    const byId = (id) => document.getElementById(id);

    function render(c, animate) {
        // On a re-render (saved content arriving after the first paint) items appear at once
        // instead of fading in a second time.
        const rv = animate ? 'reveal-hidden' : 'reveal-hidden reveal-active';

        root.querySelectorAll('[data-about]').forEach((el) => {
            const text = String(get(c, el.dataset.about) ?? '');
            el.textContent = text;
            el.hidden = !text.trim();
        });
        root.querySelectorAll('[data-about-paras]').forEach((el) => {
            const list = (get(c, el.dataset.aboutParas) || []).filter((p) => String(p).trim());
            el.innerHTML = list.map((p) => `<p>${rich(p)}</p>`).join('');
            el.hidden = !list.length;
        });

        byId('story-stats').innerHTML = c.stats.map((s) => `
            <div class="iphone-glass p-8 rounded-[2.5rem] border border-white/5">
                <i data-lucide="${iconName(s.icon)}" class="w-6 h-6 mb-5" ${accent}></i>
                <p class="text-2xl md:text-3xl font-black text-white tracking-tight mb-1">${esc(s.value)}</p>
                <p class="text-xs uppercase tracking-widest text-white/50">${esc(s.label)}</p>
            </div>`).join('');

        const f = c.founder;
        const fPhoto = safeUrl(f.photo);
        const fLink = safeUrl(f.linkedin);
        byId('founder-card').innerHTML = `
            ${fPhoto
                ? `<img src="${esc(fPhoto)}" alt="${esc(f.name)}" class="w-32 h-32 mx-auto mb-8 rounded-[2.5rem] object-cover border border-white/10" loading="lazy">`
                : `<div class="tt-avatar-initials" aria-hidden="true">${esc(initials(f.name))}</div>`}
            <h3 class="text-3xl font-black text-white uppercase tracking-tight mb-2">${esc(f.name)}</h3>
            <p class="text-[10px] font-black uppercase tracking-[0.3em] mb-6" ${accent}>${esc(f.role)}</p>
            <p class="text-gray-400 text-sm leading-relaxed">${esc(f.text)}</p>
            ${fLink ? `<a href="${esc(fLink)}" target="_blank" rel="noopener noreferrer" class="tt-chip mt-8 inline-flex self-center">LinkedIn <i data-lucide="arrow-up-right" class="w-3.5 h-3.5"></i></a>` : ''}`;

        byId('leaders-grid').innerHTML = c.leaders.map((l, i) => {
            const photo = safeUrl(l.photo);
            const link = safeUrl(l.linkedin);
            return `
            <article class="iphone-glass p-10 text-center rounded-[3rem] border border-white/5 shadow-2xl hover-lift ${rv} flex flex-col" style="transition-delay: ${i * 0.1}s;">
                ${photo
                    ? `<img src="${esc(photo)}" alt="${esc(l.name || l.role)}" class="w-28 h-28 mx-auto mb-7 rounded-[2.25rem] object-cover border border-white/10" loading="lazy">`
                    : `<div class="tt-avatar-initials tt-avatar-sm" aria-hidden="true">${esc(l.name ? initials(l.name) : (l.badge || initials(l.role)))}</div>`}
                <h3 class="text-2xl font-black text-white uppercase tracking-tight mb-2">${esc(l.name || l.role)}</h3>
                <p class="text-[10px] font-black uppercase tracking-[0.3em] mb-5" ${accent}>${l.name ? esc(l.role) : 'Profile coming soon'}</p>
                <p class="text-gray-400 text-sm leading-relaxed">${esc(l.text)}</p>
                ${link ? `<a href="${esc(link)}" target="_blank" rel="noopener noreferrer" class="tt-chip mt-7 inline-flex self-center">LinkedIn <i data-lucide="arrow-up-right" class="w-3.5 h-3.5"></i></a>` : ''}
            </article>`;
        }).join('');
        byId('leaders-block').hidden = !c.leaders.length;

        byId('principles').innerHTML = c.leadership.principles.map((p) => `
            <div class="iphone-glass p-6 rounded-2xl border border-white/5">
                <i data-lucide="${iconName(p.icon)}" class="w-5 h-5 mb-3" ${accent}></i>
                <p class="text-white font-bold text-sm leading-snug">${esc(p.text)}</p>
            </div>`).join('');

        const featureCard = (x, i, cols) => `
            <article class="iphone-glass p-10 rounded-[2.5rem] border border-white/5 hover-lift ${rv}" style="transition-delay: ${(i % cols) * 0.08}s;">
                <div class="w-12 h-12 rounded-2xl iphone-glass flex items-center justify-center border border-white/10 mb-6">
                    <i data-lucide="${iconName(x.icon)}" class="w-5 h-5" ${accent}></i>
                </div>
                <h3 class="text-xl font-black text-white uppercase tracking-tight mb-3">${esc(x.title)}</h3>
                <p class="text-gray-400 text-sm leading-relaxed">${esc(x.text)}</p>
            </article>`;
        byId('values-grid').innerHTML = c.values.items.map((v, i) => featureCard(v, i, 3)).join('');
        byId('philosophy-grid').innerHTML = c.philosophy.items.map((v, i) => featureCard(v, i, 4)).join('');

        byId('journey-list').innerHTML = c.journey.items.map((j, i) => `
            <li class="${rv}" style="transition-delay: ${Math.min(i, 4) * 0.06}s;">
                <div class="iphone-glass p-8 md:p-10 rounded-[2.5rem] border border-white/5">
                    <p class="text-[10px] font-black uppercase tracking-[0.3em] mb-3" ${accent}>${esc(j.year)}</p>
                    <h3 class="text-xl md:text-2xl font-black text-white uppercase tracking-tight mb-3">${esc(j.title)}</h3>
                    <p class="text-gray-400 text-sm md:text-base leading-relaxed">${esc(j.text)}</p>
                </div>
            </li>`).join('');

        // Sections whose list was emptied by the admin are hidden.
        byId('values').hidden = !c.values.items.length;
        byId('philosophy').hidden = !c.philosophy.items.length;
        byId('journey').hidden = !c.journey.items.length;

        if (window.lucide) window.lucide.createIcons();
        if (!animate && typeof window.handleScrollReveal === 'function') window.handleScrollReveal();
    }

    // First paint: the last saved version this browser saw (or the defaults), so returning
    // visitors don't see the text change a moment after the page opens.
    let cached = null;
    try { cached = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null'); } catch { cached = null; }
    let shown = JSON.stringify(cached || {});
    render(merge(DEFAULTS, cached), true);

    async function refresh() {
        const base = window.API_BASE_URL || '/api';
        try {
            const res = await fetch(`${base}/content/about`, { cache: 'no-cache' });
            if (!res.ok) return;
            const data = await res.json();
            const saved = isObject(data.sections) ? data.sections : {};
            const json = JSON.stringify(saved);
            try { localStorage.setItem(CACHE_KEY, json); } catch { /* storage full or blocked */ }
            if (json !== shown) {
                shown = json;
                render(merge(DEFAULTS, saved), false);
            }
        } catch { /* offline or API down: keep what is shown */ }
    }
    // layout.js (deferred) sets API_BASE_URL before DOMContentLoaded.
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', refresh);
    else refresh();
})();
