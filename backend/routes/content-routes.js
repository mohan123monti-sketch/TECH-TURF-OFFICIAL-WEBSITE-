import express from 'express';
import { protect, adminOnly, requirePermission } from '../middleware/auth-middleware.js';
import { readDataFile } from '../config/site-collections.js';

const router = express.Router();

// @route   GET /api/content/about/schema
// @desc    The About Us form (sections and fields) and the page's original text
// @access  Private (content staff)
router.get('/about/schema', protect, requirePermission('content'), (req, res) => {
    try {
        const { TT_ABOUT_FORM: form, TT_ABOUT_DEFAULTS: defaults } = readDataFile('about-data.js');
        res.json({ ...form, defaults });
    } catch (error) {
        console.error('Error reading the About Us form:', error);
        res.status(500).json({ message: 'The About Us form could not be loaded.' });
    }
});

// @route   GET /api/content/:pageId
// @desc    Get content for a specific page
// @access  Public
router.get('/:pageId', async (req, res) => {
    try {
        const { pageId } = req.params;
        const db = req.db;
        
        const row = await db.get('SELECT content, updated_at FROM page_content WHERE page_id = ?', [pageId]);
        
        if (!row) {
            return res.status(200).json({ sections: {}, updatedAt: null });
        }
        
        res.json({ sections: JSON.parse(row.content), updatedAt: row.updated_at });
    } catch (error) {
        console.error('Error fetching page content:', error);
        res.status(500).json({ message: 'Server error fetching page content' });
    }
});

// @route   PUT /api/content/:pageId
// @desc    Update content for a specific page
// @access  Private/Admin
router.put('/:pageId', protect, requirePermission('content'), async (req, res) => {
    try {
        const { pageId } = req.params;
        const { sections } = req.body;
        const db = req.db;

        if (!/^[a-z0-9_-]{1,40}$/i.test(pageId)) {
            return res.status(400).json({ message: 'Invalid page name.' });
        }
        if (/^text-/i.test(pageId)) {
            return res.status(400).json({ message: 'Page text is saved through /api/page-text.' }); // it checks links there
        }
        if (!sections || typeof sections !== 'object' || Array.isArray(sections)) {
            return res.status(400).json({ message: 'Content must be an object of page sections.' });
        }
        const contentStr = JSON.stringify(sections);
        if (contentStr.length > 200000) {
            return res.status(413).json({ message: 'This page content is too long to save (200 KB at most).' });
        }
        
        const existing = await db.get('SELECT id FROM page_content WHERE page_id = ?', [pageId]);
        
        if (existing) {
            await db.run('UPDATE page_content SET content = ?, updated_at = CURRENT_TIMESTAMP WHERE page_id = ?', [contentStr, pageId]);
        } else {
            await db.run('INSERT INTO page_content (page_id, content) VALUES (?, ?)', [pageId, contentStr]);
        }
        
        const saved = await db.get('SELECT updated_at FROM page_content WHERE page_id = ?', [pageId]);
        res.json({ message: 'Content updated successfully', updatedAt: saved?.updated_at || null });
    } catch (error) {
        console.error('Error updating page content:', error);
        res.status(500).json({ message: 'Server error updating page content' });
    }
});

export default router;
