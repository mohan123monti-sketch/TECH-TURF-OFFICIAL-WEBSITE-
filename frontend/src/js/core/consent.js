/*
 * Cookie consent + Google Analytics 4 (loaded on every public page by the SEO
 * block that scripts/seo.mjs writes into <head>).
 *
 * - Every visitor sees the cookie banner on their first visit and chooses
 *   "Accept all", "Essential only", or picks categories under "Customize".
 * - The choice is saved in a first-party cookie (tt_consent, 12 months,
 *   SameSite=Lax) with a localStorage copy, and asked again after 12 months.
 * - The GA4 Measurement ID comes from <meta name="tt-ga-id">, set in
 *   site.config.mjs. Analytics load only if one is set AND the visitor allowed them.
 * - window.ttOpenCookieSettings() reopens the choice (footer link, Cookie Policy).
 * - window.ttConsent() returns the saved choice ({ analytics, at }) or null, and a
 *   "tt:consent" event fires on window whenever the choice changes.
 */
(function () {
    'use strict';

    var KEY = 'tt_consent';
    var MAX_AGE_MS = 365 * 24 * 60 * 60 * 1000;
    var meta = document.querySelector('meta[name="tt-ga-id"]');
    var GA_ID = meta && /^G-[A-Z0-9]+$/i.test(meta.content) ? meta.content : '';

    function readCookie(name) {
        var m = document.cookie.match(new RegExp('(?:^|; )' + name + '=([^;]*)'));
        return m ? decodeURIComponent(m[1]) : null;
    }
    function valid(c) {
        return c && typeof c.analytics === 'boolean' && typeof c.at === 'number' && Date.now() - c.at < MAX_AGE_MS ? c : null;
    }
    function readChoice() {
        try {
            var fromCookie = valid(JSON.parse(readCookie(KEY) || 'null'));
            if (fromCookie) return fromCookie;
        } catch (e) { /* ignore */ }
        try { return valid(JSON.parse(localStorage.getItem(KEY) || 'null')); } catch (e) { return null; }
    }
    function saveChoice(analytics) {
        var choice = { analytics: analytics, at: Date.now() };
        var value = encodeURIComponent(JSON.stringify(choice));
        document.cookie = KEY + '=' + value + '; Max-Age=' + Math.floor(MAX_AGE_MS / 1000) + '; path=/; SameSite=Lax' +
            (location.protocol === 'https:' ? '; Secure' : '');
        try { localStorage.setItem(KEY, JSON.stringify(choice)); } catch (e) { /* ignore */ }
        try { window.dispatchEvent(new CustomEvent('tt:consent', { detail: choice })); } catch (e) { /* ignore */ }
    }
    window.ttConsent = readChoice;

    var loaded = false;
    function loadAnalytics() {
        if (!GA_ID || loaded) return;
        loaded = true;
        window['ga-disable-' + GA_ID] = false;
        window.dataLayer = window.dataLayer || [];
        window.gtag = function () { window.dataLayer.push(arguments); };
        window.gtag('consent', 'default', {
            analytics_storage: 'granted',
            ad_storage: 'denied',
            ad_user_data: 'denied',
            ad_personalization: 'denied'
        });
        window.gtag('js', new Date());
        window.gtag('config', GA_ID);
        var s = document.createElement('script');
        s.async = true;
        s.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(GA_ID);
        document.head.appendChild(s);
    }
    function stopAnalytics() {
        if (GA_ID) window['ga-disable-' + GA_ID] = true;
        if (window.gtag) window.gtag('consent', 'update', { analytics_storage: 'denied' });
        // remove Google Analytics cookies already set on this site
        var host = location.hostname;
        var domains = ['', host, '.' + host, '.' + host.split('.').slice(-2).join('.')];
        document.cookie.split(';').forEach(function (c) {
            var name = c.split('=')[0].trim();
            if (name === '_ga' || name.indexOf('_ga_') === 0 || name === '_gid') {
                domains.forEach(function (d) {
                    document.cookie = name + '=; Max-Age=0; path=/' + (d ? '; domain=' + d : '');
                });
            }
        });
    }

    // ---- banner ----
    var CSS =
        '.tt-consent{position:fixed;left:24px;bottom:24px;z-index:2147483600;width:min(420px,calc(100vw - 32px));padding:20px 20px 18px;border-radius:20px;border:1px solid rgba(255,255,255,.1);background:rgba(5,8,15,.94);backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px);box-shadow:0 24px 60px -20px rgba(0,0,0,.8);color:rgba(255,255,255,.75);font:500 14px/1.55 Inter,system-ui,sans-serif;animation:tt-consent-in .35s cubic-bezier(.22,1,.36,1)}' +
        '.tt-consent h2{margin:0 0 6px;color:#fff;font-size:15px;font-weight:800;letter-spacing:-.01em}' +
        '.tt-consent p{margin:0}' +
        '.tt-consent a{color:#fb923c;text-decoration:underline;text-underline-offset:3px}' +
        '.tt-consent-actions{display:flex;flex-wrap:wrap;gap:10px;margin-top:16px}' +
        '.tt-consent-actions button{flex:1 1 30%}' +
        '.tt-consent .tt-consent-more{border:0;background:none;color:rgba(255,255,255,.6);text-decoration:underline;text-underline-offset:3px;flex:0 0 auto;padding:11px 4px}' +
        '.tt-consent-prefs{margin-top:14px;display:grid;gap:8px}' +
        '.tt-consent-prefs[hidden]{display:none}' +
        '.tt-consent-row{display:flex;align-items:flex-start;gap:12px;padding:10px 12px;border-radius:14px;border:1px solid rgba(255,255,255,.08);background:rgba(255,255,255,.03)}' +
        '.tt-consent-row strong{display:block;color:#fff;font-size:13px}' +
        '.tt-consent-row span{font-size:12px;color:rgba(255,255,255,.55)}' +
        '.tt-consent-row input{margin-top:3px;width:18px;height:18px;accent-color:#f26522;flex:none}' +
        '.tt-consent button{flex:1;padding:11px 14px;border-radius:9999px;font:800 12px/1 Inter,system-ui,sans-serif;letter-spacing:.08em;text-transform:uppercase;cursor:pointer;transition:filter .2s,background .2s,border-color .2s}' +
        '.tt-consent .tt-consent-yes{border:0;background:linear-gradient(90deg,#ea580c,#fb923c);color:#fff}' +
        '.tt-consent .tt-consent-no{border:1px solid rgba(255,255,255,.18);background:rgba(255,255,255,.04);color:#fff}' +
        '.tt-consent button:hover{filter:brightness(1.1)}' +
        '.tt-consent button:focus-visible{outline:2px solid #fff;outline-offset:2px}' +
        '@keyframes tt-consent-in{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}' +
        '@media (max-width:640px){.tt-consent{left:16px;right:16px;bottom:16px;width:auto}}' +
        '@media (prefers-reduced-motion:reduce){.tt-consent{animation:none}}';

    function showBanner() {
        var old = document.getElementById('tt-consent');
        if (old) old.remove();
        if (!document.getElementById('tt-consent-css')) {
            var st = document.createElement('style');
            st.id = 'tt-consent-css';
            st.textContent = CSS;
            document.head.appendChild(st);
        }
        var current = readChoice();
        var box = document.createElement('div');
        box.id = 'tt-consent';
        box.className = 'tt-consent';
        box.setAttribute('role', 'dialog');
        box.setAttribute('aria-live', 'polite');
        box.setAttribute('aria-labelledby', 'tt-consent-title');
        box.innerHTML =
            '<h2 id="tt-consent-title">\uD83C\uDF6A Cookies on Tech Turf</h2>' +
            '<p>We use essential cookies to keep you signed in, remember your cart and save this choice. ' +
            'With your OK we also use analytics cookies to see how the site is used so we can improve it. ' +
            '<a href="/pages/cookie-policy.html">Cookie Policy</a></p>' +
            '<div class="tt-consent-prefs" hidden>' +
            '<label class="tt-consent-row"><input type="checkbox" checked disabled>' +
            '<div><strong>Essential</strong><span>Sign-in, cart, security and this choice. Always on.</span></div></label>' +
            '<label class="tt-consent-row"><input type="checkbox" class="tt-consent-analytics"' + (current && current.analytics ? ' checked' : '') + '>' +
            '<div><strong>Analytics</strong><span>Anonymous usage statistics (Google Analytics).</span></div></label>' +
            '</div>' +
            '<div class="tt-consent-actions">' +
            '<button type="button" class="tt-consent-no">Essential only</button>' +
            '<button type="button" class="tt-consent-yes">Accept all</button>' +
            '<button type="button" class="tt-consent-more" aria-expanded="false">Customize</button></div>';

        function decide(analytics) {
            saveChoice(analytics);
            box.remove();
            document.documentElement.classList.remove('tt-consent-open');
            if (analytics) loadAnalytics(); else stopAnalytics();
        }
        var prefs = box.querySelector('.tt-consent-prefs');
        var more = box.querySelector('.tt-consent-more');
        box.querySelector('.tt-consent-yes').addEventListener('click', function () { decide(true); });
        box.querySelector('.tt-consent-no').addEventListener('click', function () { decide(false); });
        more.addEventListener('click', function () {
            if (prefs.hidden) {
                prefs.hidden = false;
                more.setAttribute('aria-expanded', 'true');
                more.textContent = 'Save choices';
                more.classList.remove('tt-consent-more');
                more.classList.add('tt-consent-no');
            } else {
                decide(box.querySelector('.tt-consent-analytics').checked);
            }
        });
        document.body.appendChild(box);
        // The floating WhatsApp button would cover the banner's buttons while it is open.
        document.documentElement.classList.add('tt-consent-open');
        var first = box.querySelector('button');
        if (first && document.activeElement === document.body) first.focus({ preventScroll: true });
    }

    window.ttOpenCookieSettings = showBanner;

    function init() {
        var choice = readChoice();
        if (!choice) showBanner();
        else if (choice.analytics) loadAnalytics();
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();
