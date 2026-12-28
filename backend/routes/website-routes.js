
import express from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { getAllProducts, getProductById, createProduct, updateProduct, deleteProduct } from '../controllers/product-controller.js';
import { getAllOrders, getMyOrders, getOrderById, createOrder, updateOrderStatus, cancelOrder, deleteOrder } from '../controllers/order-controller.js';
import { getAllPromos, createPromo, updatePromo, deletePromo, validatePromo } from '../controllers/promo-controller.js';
import { getAllAnnouncements, createAnnouncement, updateAnnouncement, deleteAnnouncement } from '../controllers/announcement-controller.js';
import { protect, adminOnly, requirePermission, optionalAuth } from '../middleware/auth-middleware.js';
import { hasPermission } from '../config/roles.js';
import { clean, countLinks } from '../utils/validate.js';
import { PRODUCT_BRANDS, PUBLIC_PRODUCT } from '../utils/product-rules.js';
import { readApplication, buildOfferLetterPdf, buildOfferEmail, offerFileName, offerReference } from '../services/offerLetterService.js';
import { sendEmail } from '../services/emailService.js';
import { mailConfigured } from '../config/mailer.js';
import { UPLOADS_DIR, uploadFilePath } from '../config/uploads.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const isValidEmail = (v) => typeof v === 'string' && v.length <= 254 && EMAIL_RE.test(v.trim());
const ALLOWED_FORM_TYPES = ['contact', 'service', 'internship', 'career', 'general'];

const router = express.Router();

const resolveFrontendRoot = () => {
    const direct = path.resolve(process.cwd(), 'frontend');
    if (fs.existsSync(direct)) return direct;

    const sibling = path.resolve(process.cwd(), '..', 'frontend');
    if (fs.existsSync(sibling)) return sibling;

    return direct;
};

const FRONTEND_ROOT = resolveFrontendRoot();
const EDITABLE_PATHS = ['pages', '_headers'];
const ROOT_HTML_ALLOWLIST = ['index.html', 'aadil-portfolio.html'];

const parseJSONSafe = (value, fallback) => {
    if (value == null) return fallback;
    if (typeof value === 'object') return value;
    try {
        return JSON.parse(value);
    } catch {
        return fallback;
    }
};

const toForwardSlash = (value) => String(value || '').replace(/\\/g, '/');

const getRelativePath = (absolutePath) => {
    const relative = path.relative(FRONTEND_ROOT, absolutePath);
    return toForwardSlash(relative);
};

const listHtmlFilesRecursive = (dirPath) => {
    const files = [];
    if (!fs.existsSync(dirPath)) return files;

    for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
        const absolute = path.join(dirPath, entry.name);
        if (entry.isDirectory()) {
            files.push(...listHtmlFilesRecursive(absolute));
            continue;
        }

        if (entry.isFile() && entry.name.toLowerCase().endsWith('.html')) {
            files.push(absolute);
        }
    }

    return files;
};

const listEditableWebsitePages = () => {
    const pageEntries = [];

    for (const relativePath of EDITABLE_PATHS) {
        const absoluteEntry = path.join(FRONTEND_ROOT, relativePath);
        if (!fs.existsSync(absoluteEntry)) continue;

        const stat = fs.statSync(absoluteEntry);
        if (stat.isDirectory()) {
            const htmlFiles = listHtmlFilesRecursive(absoluteEntry);
            for (const absolutePath of htmlFiles) {
                pageEntries.push(absolutePath);
            }
            continue;
        }

        if (stat.isFile()) {
            const name = path.basename(absoluteEntry).toLowerCase();
            if (name.endsWith('.html') || name === '_headers') {
                pageEntries.push(absoluteEntry);
            }
        }
    }

    for (const rootFileName of ROOT_HTML_ALLOWLIST) {
        const absolutePath = path.join(FRONTEND_ROOT, rootFileName);
        if (fs.existsSync(absolutePath)) {
            pageEntries.push(absolutePath);
        }
    }

    const unique = Array.from(new Set(pageEntries.map((filePath) => path.resolve(filePath))));

    return unique
        .map((absolutePath) => {
            const stat = fs.statSync(absolutePath);
            const relativePath = getRelativePath(absolutePath);
            return {
                path: relativePath,
                name: path.basename(relativePath),
                directory: path.dirname(relativePath) === '.' ? '' : path.dirname(relativePath),
                size: stat.size,
                updatedAt: stat.mtime.toISOString()
            };
        })
        .sort((a, b) => a.path.localeCompare(b.path));
};

const resolveEditablePagePath = (requestedPath) => {
    const normalizedInput = toForwardSlash(String(requestedPath || '').trim()).replace(/^\/+/, '');
    if (!normalizedInput || normalizedInput.includes('..')) return null;

    const editablePages = listEditableWebsitePages();
    const matched = editablePages.find((page) => page.path === normalizedInput);
    if (!matched) return null;

    const absolutePath = path.resolve(FRONTEND_ROOT, normalizedInput);
    if (!absolutePath.startsWith(FRONTEND_ROOT)) return null;
    return { absolutePath, relativePath: normalizedInput };
};

const normalizeUploadUrl = (filepath) => {
    if (!filepath) return '';
    const normalized = String(filepath).replace(/\\/g, '/');
    return normalized.startsWith('/') ? normalized : `/${normalized}`;
};

const normalizeImageUrl = (value) => {
    if (!value) return '';
    return String(value).trim().replace(/\\/g, '/');
};

const isLocalUploadUrl = (value) => {
    const normalized = normalizeImageUrl(value);
    return normalized.startsWith('/uploads/') || normalized.startsWith('uploads/');
};

