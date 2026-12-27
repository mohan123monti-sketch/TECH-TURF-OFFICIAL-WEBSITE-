// /api/page-text — text, images and links on the website's pages (see config/page-text.js).
import express from 'express';
import { protect, requirePermission } from '../middleware/auth-middleware.js';
import {
    SITE, listPages, isPage, findItems, loadEdits, saveEdits, cleanEdits, editCounts, countFor
} from '../config/page-text.js';

const router = express.Router();
const staff = [protect, requirePermission('content')];

const handle = (fn) => async (req, res) => {
    try {
        await fn(req, res);
    } catch (error) {
        console.error('[page-text]', error);
        res.status(500).json({ message: error.message });
    }
};

router.param('page', (req, res, next, page) => (isPage(page) ? next() : res.status(404).json({ message: 'Unknown page' })));

router.get('/', ...staff, handle(async (req, res) => {
    const counts = await editCounts(req.db);
    res.json({ pages: listPages().map((p) => ({ ...p, ...countFor(counts, p.page) })) });
}));

// Everything that can be edited on a page, with the current edits filled in.
router.get('/:page/edit', ...staff, handle(async (req, res) => {
    const { page } = req.params;
    const { items: edits, updatedAt } = await loadEdits(req.db, page);
    const saved = new Map(edits.map((e) => [`${e.kind}|${e.from}`, e.to]));
    const items = findItems(page).map((item) => {
        const key = `${item.kind}|${item.from}`;
        const to = saved.has(key) ? saved.get(key) : null;
        saved.delete(key);
        return { ...item, to };
    });
    // What is left was typed in by hand, or its original has since changed in the code.
    const others = edits.filter((e) => saved.has(`${e.kind}|${e.from}`));
    res.json({ ...listPages().find((p) => p.page === page), items, others, updatedAt });
}));

router.put('/:page', ...staff, handle(async (req, res) => {
    const { items, error } = cleanEdits(req.params.page, req.body?.items);
    if (error) return res.status(400).json({ message: error });
    if (req.body.baseUpdatedAt !== undefined) {
        const current = await loadEdits(req.db, req.params.page);
        if (current.updatedAt !== req.body.baseUpdatedAt) {
            return res.status(409).json({ message: 'Someone else changed this page in the meantime. Reload it and make your changes again.' });
        }
    }
    const saved = await saveEdits(req.db, req.params.page, items);
    res.json({ message: 'Page saved', count: saved.items.length, updatedAt: saved.updatedAt });
}));

// Public: the edits for one page plus the shared header and footer (read by layout.js).
router.get('/:page', handle(async (req, res) => {
    const [page, site] = await Promise.all([loadEdits(req.db, req.params.page), loadEdits(req.db, SITE)]);
    res.set('Cache-Control', 'no-cache');
    res.json({ page: page.items, site: site.items });
}));

export default router;
