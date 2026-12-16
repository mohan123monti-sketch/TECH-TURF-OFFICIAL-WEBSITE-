// GET /api/admin/overview — the numbers and recent activity on the admin Dashboard.
import express from 'express';
import { ensureSiteSeed } from '../config/site-collections.js';

const router = express.Router();

// One failing query (an old database missing a column) should not blank the whole dashboard.
const safe = async (fn, fallback) => { try { return await fn(); } catch { return fallback; } };

router.get('/', async (req, res) => {
    const db = req.db;
    await safe(() => ensureSiteSeed(db));
    const count = (sql, params = []) => safe(async () => (await db.get(sql, params))?.n ?? 0, 0);

    const site = {};
    for (const name of ['projects', 'internships', 'careers']) {
        // eslint-disable-next-line no-await-in-loop
        site[name] = {
            visible: await count("SELECT COUNT(*) n FROM site_entries WHERE collection = ? AND status = 'published'", [name]),
            hidden: await count("SELECT COUNT(*) n FROM site_entries WHERE collection = ? AND status != 'published'", [name])
        };
    }

    const NEW_STATUS = "lower(coalesce(status, 'open')) IN ('open', 'new')";
    const byType = await safe(() => db.all(
        `SELECT coalesce(form_type, 'other') AS type, COUNT(*) AS total, SUM(CASE WHEN ${NEW_STATUS} THEN 1 ELSE 0 END) AS new
         FROM tickets GROUP BY coalesce(form_type, 'other')`), []);

    res.json({
        site,
        products: {
            total: await count('SELECT COUNT(*) n FROM products'),
            hidden: await count("SELECT COUNT(*) n FROM products WHERE lower(coalesce(status, 'active')) NOT IN ('active', 'published')"),
            outOfStock: await count('SELECT COUNT(*) n FROM products WHERE coalesce(stock, 0) <= 0'),
            lowStock: await count('SELECT COUNT(*) n FROM products WHERE coalesce(stock, 0) > 0 AND stock <= coalesce(low_stock_threshold, 5)')
        },
        orders: {
            total: await count('SELECT COUNT(*) n FROM orders'),
            open: await count("SELECT COUNT(*) n FROM orders WHERE lower(coalesce(status, 'pending')) IN ('pending', 'processing', 'confirmed')"),
            last30: await count("SELECT COUNT(*) n FROM orders WHERE created_at >= datetime('now', '-30 days')")
        },
        blog: {
            published: await count("SELECT COUNT(*) n FROM blog_posts WHERE status = 'published'"),
            drafts: await count("SELECT COUNT(*) n FROM blog_posts WHERE coalesce(status, 'draft') != 'published'")
        },
        submissions: {
            total: await count('SELECT COUNT(*) n FROM tickets'),
            new: await count(`SELECT COUNT(*) n FROM tickets WHERE ${NEW_STATUS}`),
            last7: await count("SELECT COUNT(*) n FROM tickets WHERE created_at >= datetime('now', '-7 days')"),
            byType
        },
        newsletter: await count("SELECT COUNT(*) n FROM newsletter_subscribers WHERE status = 'active'"),
        users: {
            total: await count('SELECT COUNT(*) n FROM users'),
            staff: await count("SELECT COUNT(*) n FROM users WHERE role IN ('superadmin', 'admin', 'content_manager', 'product_manager', 'support_agent')"),
            suspended: await count("SELECT COUNT(*) n FROM users WHERE lower(coalesce(account_status, 'active')) IN ('suspended', 'banned', 'inactive', 'disabled')"),
            last30: await count("SELECT COUNT(*) n FROM users WHERE created_at >= datetime('now', '-30 days')")
        },
        recentSubmissions: await safe(() => db.all(
            'SELECT id, form_type, name, userEmail, subject, status, created_at FROM tickets ORDER BY created_at DESC, id DESC LIMIT 6'), []),
        recentPosts: await safe(() => db.all(
            'SELECT id, title, category, status, created_at, updated_at FROM blog_posts ORDER BY updated_at DESC, id DESC LIMIT 5'), [])
    });
});

export default router;
