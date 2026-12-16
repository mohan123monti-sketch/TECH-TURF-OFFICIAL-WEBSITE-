/**
 * About Us page content.
 *
 * TT_ABOUT_DEFAULTS is the page's built-in text. Admins edit the page in the admin panel
 * (admin/about-editor.html); their version is saved with PUT /api/content/about and replaces
 * these defaults field by field. The admin editor loads this file too, for the defaults.
 *
 * On the About page, elements are filled from the content by attribute:
 *   data-about="hero.title1"          plain text (hidden when the text is empty)
 *   data-about-paras="story.paragraphs" one <p> per paragraph; **word** becomes bold
 * and the lists (stats, founder, leaders, principles, values, philosophy, journey) are drawn
 * into their containers.
 */
(function () {
    'use strict';

    const DEFAULTS = {
        hero: {
            chip: 'About Us',
            title1: 'Building Technology',
            title2: 'for Tomorrow',
            tagline: 'Ideas to Orbit · Innovation to Impact',
            description: 'Tech Turf is an innovation-driven technology company founded in 2025 with a vision to transform ideas into meaningful technological solutions.'
        },
        intro: {
            paragraphs: [
                'We bring together engineering, creativity, research and digital innovation to build technologies that address real-world challenges.',
                'From aerospace engineering and product development to software solutions and digital services, Tech Turf explores the possibilities of technology across multiple domains.',
                'We believe every great innovation begins with an idea, grows through experimentation and becomes reality through determination.'
            ],
            highlight1: 'We don’t just imagine the future.',
            highlight2: 'We work to build it.'
        },
        stats: [
            { icon: 'calendar', value: '2025', label: 'Founded' },
            { icon: 'map-pin', value: 'Coimbatore', label: 'India' },
            { icon: 'layers', value: '4', label: 'Divisions' },
            { icon: 'rocket', value: 'Ideas to Orbit', label: 'Our promise' }
        ],
        story: {
            label: 'Our Story',
            title1: 'The Beginning',
            title2: 'of an Idea',
            paragraphs: [
                'Tech Turf began in 2025 with a simple belief: great ideas deserve the opportunity to become reality.',
                'What started as an ambition to explore technology and engineering evolved into a growing innovation-driven company. With an interest in aerospace, product development and digital technologies, we started building a platform where creativity meets engineering.',
                'Our journey is driven by curiosity, experimentation and the determination to create something meaningful.',
                'Today, Tech Turf continues to explore new possibilities, develop innovative solutions and work towards building technologies that can make a difference.'
            ],
            closing: 'From a small idea to a bigger ambition, our journey has only begun.'
        },
        leadership: {
            label: 'Founder & Leadership',
            title1: 'Leadership',
            title2: 'driven by vision',
            paragraphs: [
                'Tech Turf was founded in 2025 by **Mohanaprasad J**, with the ambition of building a technology company that explores innovation across multiple industries.',
                'Driven by an interest in aerospace engineering, emerging technologies and entrepreneurship, the founder established Tech Turf as a platform for transforming ideas into practical solutions.'
            ],
            philosophyLabel: 'Our leadership philosophy',
            principles: [
                { icon: 'infinity', text: 'Think beyond limitations.' },
                { icon: 'flask-conical', text: 'Build through experimentation.' },
                { icon: 'compass', text: 'Lead through innovation.' }
            ],
            closing: 'We believe leadership is not just about creating an organisation; it is about creating opportunities for people to learn, experiment and build the future together.',
            teamLabel: 'Core Team'
        },
        founder: {
            name: 'Mohanaprasad J',
            role: 'Founder & CEO',
            photo: '',
            linkedin: '',
            text: 'Founded Tech Turf in 2025, driven by an interest in aerospace engineering, emerging technologies and entrepreneurship.'
        },
        // While a leader's name is empty the card shows "Profile coming soon" and the badge letters.
        leaders: [
            { role: 'Team 1 Leader', badge: 'T1', name: '', photo: '', linkedin: '', text: 'Leads Team 1, guiding engineers and interns from idea to delivery.' },
            { role: 'Team 2 Leader', badge: 'T2', name: '', photo: '', linkedin: '', text: 'Leads Team 2, keeping projects on track and quality high.' },
            { role: 'HR', badge: 'HR', name: '', photo: '', linkedin: '', text: 'Looks after hiring, internships and the people who make Tech Turf work.' }
        ],
        mission: {
            title1: 'Our',
            title2: 'Mission',
            paragraphs: [
                'To develop innovative, reliable and impactful technological solutions by combining engineering excellence, creative thinking and emerging technologies.',
                'We aim to empower individuals, businesses and communities through technology while building an environment where ideas can grow into meaningful innovations.'
            ]
        },
        vision: {
            title1: 'Our',
            title2: 'Vision',
            paragraphs: [
                'To become a globally recognised technology and innovation company, contributing to the advancement of aerospace, intelligent systems, digital technologies and next-generation products.',
                'We envision a future where Tech Turf becomes a platform for groundbreaking ideas, engineering excellence and technologies that shape tomorrow.'
            ]
        },
        values: {
            label: 'Our Core Values',
            title1: 'The principles',
            title2: 'that drive us',
            items: [
                { icon: 'lightbulb', title: 'Innovation', text: 'We continuously explore new possibilities, challenge conventional thinking and turn creative ideas into practical solutions.' },
                { icon: 'shield-check', title: 'Integrity', text: 'We believe in honesty, transparency and responsibility in everything we build and deliver.' },
                { icon: 'award', title: 'Excellence', text: 'We strive for quality, precision and continuous improvement in every project.' },
                { icon: 'users', title: 'Collaboration', text: 'We believe great innovations are built by people who share knowledge, work together and grow together.' },
                { icon: 'search', title: 'Curiosity', text: 'We encourage questioning, learning, experimentation and the courage to explore the unknown.' },
                { icon: 'target', title: 'Impact', text: 'We focus on creating technology that serves a purpose and makes a meaningful difference.' }
            ]
        },
        philosophy: {
            label: 'Our Philosophy',
            title1: 'Dream. Innovate.',
            title2: 'Inspire. Ignite.',
            subtitle: 'Four words. One philosophy. An endless pursuit of innovation.',
            items: [
                { icon: 'sparkles', title: 'Dream', text: 'Every breakthrough begins with a dream. We encourage bold thinking and the imagination to explore what is possible.' },
                { icon: 'cpu', title: 'Innovate', text: 'Ideas become powerful when they are transformed into reality. We experiment, engineer and develop solutions that move technology forward.' },
                { icon: 'heart-handshake', title: 'Inspire', text: 'We believe innovation should create inspiration. Through our work, we aim to encourage the next generation of creators, engineers and innovators.' },
                { icon: 'flame', title: 'Ignite', text: 'We turn inspiration into action. We take initiative, build with purpose and create opportunities for a better tomorrow.' }
            ]
        },
        journey: {
            label: 'Our Journey',
            title1: 'Every milestone',
            title2: 'begins with an idea',
            // Oldest first.
            items: [
                { year: '2025', title: 'The Foundation', text: 'Tech Turf was established with a vision to explore aerospace, technology, product development and digital innovation.' },
                { year: '2025', title: 'Exploring Innovation', text: 'We began developing our ideas through engineering experiments, aerospace projects, digital services and early-stage product concepts.' },
                { year: '2026', title: 'Building the Future', text: 'We expanded our focus towards intelligent systems, AI-powered solutions, robotics, software development and collaborative innovation.' },
                { year: '2026', title: 'A New Chapter', text: 'With growing ambitions and a stronger vision, Tech Turf continues to develop its capabilities, expand its projects and work towards a global presence.' },
                { year: 'Beyond', title: 'The Future We Build', text: 'Our journey continues towards creating impactful technologies, exploring new industries and turning ambitious ideas into reality.' }
            ]
        },
        team: { label: 'The Team' },
        cta: {
            title1: 'The future',
            title2: 'starts here',
            paragraphs: [
                'We are a team of thinkers, creators, engineers and innovators driven by one shared ambition: to build something that matters.',
                'At Tech Turf, we believe the future belongs to those who dare to dream, have the courage to innovate and take action to make it happen.'
            ],
            footer: 'Tech Turf · Ideas to Orbit'
        }
    };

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

    window.TT_ABOUT_DEFAULTS = DEFAULTS;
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
