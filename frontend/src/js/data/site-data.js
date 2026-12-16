/**
 * Loads website content managed in the admin panel (projects, internships, careers)
 * from GET /api/site/<collection>.
 *
 *   ttSiteData('projects', window.TT_PROJECTS).then(list => ...)
 *
 * Resolves to the fallback (the list in the page's data file) when the backend
 * cannot be reached, so pages never end up empty because the API is down.
 */
(function () {
    const cache = {};

    function apiBase() {
        return new Promise((resolve) => {
            const started = Date.now();
            (function wait() {
                if (typeof window.API_BASE_URL === 'string') return resolve(window.API_BASE_URL);
                if (Date.now() - started > 4000) return resolve(null);
                setTimeout(wait, 50);
            })();
        });
    }

    window.ttSiteData = function (collection, fallback = []) {
        if (!cache[collection]) {
            cache[collection] = (async () => {
                const base = await apiBase();
                if (!base) return null;
                const controller = new AbortController();
                const timer = setTimeout(() => controller.abort(), 6000);
                try {
                    const res = await fetch(`${base}/site/${encodeURIComponent(collection)}`, { signal: controller.signal });
                    if (!res.ok) return null;
                    const data = await res.json();
                    return Array.isArray(data) ? data : null;
                } catch {
                    return null;
                } finally {
                    clearTimeout(timer);
                }
            })();
        }
        return cache[collection].then(list => list || fallback || []);
    };

    // True when two lists would render the same, so pages can skip a needless re-render.
    window.ttSameList = (a, b) => JSON.stringify(a || []) === JSON.stringify(b || []);
})();
