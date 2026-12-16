// /api/site/:collection — projects, internships and careers shown on the website.
// Visitors get the visible entries; staff with the section's permission manage them.
import express from 'express';
import { protect, requirePermission } from '../middleware/auth-middleware.js';
import {
    COLLECTIONS, STATUSES, cleanEntry, toPublic, toAdmin, uniqueSlug, ensureSiteSeed
} from '../config/site-collections.js';

const router = express.Router();

// Resolve the section name and make sure its starting content is in the database.
router.param('collection', async (req, res, next, name) => {
    if (!Object.hasOwn(COLLECTIONS, name)) return res.status(404).json({ message: 'Unknown section' });
    req.collection = name;
    req.collectionDef = COLLECTIONS[name];
    try { await ensureSiteSeed(req.db); } catch (error) { console.error('[site] seed failed:', error.message); }
    next();
});

const allow = (req, res, next) => requirePermission(req.collectionDef.permission)(req, res, next);
const findEntry = (req) => req.db.get('SELECT * FROM site_entries WHERE id = ? AND collection = ?', [req.params.id, req.collection]);

// Public list (visible entries only), in the order set in the admin panel.
router.get('/:collection', async (req, res) => {
    try {
        const rows = await req.db.all(
            "SELECT * FROM site_entries WHERE collection = ? AND status = 'published' ORDER BY sort_order ASC, id ASC",
            [req.collection]);
        res.set('Cache-Control', 'no-store');
        res.json(rows.map(toPublic));
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

// Admin: the form definition and every entry, including hidden ones.
router.get('/:collection/manage', protect, allow, async (req, res) => {
    try {
        const rows = await req.db.all('SELECT * FROM site_entries WHERE collection = ? ORDER BY sort_order ASC, id ASC', [req.collection]);
        const { label, singular, statusLabels, fields, listColumns } = req.collectionDef;
        res.json({ collection: req.collection, label, singular, statusLabels, fields, listColumns, entries: rows.map(toAdmin) });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

router.post('/:collection', protect, allow, async (req, res) => {
    const { data, error } = cleanEntry(req.collection, req.body?.data);
    if (error) return res.status(400).json({ message: error });
    const status = STATUSES.includes(req.body?.status) ? req.body.status : 'published';
    try {
        const slug = await uniqueSlug(req.db, req.collection, req.body?.slug || data.title);
        const last = await req.db.get('SELECT MAX(sort_order) AS m FROM site_entries WHERE collection = ?', [req.collection]);
        const result = await req.db.run(
            'INSERT INTO site_entries (collection, slug, data, status, sort_order) VALUES (?, ?, ?, ?, ?)',
            [req.collection, slug, JSON.stringify(data), status, (last?.m ?? -1) + 1]);
        const row = await req.db.get('SELECT * FROM site_entries WHERE id = ?', [result.lastID]);
        res.status(201).json(toAdmin(row));
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
});

// Save the order shown in the admin list: { ids: [3, 1, 2] }.
router.put('/:collection/order', protect, allow, async (req, res) => {
    const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(Number).filter(Number.isInteger) : null;
    if (!ids || ids.length > 500) return res.status(400).json({ message: 'Send the entry ids in their new order.' });
    try {
        for (const [i, id] of ids.entries()) {
            // eslint-disable-next-line no-await-in-loop
            await req.db.run('UPDATE site_entries SET sort_order = ? WHERE id = ? AND collection = ?', [i, id, req.collection]);
        }
        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

router.put('/:collection/:id', protect, allow, async (req, res) => {
    try {
        const existing = await findEntry(req);
        if (!existing) return res.status(404).json({ message: 'Not found' });

        // A status-only change (the Show / Hide switch) keeps the saved fields.
        let data = existing.data;
        if (req.body?.data !== undefined) {
            const cleaned = cleanEntry(req.collection, req.body.data);
            if (cleaned.error) return res.status(400).json({ message: cleaned.error });
            data = JSON.stringify(cleaned.data);
        }
        const status = req.body?.status === undefined ? existing.status : req.body.status;
        if (!STATUSES.includes(status)) return res.status(400).json({ message: 'Unknown status' });
        const slug = req.body?.slug && req.body.slug !== existing.slug
            ? await uniqueSlug(req.db, req.collection, req.body.slug, existing.id)
            : existing.slug;

        await req.db.run('UPDATE site_entries SET data = ?, status = ?, slug = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
            [data, status, slug, existing.id]);
        res.json(toAdmin(await req.db.get('SELECT * FROM site_entries WHERE id = ?', [existing.id])));
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

router.delete('/:collection/:id', protect, allow, async (req, res) => {
    try {
        const existing = await findEntry(req);
        if (!existing) return res.status(404).json({ message: 'Not found' });
        await req.db.run('DELETE FROM site_entries WHERE id = ?', [existing.id]);
        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

export default router;