// Multer Config for Media
const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        const uploadDir = path.join(UPLOADS_DIR, 'media');
        if (!fs.existsSync(uploadDir)) {
            fs.mkdirSync(uploadDir, { recursive: true });
        }
        cb(null, uploadDir);
    },
    filename: (req, file, cb) => {
        // Keep only a safe base name: no paths, no odd characters.
        const ext = path.extname(file.originalname || '').toLowerCase().replace(/[^a-z0-9.]/g, '');
        const base = path.basename(file.originalname || 'file', path.extname(file.originalname || ''))
            .replace(/[^a-zA-Z0-9_-]+/g, '-').slice(0, 60) || 'file';
        cb(null, `${Date.now()}-${base}${ext}`);
    }
});

// Only images, video and PDFs, max 15 MB each. Blocks HTML/SVG/JS uploads that could run scripts
// when opened from /uploads.
const ALLOWED_UPLOAD_TYPES = /^(image\/(jpeg|png|gif|webp|avif)|video\/(mp4|webm|quicktime)|application\/pdf)$/;
const ALLOWED_UPLOAD_EXT = /\.(jpe?g|png|gif|webp|avif|mp4|webm|mov|pdf)$/i;
const uploadFileFilter = (req, file, cb) => {
    if (ALLOWED_UPLOAD_TYPES.test(file.mimetype) && ALLOWED_UPLOAD_EXT.test(file.originalname || '')) return cb(null, true);
    cb(new Error('Only images (JPG, PNG, GIF, WebP, AVIF), videos (MP4, WebM, MOV) and PDFs can be uploaded.'));
};
const upload = multer({ storage, fileFilter: uploadFileFilter, limits: { fileSize: 15 * 1024 * 1024, files: 10 } });
// Wrap single-file upload so a rejected file returns a clear 400 instead of a server error.
const uploadSingle = (req, res, next) => upload.single('file')(req, res, (err) => {
    if (err) return res.status(400).json({ message: err.code === 'LIMIT_FILE_SIZE' ? 'File is too large (max 15 MB).' : err.message });
    next();
});

// Products
router.get('/products', optionalAuth, getAllProducts); // visitors get only the active ones
router.get('/products/:id', optionalAuth, getProductById); // used by /pages/product-details.html
router.post('/products', protect, requirePermission('products'), createProduct);
router.put('/products/:id', protect, requirePermission('products'), updateProduct);
router.delete('/products/:id', protect, requirePermission('products'), deleteProduct);

// Orders
router.get('/orders', protect, requirePermission('products'), getAllOrders);
router.get('/orders/myorders', protect, getMyOrders);
router.get('/orders/:id', protect, getOrderById);
router.post('/orders', protect, createOrder);
router.put('/orders/:id/status', protect, requirePermission('products'), updateOrderStatus);
router.post('/orders/:id/cancel', protect, requirePermission('products'), cancelOrder);
router.delete('/orders/:id', protect, requirePermission('products'), deleteOrder);

// Promos
router.get('/promos', protect, requirePermission('products'), getAllPromos); // lists every code: staff only (checkout uses /promos/validate)
router.post('/promos', protect, requirePermission('products'), createPromo);
router.put('/promos/:id', protect, requirePermission('products'), updatePromo);
router.delete('/promos/:id', protect, requirePermission('products'), deletePromo);
router.post('/promos/validate', validatePromo);

// Announcements
router.get('/announcements', optionalAuth, getAllAnnouncements); // visitors get only the active, in-date ones
router.post('/announcements', protect, requirePermission('content'), createAnnouncement);
router.put('/announcements/:id', protect, requirePermission('content'), updateAnnouncement);
router.delete('/announcements/:id', protect, requirePermission('content'), deleteAnnouncement);

