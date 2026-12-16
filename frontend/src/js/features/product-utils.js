/**
 * Shared product helpers for the Products page and the product details page.
 * Products come from GET /api/products (fields: id, name, description, price, stock,
 * category, branch, image_url/imageUrl, status, sku, weight, dimensions, tags, low_stock_threshold).
 */
(function () {
    const FALLBACK_IMAGE = '/assets/images/samples/3d-prototype.svg';

    /** Products marked "inactive" in the admin are hidden from the public site. */
    function isPublic(p) {
        return String(p.status || 'active').toLowerCase() !== 'inactive';
    }

    function stockOf(p) {
        return Number(p.stock ?? p.countInStock ?? 0) || 0;
    }

    /** Availability shown to visitors: key, label and colour. */
    function status(p) {
        const stock = stockOf(p);
        const low = Number(p.low_stock_threshold ?? 5);
        if (stock <= 0) return { key: 'out', label: 'Out of stock', color: '#ef4444' };
        if (stock <= low) return { key: 'low', label: `Only ${stock} left`, color: '#f59e0b' };
        return { key: 'in', label: 'In stock', color: '#22c55e' };
    }

    function image(p) {
        return p.imageUrl || p.image_url || FALLBACK_IMAGE;
    }

    function price(p) {
        const n = Number(p.price);
        if (!isFinite(n) || n <= 0) return 'Price on request';
        return '₹' + n.toLocaleString('en-IN', { maximumFractionDigits: 2 });
    }

    function tags(p) {
        if (Array.isArray(p.tags)) return p.tags;
        try { const t = JSON.parse(p.tags); if (Array.isArray(t)) return t; } catch (e) { /* comma list */ }
        return String(p.tags || '').split(',').map(t => t.trim()).filter(Boolean);
    }

    /** Specification rows: any `specifications` object/JSON first, then the standard product fields. */
    function specs(p) {
        const rows = [];
        let extra = p.specifications;
        if (typeof extra === 'string') { try { extra = JSON.parse(extra); } catch (e) { extra = null; } }
        if (extra && typeof extra === 'object') Object.entries(extra).forEach(([k, v]) => { if (v !== '' && v != null) rows.push([k, String(v)]); });
        if (p.category) rows.push(['Category', p.category]);
        if (p.branch) rows.push(['Division', p.branch]);
        if (p.sku) rows.push(['SKU', p.sku]);
        if (Number(p.weight) > 0) rows.push(['Weight', `${p.weight} kg`]);
        if (p.dimensions) rows.push(['Dimensions', p.dimensions]);
        rows.push(['Availability', status(p).label]);
        return rows;
    }

    window.ttProduct = { FALLBACK_IMAGE, isPublic, stockOf, status, image, price, tags, specs };
})();