// Media
router.get('/media', protect, requirePermission('content', 'products'), async (req, res) => {
    try {
        const media = await req.db.all('SELECT * FROM media ORDER BY created_at DESC');
        res.json(media);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

router.post('/media/upload', protect, requirePermission('content', 'products'), uploadSingle, async (req, res) => {
    if (!req.file) return res.status(400).json({ message: 'Choose a file to upload.' });
    try {
        const { filename, mimetype, size } = req.file;
        const filepath = `uploads/media/${filename}`;
        const normalizedUrl = normalizeUploadUrl(filepath);
        const result = await req.db.run(
            'INSERT INTO media (filename, filepath, mimetype, size) VALUES (?, ?, ?, ?)',
            [filename, filepath, mimetype, size]
        );
        res.status(201).json({ id: result.lastID, filename, url: normalizedUrl, filepath: normalizedUrl, imageUrl: normalizedUrl });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

router.delete('/media/:id', protect, requirePermission('content', 'products'), async (req, res) => {
    try {
        const item = await req.db.get('SELECT * FROM media WHERE id = ?', [req.params.id]);
        if (!item) return res.status(404).json({ message: 'File not found' });
        const filePath = uploadFilePath(item.filepath);
        if (filePath && fs.existsSync(filePath)) {
            fs.unlinkSync(filePath);
        }
        await req.db.run('DELETE FROM media WHERE id = ?', [req.params.id]);
        res.json({ message: 'Media deleted' });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

// Multi-file upload (returns array of imageUrls)
const multiUpload = multer({ storage, fileFilter: uploadFileFilter, limits: { fileSize: 15 * 1024 * 1024, files: 10 } }).array('files', 10);
router.post('/upload/multi', protect, requirePermission('content', 'products'), (req, res) => {
    multiUpload(req, res, async (err) => {
        if (err) return res.status(400).json({ message: err.message });
        if (!req.files?.length) return res.status(400).json({ message: 'Choose at least one file to upload.' });
        try {
            const imageUrls = req.files.map(f => `/uploads/media/${f.filename}`);
            res.status(201).json({ imageUrls });
        } catch (error) {
            res.status(500).json({ message: error.message });
        }
    });
});

// Blog Posts
// Visitors only ever see published posts. Content staff can ask for drafts too with ?all=1.
const BLOG_STATUSES = ['draft', 'published'];
const canEditBlog = (req) => hasPermission(req.user?.role, 'content');
const tagsText = (tags) => (Array.isArray(tags) ? tags : String(tags || '').split(','))
    .map(t => String(t).trim()).filter(Boolean).slice(0, 20).join(', ');
// Tags are stored as "a, b" (a JSON list in some older posts); the pages expect a list.
const withTagList = (post) => {
    let tags = null;
    try { tags = JSON.parse(post.tags); } catch { /* "a, b" */ }
    if (!Array.isArray(tags)) tags = String(post.tags || '').split(',');
    return { ...post, tags: tags.map(t => String(t).trim()).filter(Boolean) };
};

router.get('/blog', optionalAuth, async (req, res) => {
    try {
        const { category } = req.query;
        const where = [];
        const params = [];
        if (!(req.query.all === '1' && canEditBlog(req))) where.push("status = 'published'");
        if (category) { where.push('category = ?'); params.push(category); }
        const posts = await req.db.all(
            `SELECT * FROM blog_posts ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY created_at DESC`, params);
        res.json(posts.map(withTagList));
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});
router.get('/blog/:id', optionalAuth, async (req, res) => {
    try {
        const post = await req.db.get('SELECT * FROM blog_posts WHERE id = ?', [req.params.id]);
        if (!post || (post.status !== 'published' && !canEditBlog(req))) return res.status(404).json({ message: 'Post not found' });
        res.json(withTagList(post));
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});
router.post('/blog', protect, requirePermission('content'), async (req, res) => {
    const { title, content, category, tags, imageUrl, status } = req.body;
    if (!title || !content) return res.status(400).json({ message: 'Title and content are required' });
    if (status && !BLOG_STATUSES.includes(status)) return res.status(400).json({ message: 'Status must be draft or published' });
    const normalizedImageUrl = normalizeImageUrl(imageUrl);
    try {
        const result = await req.db.run(
            'INSERT INTO blog_posts (title, content, category, tags, imageUrl, status, author_id) VALUES (?, ?, ?, ?, ?, ?, ?)',
            [title, content, category || 'General', tagsText(tags), normalizedImageUrl, status || 'draft', req.user?.id || null]
        );
        const post = await req.db.get('SELECT * FROM blog_posts WHERE id = ?', [result.lastID]);
        res.status(201).json(withTagList(post));
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});
router.put('/blog/:id', protect, requirePermission('content'), async (req, res) => {
    // Fields left out keep their saved value, so the list's Publish / Unpublish button can send only { status }.
    const { title, content, category, tags, imageUrl, status } = req.body;
    if (status !== undefined && !BLOG_STATUSES.includes(status)) return res.status(400).json({ message: 'Status must be draft or published' });
    if ((title !== undefined && !String(title).trim()) || (content !== undefined && !String(content).trim())) {
        return res.status(400).json({ message: 'Title and content cannot be empty' });
    }
    try {
        const changed = await req.db.run(
            `UPDATE blog_posts SET title=COALESCE(?, title), content=COALESCE(?, content), category=COALESCE(?, category),
             tags=COALESCE(?, tags), imageUrl=COALESCE(?, imageUrl), status=COALESCE(?, status), updated_at=CURRENT_TIMESTAMP WHERE id=?`,
            [title ?? null, content ?? null, category ?? null, tags === undefined ? null : tagsText(tags),
             imageUrl === undefined ? null : normalizeImageUrl(imageUrl), status ?? null, req.params.id]
        );
        if (!changed.changes) return res.status(404).json({ message: 'Post not found' });
        const post = await req.db.get('SELECT * FROM blog_posts WHERE id = ?', [req.params.id]);
        res.json(withTagList(post));
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});
router.delete('/blog/:id', protect, requirePermission('content'), async (req, res) => {
    try {
        const post = await req.db.get('SELECT * FROM blog_posts WHERE id = ?', [req.params.id]);
        if (!post) return res.status(404).json({ message: 'Post not found' });

        const imageUrl = normalizeImageUrl(post.imageUrl);
        if (isLocalUploadUrl(imageUrl)) {
            const filePath = uploadFilePath(imageUrl);
            if (filePath && fs.existsSync(filePath)) {
                fs.unlinkSync(filePath);
            }

            await req.db.run(
                `DELETE FROM media
                 WHERE REPLACE(filepath, '\\', '/') = ?
                    OR REPLACE(filepath, '\\', '/') = ?
                    OR REPLACE(filepath, '\\', '/') = ?`,
                [imageUrl.replace(/^\//, ''), imageUrl, filePath.replace(/\\/g, '/')]
            );
        }

        await req.db.run('DELETE FROM blog_posts WHERE id = ?', [req.params.id]);
        res.json({ message: 'Post deleted' });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

// Launches
router.get('/launches', async (req, res) => {
    try {
        const launches = await req.db.all('SELECT * FROM launches ORDER BY launchDate DESC');
        res.json(launches);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});
router.post('/launches', protect, requirePermission('content'), async (req, res) => {
    const { missionName, rocketName, launchDate, status, missionSummary, telemetryData, launchSite, payloadDescription } = req.body;
    if (!missionName) return res.status(400).json({ message: 'Mission name is required' });
    try {
        const result = await req.db.run(
            'INSERT INTO launches (missionName, rocketName, launchDate, status, missionSummary, telemetryData, launchSite, payloadDescription) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
            [missionName, rocketName, launchDate, status || 'scheduled', missionSummary, telemetryData, launchSite, payloadDescription]
        );
        const launch = await req.db.get('SELECT * FROM launches WHERE id = ?', [result.lastID]);
        res.status(201).json(launch);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});
router.put('/launches/:id', protect, requirePermission('content'), async (req, res) => {
    try {
        const existing = await req.db.get('SELECT * FROM launches WHERE id = ?', [req.params.id]);
        if (!existing) return res.status(404).json({ message: 'Launch not found' });
        // A field left out keeps its value.
        const { missionName, rocketName, launchDate, status, missionSummary, telemetryData, launchSite, payloadDescription } = { ...existing, ...req.body };
        if (!String(missionName ?? '').trim()) return res.status(400).json({ message: 'Mission name is required' });
        await req.db.run(
            'UPDATE launches SET missionName=?, rocketName=?, launchDate=?, status=?, missionSummary=?, telemetryData=?, launchSite=?, payloadDescription=?, updated_at=CURRENT_TIMESTAMP WHERE id=?',
            [missionName, rocketName, launchDate, status, missionSummary, telemetryData, launchSite, payloadDescription, req.params.id]
        );
        const launch = await req.db.get('SELECT * FROM launches WHERE id = ?', [req.params.id]);
        res.json(launch);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});
router.delete('/launches/:id', protect, requirePermission('content'), async (req, res) => {
    try {
        const changed = await req.db.run('DELETE FROM launches WHERE id = ?', [req.params.id]);
        if (!changed.changes) return res.status(404).json({ message: 'Launch not found' });
        res.json({ message: 'Launch deleted' });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

// Website Editor (admin only)
router.get('/editor/pages', protect, requirePermission('content'), async (req, res) => {
    try {
        const pages = listEditableWebsitePages();
        res.json({ pages, total: pages.length });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

router.get('/editor/page', protect, requirePermission('content'), async (req, res) => {
    try {
        const requestedPath = String(req.query.path || '');
        const resolved = resolveEditablePagePath(requestedPath);
        if (!resolved) {
            return res.status(400).json({ message: 'Invalid or non-editable page path' });
        }

        const content = fs.readFileSync(resolved.absolutePath, 'utf8');
        const stat = fs.statSync(resolved.absolutePath);

        res.json({
            path: resolved.relativePath,
            content,
            size: stat.size,
            updatedAt: stat.mtime.toISOString()
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

router.put('/editor/page', protect, requirePermission('content'), async (req, res) => {
    try {
        const requestedPath = String(req.query.path || '');
        const resolved = resolveEditablePagePath(requestedPath);
        if (!resolved) {
            return res.status(400).json({ message: 'Invalid or non-editable page path' });
        }

        const content = typeof req.body?.content === 'string' ? req.body.content : null;
        if (content === null) {
            return res.status(400).json({ message: 'Page content must be provided as a string' });
        }

        fs.writeFileSync(resolved.absolutePath, content, 'utf8');
        const stat = fs.statSync(resolved.absolutePath);

        res.json({
            success: true,
            message: 'Page updated successfully',
            path: resolved.relativePath,
            size: stat.size,
            updatedAt: stat.mtime.toISOString()
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

// Support Tickets
// Tickets also hold contact / internship / career submissions (names, emails, phone numbers),
// so only admins and support agents see everything; other users see only tickets sent from their own email.
router.get('/tickets', protect, async (req, res) => {
    try {
        if (hasPermission(req.user?.role, 'support')) {
            const tickets = await req.db.all('SELECT * FROM tickets ORDER BY created_at DESC');
            return res.json(tickets);
        }
        const me = await req.db.get('SELECT email FROM users WHERE id = ?', [req.user?.id]);
        if (!me?.email) return res.json([]);
        const tickets = await req.db.all(
            'SELECT * FROM tickets WHERE lower(userEmail) = lower(?) ORDER BY created_at DESC', [me.email]);
        res.json(tickets);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});
router.post('/tickets', protect, async (req, res) => {
    const { subject, message, priority } = req.body || {};
    if (typeof subject !== 'string' || !subject.trim()) return res.status(400).json({ message: 'Subject is required' });
    if (subject.length > 200 || (message != null && String(message).length > 5000)) return res.status(400).json({ message: 'Subject or message is too long' });
    const safePriority = ['low', 'medium', 'high', 'urgent'].includes(priority) ? priority : 'medium';
    // Staff may log a ticket for a customer; everyone else files it under their own email.
    const userEmail = hasPermission(req.user?.role, 'support') && isValidEmail(req.body?.userEmail) ? req.body.userEmail.trim() : req.user?.email;
    try {
        const result = await req.db.run(
            'INSERT INTO tickets (subject, message, priority, userEmail) VALUES (?, ?, ?, ?)',
            [subject.trim(), message == null ? null : String(message), safePriority, userEmail]
        );
        const ticket = await req.db.get('SELECT * FROM tickets WHERE id = ?', [result.lastID]);
        res.status(201).json(ticket);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});
router.put('/tickets/:id', protect, requirePermission('support'), async (req, res) => {
    const { status, priority, subject, message, notes } = req.body;
    if (notes != null && String(notes).length > 5000) return res.status(400).json({ message: 'Notes are too long' });
    try {
        const changed = await req.db.run(
            'UPDATE tickets SET status=COALESCE(?, status), priority=COALESCE(?, priority), subject=COALESCE(?, subject), message=COALESCE(?, message), notes=COALESCE(?, notes), updated_at=CURRENT_TIMESTAMP WHERE id=?',
            [status ?? null, priority ?? null, subject ?? null, message ?? null, notes ?? null, req.params.id]
        );
        if (!changed.changes) return res.status(404).json({ message: 'Ticket not found' });
        const ticket = await req.db.get('SELECT * FROM tickets WHERE id = ?', [req.params.id]);
        res.json(ticket);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});
router.delete('/tickets/:id', protect, requirePermission('support'), async (req, res) => {
    try {
        const changed = await req.db.run('DELETE FROM tickets WHERE id = ?', [req.params.id]);
        if (!changed.changes) return res.status(404).json({ message: 'Ticket not found' });
        res.json({ message: 'Ticket deleted' });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

// ---------- Internship approval: offer letter ----------
// Staff review an internship application in the admin inbox, then approve it: the candidate gets a
// welcome email with an offer letter (PDF) written for the domain they applied for.
const OFFER_LIMITS = { duration: 60, mode: 80, stipend: 80, reportTo: 120, note: 1500 };

async function loadInternshipTicket(req, res) {
    const ticket = await req.db.get('SELECT * FROM tickets WHERE id = ?', [req.params.id]);
    if (!ticket) { res.status(404).json({ message: 'Application not found' }); return null; }
    if (ticket.form_type !== 'internship') { res.status(400).json({ message: 'This is not an internship application' }); return null; }
    if (!isValidEmail(ticket.userEmail)) { res.status(400).json({ message: 'This application has no valid email address' }); return null; }
    return ticket;
}

// The letter's details: what the admin chose, falling back to what the candidate asked for.
function offerFrom(ticket, input = {}) {
    const app = readApplication(ticket);
    const pick = (key) => {
        const v = input[key] == null ? '' : String(input[key]).trim();
        return v.slice(0, OFFER_LIMITS[key] || 200);
    };
    const isDay = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ''));
    const startDate = isDay(input.startDate) ? input.startDate : (isDay(app.availableFrom) ? app.availableFrom : '');
    const endDate = isDay(input.endDate) ? input.endDate : '';
    return {
        ticketId: ticket.id,
        name: app.name,
        firstName: app.firstName,
        college: app.college,
        course: app.course,
        domain: app.domain || 'General',
        duration: pick('duration') || app.duration,
        startDate,
        endDate,
        mode: pick('mode'),
        stipend: pick('stipend'),
        reportTo: pick('reportTo')
    };
}

// Preview the letter (opens as a PDF in the browser). Query: startDate, endDate, duration, mode, stipend, reportTo
router.get('/tickets/:id/offer-letter', protect, requirePermission('support'), async (req, res) => {
    try {
        const ticket = await loadInternshipTicket(req, res);
        if (!ticket) return;
        const offer = offerFrom(ticket, req.query);
        const pdf = await buildOfferLetterPdf(offer);
        res.set({
            'Content-Type': 'application/pdf',
            'Content-Disposition': `inline; filename="${offerFileName(offer.name)}"`,
            'Cache-Control': 'no-store'
        });
        res.send(pdf);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

// Approve: email the welcome message with the letter attached, then mark the application Approved.
router.post('/tickets/:id/approve-internship', protect, requirePermission('support'), async (req, res) => {
    try {
        const ticket = await loadInternshipTicket(req, res);
        if (!ticket) return;
        if (ticket.offer_sent_at && req.body?.resend !== true) {
            return res.status(409).json({ message: 'An offer letter was already sent for this application. Send it again?', alreadySent: true });
        }
        if (!mailConfigured) return res.status(503).json({ message: 'Email is not set up on the server (EMAIL_USER / EMAIL_PASS), so the offer cannot be sent.' });

        const offer = offerFrom(ticket, req.body || {});
        const pdf = await buildOfferLetterPdf(offer);
        const mail = buildOfferEmail(offer, String(req.body?.note || '').slice(0, OFFER_LIMITS.note));
        await sendEmail(ticket.userEmail, mail.subject, mail.text, mail.html, [
            { filename: offerFileName(offer.name), content: pdf, contentType: 'application/pdf' }
        ]);

        const ref = offerReference(ticket.id);
        const logLine = `[${new Date().toISOString().slice(0, 10)}] Approved by ${req.user?.email || 'staff'}: offer letter ${ref} emailed to ${ticket.userEmail}.`;
        await req.db.run(
            `UPDATE tickets SET status = 'Approved', offer_sent_at = CURRENT_TIMESTAMP, offer_details = ?,
             notes = CASE WHEN notes IS NULL OR notes = '' THEN ? ELSE notes || char(10) || ? END,
             updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
            [JSON.stringify({ ...offer, ref }), logLine, logLine, ticket.id]
        );
        const updated = await req.db.get('SELECT * FROM tickets WHERE id = ?', [ticket.id]);
        res.json({ success: true, message: `Offer letter sent to ${ticket.userEmail}`, ticket: updated });
    } catch (error) {
        console.error('[offer] could not send:', error.message);
        res.status(502).json({ message: `Could not send the email: ${error.message}` });
    }
});

// Generic form submission bridge for website pages
router.post('/forms/submit', async (req, res) => {
    try {
        const { formType, firstName, lastName, email, phone, subject, message } = req.body || {};
        // Spam: bots fill the hidden "website" field, or post within moments of loading the page.
        // Answer as if it worked so they don't learn to adapt, but store nothing.
        const elapsed = Number(req.body?._elapsed);
        if (req.body?.website || (Number.isFinite(elapsed) && elapsed < 3000)) {
            console.warn('[spam] dropped a form submission from', req.ip);
            return res.status(201).json({ success: true, message: 'Form submitted successfully' });
        }
        // Server-side validation: the browser checks can be bypassed, so re-check here.
        if (!isValidEmail(email)) return res.status(400).json({ message: 'A valid email is required' });
        const tooLong = [[firstName, 100], [lastName, 100], [subject, 200], [message, 5000]]
            .some(([v, max]) => v != null && String(v).length > max);
        if (tooLong) return res.status(400).json({ message: 'One of the fields is too long' });
        if (formType && !ALLOWED_FORM_TYPES.includes(formType)) return res.status(400).json({ message: 'Unknown form type' });
        if (phone != null && String(phone).length > 40) return res.status(400).json({ message: 'Phone number is too long' });
        const linkText = [subject, message, ...(Array.isArray(req.body?.fields) ? req.body.fields.map(f => f?.value) : [])].join(' ');
        if (countLinks(linkText) > 5) return res.status(400).json({ message: 'Please include fewer links (5 at most).' });
        // Each answer of the form as { label, value }, shown one per line in the admin inbox.
        const fields = (Array.isArray(req.body?.fields) ? req.body.fields : []).slice(0, 30)
            .map(f => ({ label: String(f?.label || '').slice(0, 100), value: String(f?.value || '').slice(0, 5000) }))
            .filter(f => f.label && f.value);
        const name = [firstName, lastName].filter(Boolean).join(' ').trim();

        const safeSubject = subject || `${formType || 'contact'} submission`;
        const safeMessage = [
            `Form: ${formType || 'general'}`,
            `Name: ${name || 'N/A'}`,
            `Email: ${email}`,
            `Message: ${message || ''}`
        ].join('\n');

        const result = await req.db.run(
            'INSERT INTO tickets (subject, message, priority, userEmail, form_type, name, phone, details) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
            [safeSubject, safeMessage, 'medium', email, formType || 'general', name || null, phone ? String(phone).trim() : null, JSON.stringify(fields)]
        );

        const ticket = await req.db.get('SELECT * FROM tickets WHERE id = ?', [result.lastID]);
        res.status(201).json({ success: true, message: 'Form submitted successfully', ticket });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

// Search
router.get('/search', async (req, res) => {
    try {
        const {
            q = '',
            category = '',
            branch = '',
            minPrice = '',
            maxPrice = '',
            inStock = '',
            sort = 'newest',
            page = '1'
        } = req.query;

        const whereClauses = [PUBLIC_PRODUCT];
        const params = [];

        if (q) {
            whereClauses.push('(name LIKE ? OR description LIKE ? OR category LIKE ?)');
            const qLike = `%${q}%`;
            params.push(qLike, qLike, qLike);
        }
        if (category) {
            whereClauses.push('category = ?');
            params.push(category);
        }
        if (branch) {
            whereClauses.push("COALESCE(NULLIF(branch, ''), ?) = ?");
            params.push(PRODUCT_BRANDS[0], branch);
        }
        if (minPrice) {
            whereClauses.push('price >= ?');
            params.push(Number(minPrice));
        }
        if (maxPrice) {
            whereClauses.push('price <= ?');
            params.push(Number(maxPrice));
        }
        if (String(inStock).toLowerCase() === 'true') {
            whereClauses.push('stock > 0');
        }

        const where = `WHERE ${whereClauses.join(' AND ')}`;

        let orderBy = 'created_at DESC';
        if (sort === 'price_asc') orderBy = 'price ASC';
        else if (sort === 'price_desc') orderBy = 'price DESC';
        else if (sort === 'name_asc') orderBy = 'name ASC';
        else if (sort === 'name_desc') orderBy = 'name DESC';

        const pageNum = Math.max(1, Number(page) || 1);
        const limit = 12;
        const offset = (pageNum - 1) * limit;

        const totalRow = await req.db.get(`SELECT COUNT(*) as count FROM products ${where}`, params);
        const products = await req.db.all(
            `SELECT * FROM products ${where} ORDER BY ${orderBy} LIMIT ? OFFSET ?`,
            [...params, limit, offset]
        );

        const categories = await req.db.all(`SELECT DISTINCT category FROM products WHERE category IS NOT NULL AND category != '' AND ${PUBLIC_PRODUCT} ORDER BY category ASC`);

        const normalized = products.map((product) => ({
            ...product,
            _id: String(product.id),
            imageUrl: product.image_url,
            images: product.image_url ? [product.image_url] : []
        }));

        const total = totalRow?.count || 0;
        res.json({
            products: normalized,
            pagination: {
                page: pageNum,
                pages: Math.max(1, Math.ceil(total / limit)),
                total,
                limit
            },
            filters: {
                categories: categories.map((c) => c.category).filter(Boolean),
                branches: PRODUCT_BRANDS
            }
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

router.get('/search/suggestions', async (req, res) => {
    try {
        const q = String(req.query.q || '').trim();
        if (q.length < 2) return res.json({ suggestions: [] });

        const suggestions = await req.db.all(
            `SELECT id, name, category FROM products WHERE name LIKE ? AND ${PUBLIC_PRODUCT} ORDER BY name ASC LIMIT 8`,
            [`%${q}%`]
        );

        res.json({ suggestions: suggestions.map((s) => ({ ...s, _id: String(s.id) })) });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

// Newsletter subscribers: support staff and admins can list, export and remove them.
router.get('/newsletter/subscribers', protect, requirePermission('support'), async (req, res) => {
    try {
        res.json(await req.db.all('SELECT id, email, status, created_at, updated_at FROM newsletter_subscribers ORDER BY created_at DESC'));
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});
router.delete('/newsletter/subscribers/:id', protect, requirePermission('support'), async (req, res) => {
    try {
        const result = await req.db.run('DELETE FROM newsletter_subscribers WHERE id = ?', [req.params.id]);
        if (!result.changes) return res.status(404).json({ message: 'Subscriber not found' });
        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

// Newsletter
router.post('/newsletter/subscribe', async (req, res) => {
    try {
        const email = String(req.body?.email || '').trim().toLowerCase();
        const preferences = req.body?.preferences || {};
        if (req.body?.website) return res.status(201).json({ success: true, message: 'Subscribed successfully' }); // spam trap
        if (!isValidEmail(email)) return res.status(400).json({ message: 'A valid email is required' });
        if (JSON.stringify(preferences).length > 1000) return res.status(400).json({ message: 'Invalid preferences' });

        await req.db.run(
            `INSERT INTO newsletter_subscribers (email, preferences, status, updated_at)
             VALUES (?, ?, 'active', CURRENT_TIMESTAMP)
             ON CONFLICT(email) DO UPDATE SET preferences = excluded.preferences, status = 'active', updated_at = CURRENT_TIMESTAMP`,
            [email, JSON.stringify(preferences)]
        );

        res.status(201).json({ success: true, message: 'Subscribed successfully' });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

// Translations
router.get('/translations/:lang', async (req, res) => {
    try {
        const lang = String(req.params.lang || 'en').toLowerCase().replace(/[^a-z]/g, '');
        if (!lang || lang.length > 5) {
            return res.status(400).json({ message: 'Invalid language code' });
        }

        // Default translations for common languages
        const defaultTranslations = {
            en: {
                welcome: 'Welcome',
                home: 'Home',
                about: 'About',
                contact: 'Contact',
                products: 'Products',
                services: 'Services',
                login: 'Login',
                register: 'Register',
                cart: 'Cart',
                search: 'Search',
                price: 'Price',
                quantity: 'Quantity',
                add_to_cart: 'Add to Cart',
                checkout: 'Checkout',
                total: 'Total',
                submit: 'Submit',
                cancel: 'Cancel',
                save: 'Save',
                delete: 'Delete',
                edit: 'Edit',
                loading: 'Loading...',
                error: 'Error',
                success: 'Success',
                warning: 'Warning',
                info: 'Information'
            },
            es: {
                welcome: 'Bienvenido',
                home: 'Inicio',
                about: 'Acerca de',
                contact: 'Contacto',
                products: 'Productos',
                services: 'Servicios',
                login: 'Iniciar sesión',
                register: 'Registrarse',
                cart: 'Carrito',
                search: 'Buscar',
                price: 'Precio',
                quantity: 'Cantidad',
                add_to_cart: 'Agregar al carrito',
                checkout: 'Pagar',
                total: 'Total',
                submit: 'Enviar',
                cancel: 'Cancelar',
                save: 'Guardar',
                delete: 'Eliminar',
                edit: 'Editar',
                loading: 'Cargando...',
                error: 'Error',
                success: 'Éxito',
                warning: 'Advertencia',
                info: 'Información'
            },
            fr: {
                welcome: 'Bienvenue',
                home: 'Accueil',
                about: 'À propos',
                contact: 'Contact',
                products: 'Produits',
                services: 'Services',
                login: 'Connexion',
                register: 'S\'inscrire',
                cart: 'Panier',
                search: 'Rechercher',
                price: 'Prix',
                quantity: 'Quantité',
                add_to_cart: 'Ajouter au panier',
                checkout: 'Payer',
                total: 'Total',
                submit: 'Soumettre',
                cancel: 'Annuler',
                save: 'Enregistrer',
                delete: 'Supprimer',
                edit: 'Modifier',
                loading: 'Chargement...',
                error: 'Erreur',
                success: 'Succès',
                warning: 'Avertissement',
                info: 'Information'
            },
            de: {
                welcome: 'Willkommen',
                home: 'Startseite',
                about: 'Über uns',
                contact: 'Kontakt',
                products: 'Produkte',
                services: 'Dienstleistungen',
                login: 'Anmelden',
                register: 'Registrieren',
                cart: 'Warenkorb',
                search: 'Suchen',
                price: 'Preis',
                quantity: 'Menge',
                add_to_cart: 'In den Warenkorb',
                checkout: 'Kasse',
                total: 'Gesamt',
                submit: 'Absenden',
                cancel: 'Abbrechen',
                save: 'Speichern',
                delete: 'Löschen',
                edit: 'Bearbeiten',
                loading: 'Laden...',
                error: 'Fehler',
                success: 'Erfolg',
                warning: 'Warnung',
                info: 'Information'
            }
        };

        // Check if translations exist in database first
        let translations = null;
        try {
            const dbTranslation = await req.db.get(
                'SELECT translations FROM translations WHERE language_code = ?',
                [lang]
            );
            if (dbTranslation) {
                translations = JSON.parse(dbTranslation.translations);
            }
        } catch (dbError) {
            console.warn('Database translations not available, using defaults:', dbError.message);
        }

        // Use database translations or fall back to defaults
        const responseTranslations = translations || defaultTranslations[lang] || defaultTranslations.en;

        res.json({
            language: lang,
            translations: responseTranslations,
            source: translations ? 'database' : 'default'
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

// Reviews
router.get('/reviews/product/:productId', async (req, res) => {
    try {
        const productId = Number(req.params.productId);
        if (!productId) return res.status(400).json({ message: 'Invalid product id' });

        const rows = await req.db.all(
            `SELECT r.*, u.name as username
             FROM product_reviews r
             LEFT JOIN users u ON r.user_id = u.id
             WHERE r.product_id = ?
             ORDER BY r.created_at DESC`,
            [productId]
        );

        const reviews = rows.map((row) => ({
            _id: String(row.id),
            id: row.id,
            productId: row.product_id,
            rating: row.rating,
            comment: row.comment,
            helpful: row.helpful || 0,
            verified: !!row.verified,
            createdAt: row.created_at,
            user: {
                username: row.username || 'Anonymous'
            }
        }));

        const avg = reviews.length
            ? reviews.reduce((sum, r) => sum + Number(r.rating || 0), 0) / reviews.length
            : 0;

        res.json({ reviews, avgRating: Number(avg.toFixed(1)) });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

router.post('/reviews', protect, async (req, res) => {
    try {
        const { productId, rating } = req.body || {};
        const comment = clean(req.body?.comment, 2000);
        const normalizedProductId = Number(productId);
        const normalizedRating = Number(rating);
        if (!normalizedProductId || !Number.isInteger(normalizedRating) || normalizedRating < 1 || normalizedRating > 5) {
            return res.status(400).json({ message: 'Valid productId and rating (1-5) are required' });
        }

        const product = await req.db.get('SELECT id FROM products WHERE id = ?', [normalizedProductId]);
        if (!product) return res.status(404).json({ message: 'Product not found' });

        const mine = await req.db.get('SELECT id FROM product_reviews WHERE product_id = ? AND user_id = ?', [normalizedProductId, req.user.id]);
        if (mine) return res.status(409).json({ message: 'You have already reviewed this product.' });

        // "Verified purchase": this customer has an order with the product that was not cancelled.
        const orders = await req.db.all("SELECT items FROM orders WHERE user_id = ? AND COALESCE(status, '') != 'Cancelled'", [req.user.id]);
        const bought = orders.some((o) => {
            const items = parseJSONSafe(o.items, []);
            return Array.isArray(items) && items.some((i) => Number(i?.product ?? i?.id) === normalizedProductId);
        });

        const result = await req.db.run(
            `INSERT INTO product_reviews (product_id, user_id, rating, comment, helpful, verified)
             VALUES (?, ?, ?, ?, 0, ?)`,
            [normalizedProductId, req.user.id, normalizedRating, comment, bought ? 1 : 0]
        );

        const created = await req.db.get('SELECT * FROM product_reviews WHERE id = ?', [result.lastID]);
        res.status(201).json({
            _id: String(created.id),
            id: created.id,
            productId: created.product_id,
            rating: created.rating,
            comment: created.comment,
            helpful: created.helpful,
            verified: !!created.verified,
            createdAt: created.created_at
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

router.put('/reviews/:id/helpful', async (req, res) => {
    try {
        await req.db.run(
            'UPDATE product_reviews SET helpful = COALESCE(helpful, 0) + 1, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
            [req.params.id]
        );
        const updated = await req.db.get('SELECT id, helpful FROM product_reviews WHERE id = ?', [req.params.id]);
        if (!updated) return res.status(404).json({ message: 'Review not found' });
        res.json({ _id: String(updated.id), helpful: updated.helpful });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

// Translations
router.get('/translations/:lang', async (req, res) => {
    const lang = String(req.params.lang || 'en').toLowerCase();
    const translationMap = {
        en: {
            'nav.home': 'Home',
            'nav.products': 'Products',
            'nav.about': 'About',
            'nav.contact': 'Contact',
            'nav.cart': 'Cart',
            'nav.login': 'Login',
            'nav.register': 'Register',
            'btn.addToCart': 'Add to Cart',
            'btn.buyNow': 'Buy Now',
            'cart.empty': 'Your cart is empty',
            'cart.total': 'Total',
            'checkout.title': 'Checkout',
            'footer.copyright': '© 2026 Tech Turf. All rights reserved.'
        },
        es: {
            'nav.home': 'Inicio',
            'nav.products': 'Productos',
            'nav.about': 'Acerca de',
            'nav.contact': 'Contacto',
            'nav.cart': 'Carrito',
            'nav.login': 'Iniciar sesión',
            'nav.register': 'Registrarse',
            'btn.addToCart': 'Agregar al carrito',
            'btn.buyNow': 'Comprar ahora',
            'cart.empty': 'Tu carrito está vacío',
            'cart.total': 'Total',
            'checkout.title': 'Pagar',
            'footer.copyright': '© 2026 Tech Turf. Todos los derechos reservados.'
        },
        fr: {
            'nav.home': 'Accueil',
            'nav.products': 'Produits',
            'nav.about': 'À propos',
            'nav.contact': 'Contact',
            'nav.cart': 'Panier',
            'nav.login': 'Connexion',
            'nav.register': 'S\'inscrire',
            'btn.addToCart': 'Ajouter au panier',
            'btn.buyNow': 'Acheter maintenant',
            'cart.empty': 'Votre panier est vide',
            'cart.total': 'Total',
            'checkout.title': 'Commander',
            'footer.copyright': '© 2026 Tech Turf. Tous droits réservés.'
        },
        de: {
            'nav.home': 'Startseite',
            'nav.products': 'Produkte',
            'nav.about': 'Über uns',
            'nav.contact': 'Kontakt',
            'nav.cart': 'Warenkorb',
            'nav.login': 'Anmelden',
            'nav.register': 'Registrieren',
            'btn.addToCart': 'In den Warenkorb',
            'btn.buyNow': 'Jetzt kaufen',
            'cart.empty': 'Ihr Warenkorb ist leer',
            'cart.total': 'Gesamt',
            'checkout.title': 'Kasse',
            'footer.copyright': '© 2026 Tech Turf. Alle Rechte vorbehalten.'
        },
        zh: {
            'nav.home': '首页',
            'nav.products': '产品',
            'nav.about': '关于',
            'nav.contact': '联系',
            'nav.cart': '购物车',
            'nav.login': '登录',
            'nav.register': '注册',
            'btn.addToCart': '加入购物车',
            'btn.buyNow': '立即购买',
            'cart.empty': '您的购物车是空的',
            'cart.total': '总计',
            'checkout.title': '结账',
            'footer.copyright': '© 2026 Tech Turf. 版权所有。'
        }
    };

    res.json(translationMap[lang] || translationMap.en);
});

export default router;
