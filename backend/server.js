import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { createServer } from 'http';
import { Server } from 'socket.io';
import path from 'path';
import { fileURLToPath } from 'url';
import { initDatabase } from './config/database.js';
import { UPLOADS_DIR } from './config/uploads.js';
import { loadSiteSettings } from './config/site-settings.js';
import { startBackupSchedule } from './services/backupSchedule.js';
import { errorHandler, notFound, hideServerErrors } from './middleware/error-handler.js';
import { protect, adminOnly } from './middleware/auth-middleware.js';
import { rateLimit } from './middleware/rate-limit.js';

// Routes Imports
import authRoutes from './routes/auth-routes.js';
import employeeRoutes from './routes/employee-routes.js';
import clientRoutes from './routes/client-routes.js';
import projectRoutes from './routes/project-routes.js';
import taskRoutes from './routes/task-routes.js';
import brandRoutes from './routes/brand-routes.js';
import campaignRoutes from './routes/campaign-routes.js';
import personaRoutes from './routes/persona-routes.js';
import calendarRoutes from './routes/calendar-routes.js';
import systemRoutes from './routes/system-routes.js';
import attendanceRoutes from './routes/attendance-routes.js';
import transactionRoutes from './routes/transaction-routes.js';
import statsRoutes from './routes/stats-routes.js';
import websiteRoutes from './routes/website-routes.js';
import enhancedAdminRoutes from './routes/enhanced-admin-routes.js';
import systemSettingsRoutes from './routes/system-settings-routes.js';
import adminIntegrationRoutes from './routes/admin-integration-routes.js';
import announcementRoutes from './routes/announcement-routes.js';
import contentRoutes from './routes/content-routes.js';
import siteRoutes from './routes/site-routes.js';
import pageTextRoutes from './routes/page-text-routes.js';
import adminOverviewRoutes from './routes/admin-overview-routes.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const IS_PRODUCTION = process.env.NODE_ENV === 'production' || !!process.env.VERCEL;
// Behind Vercel (or nginx with TRUST_PROXY=true) the real visitor IP and protocol come from proxy headers.
if (process.env.VERCEL || process.env.TRUST_PROXY === 'true') app.set('trust proxy', 1);
const PORT = process.env.PORT || 5001;
const FRONTEND_BASE_URL = process.env.FRONTEND_BASE_URL || 'http://localhost:3601';
const SHOULD_SERVE_FRONTEND =
    process.env.SERVE_FRONTEND === 'true' ||
    process.env.NODE_ENV === 'production';
const FRONTEND_ROOT = path.resolve(__dirname, '..', 'frontend');

// Middleware
const allowedOrigins = process.env.CORS_ORIGIN
    ? process.env.CORS_ORIGIN.split(',').map(o => o.trim())
    : [];

// Allow Chrome's Private Network Access (public HTTPS page → private/loopback backend)
app.use((req, res, next) => {
    if (req.headers['access-control-request-private-network']) {
        res.setHeader('Access-Control-Allow-Private-Network', 'true');
    }
    next();
});

const checkOrigin = (origin, callback) => {
        // Allow server-to-server requests (no origin), all localhost, and configured origins
        if (!origin) return callback(null, true);
        if (allowedOrigins.length === 0) return callback(null, true); // dev: allow all
        const isAllowed =
            allowedOrigins.includes(origin) ||
            /^https?:\/\/localhost(:\d+)?$/.test(origin) ||
            /^https?:\/\/127\.0\.0\.1(:\d+)?$/.test(origin) ||
            // Phones/tablets on the same Wi-Fi during local development (not on Vercel)
            (!process.env.VERCEL && /^https?:\/\/(10|192\.168|172\.(1[6-9]|2\d|3[01]))\.\d+\.\d+(\.\d+)?(:\d+)?$/.test(origin)) ||
            /\.pages\.dev$/.test(origin) ||
            /^https?:\/\/([a-z0-9-]+\.)?techturfofficial\.com(:\d+)?$/.test(origin);
        callback(isAllowed ? null : new Error('Not allowed by CORS'), isAllowed);
};
app.use(cors({ origin: checkOrigin, credentials: true }));
app.disable('x-powered-by');
app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    if (IS_PRODUCTION) res.setHeader('Strict-Transport-Security', 'max-age=63072000; includeSubDomains');
    next();
});
// HTTPS only in production. Vercel already redirects; this covers a VPS behind nginx (TRUST_PROXY=true).
if (IS_PRODUCTION && process.env.TRUST_PROXY === 'true') {
    app.use((req, res, next) => {
        if (req.secure || req.path === '/health') return next();
        return res.redirect(308, `https://${req.get('host')}${req.originalUrl}`);
    });
}
app.use(express.json({ limit: '1mb' }));
app.use(hideServerErrors);

// Initialize Database and Attach to Request
let db;
try {
    db = await initDatabase();
    await loadSiteSettings(db);
    console.log('Database connected and verified.');
} catch (error) {
    console.error('CRITICAL ERROR: Failed to initialize database!', error);
    process.exit(1);
}

app.use((req, res, next) => {
    req.db = db;
    next();
});

// Rate limits (per IP) for endpoints that are attractive to bots and brute-force attempts.
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 20, message: 'Too many attempts. Please wait 15 minutes and try again.' });
const formLimiter = rateLimit({ windowMs: 60 * 60 * 1000, max: 10, message: 'Too many submissions from this network. Please try again later.' });
for (const base of ['/api/auth', '/api/users']) {
    app.use([`${base}/login`, `${base}/register`, `${base}/forgot-password`, `${base}/reset-password`, `${base}/otp`], authLimiter);
}
app.use(['/api/forms/submit', '/api/newsletter/subscribe'], formLimiter);
// Only count the method that matters (e.g. placing orders, not admins listing them).
const only = (method, limiter) => (req, res, next) => (req.method === method ? limiter(req, res, next) : next());
app.use('/api/orders', only('POST', rateLimit({ windowMs: 60 * 60 * 1000, max: 20, message: 'Too many orders from this network. Please try again later.' })));
app.use('/api/promos/validate', rateLimit({ windowMs: 15 * 60 * 1000, max: 20, message: 'Too many promo code attempts. Please wait a few minutes.' }));
app.use('/api/reviews', only('PUT', rateLimit({ windowMs: 60 * 60 * 1000, max: 30, message: 'Too many votes. Please try again later.' })));
app.use('/api/reviews', only('POST', rateLimit({ windowMs: 60 * 60 * 1000, max: 10, message: 'Too many reviews. Please try again later.' })));
app.use('/api/tickets', only('POST', rateLimit({ windowMs: 60 * 60 * 1000, max: 10, message: 'Too many tickets. Please try again later.' })));
app.use('/api/admin/analytics/events', only('POST', rateLimit({ windowMs: 60 * 1000, max: 60, message: 'Too many events.' })));
// A ceiling for everything else, so no single address can flood the API.
app.use('/api', rateLimit({ windowMs: 5 * 60 * 1000, max: 1500, message: 'Too many requests. Please slow down and try again in a few minutes.' }));

// Register Routes
app.use('/api/auth', authRoutes);
app.use('/api/users', authRoutes); // Alias for compatibility with official site
// Internal tools (admin panel only). Every route under these paths requires an admin login;
// previously any registered user could read or change employees, clients, transactions, etc.
const adminArea = [protect, adminOnly];
app.use('/api/employees', ...adminArea, employeeRoutes);
app.use('/api/clients', ...adminArea, clientRoutes);
app.use('/api/projects', projectRoutes); // internal client projects: admin-only inside the router
app.use('/api/tasks', ...adminArea, taskRoutes);
app.use('/api/brandpilot', ...adminArea, brandRoutes);
app.use('/api/campaigns', ...adminArea, campaignRoutes);
app.use('/api/personas', ...adminArea, personaRoutes);
app.use('/api/calendar', ...adminArea, calendarRoutes);
app.use('/api/system', ...adminArea, systemRoutes);
app.use('/api/attendance', ...adminArea, attendanceRoutes);
app.use('/api/transactions', ...adminArea, transactionRoutes);
app.use('/api/site', siteRoutes); // Projects, internships, careers (public read, staff edit)
app.use('/api/page-text', pageTextRoutes); // Text, images and links on the pages (public read, staff edit)
app.use('/api/admin/overview', protect, adminOnly, adminOverviewRoutes); // Admin dashboard numbers
app.use('/api/stats', statsRoutes);
app.use('/api/admin/stats', statsRoutes); // Map for frontend dashboard compatibility
app.use('/api/admin', statsRoutes); // General admin mapping
app.use('/api', websiteRoutes); // Products, Orders, Promos, Announcements, Media
app.use('/api/admin', enhancedAdminRoutes); // Enhanced Admin Features
app.use('/api/admin/system-settings', systemSettingsRoutes); // System Settings
app.use('/api/admin/integration', adminIntegrationRoutes); // Admin Integration & Testing
app.use('/api/announcements', announcementRoutes); // Announcements
app.use('/api/content', contentRoutes); // CMS content routes
// Uploaded files are shown as-is and never run as a page (same rule as vercel.json).
app.use('/uploads', (req, res, next) => {
    res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'; sandbox");
    next();
}, express.static(UPLOADS_DIR));

if (SHOULD_SERVE_FRONTEND && !process.env.VERCEL) {
    app.use(express.static(FRONTEND_ROOT));
}

// Health Check
app.get('/health', (req, res) => {
    res.json({
        success: true,
        message: 'Tech Turf Unified Backend is healthy',
        environment: process.env.NODE_ENV || 'development'
    });
});

app.get('/', (req, res) => {
    if (SHOULD_SERVE_FRONTEND && !process.env.VERCEL) {
        return res.sendFile(path.join(FRONTEND_ROOT, 'index.html'));
    }

    return res.json({ message: 'Tech Turf Unified Backend is running...' });
});

// Convenience redirects for local development when frontend routes are opened on backend port.
app.get(['/admin', '/admin/*', '/pages', '/pages/*'], (req, res) => {
    if (SHOULD_SERVE_FRONTEND) {
        const normalizedPath = String(req.path || '/').replace(/\\/g, '/');
        const relativePath = normalizedPath.replace(/^\/+/, '');
        const directPath = path.resolve(FRONTEND_ROOT, relativePath);

        if (relativePath && directPath.startsWith(FRONTEND_ROOT)) {
            return res.sendFile(directPath, (error) => {
                if (!error) return;
                if (normalizedPath === '/admin' || normalizedPath.startsWith('/admin/')) {
                    return res.sendFile(path.join(FRONTEND_ROOT, 'admin', 'index.html'));
                }
                return res.sendFile(path.join(FRONTEND_ROOT, 'index.html'));
            });
        }

        return res.sendFile(path.join(FRONTEND_ROOT, 'index.html'));
    }

    try {
        const targetUrl = new URL(`${FRONTEND_BASE_URL}${req.originalUrl}`);
        const requestOrigin = `${req.protocol}://${req.get('host')}`;
        const targetOrigin = targetUrl.origin;

        // Guard against self-redirect loops when FRONTEND_BASE_URL is set to backend origin.
        if (requestOrigin === targetOrigin) {
            return res.status(409).json({
                message: 'Frontend redirect target points to backend origin, causing redirect loop.',
                hint: 'Set FRONTEND_BASE_URL to your frontend host, e.g. http://localhost:3601',
                frontendUrl: `http://localhost:3601${req.originalUrl}`
            });
        }

        return res.redirect(302, `${FRONTEND_BASE_URL}${req.originalUrl}`);
    } catch {
        return res.redirect(302, `http://localhost:3601${req.originalUrl}`);
    }
});

// Error Handling Middleware
app.use(notFound);
app.use(errorHandler);

const httpServer = createServer(app);
const io = new Server(httpServer, {
    cors: { origin: checkOrigin, credentials: true }
});

// Socket.io for Real-time Updates
io.on('connection', (socket) => {
    console.log('Client connected:', socket.id);
    socket.on('disconnect', () => console.log('Client disconnected'));
});

// Attach io to app for use in controllers
app.set('io', io);

// Log failures that nothing caught, instead of losing them.
process.on('unhandledRejection', (reason) => console.error('[unhandled rejection]', reason));

if (!process.env.VERCEL) {
    httpServer.listen(PORT, () => {
        console.log(`Server running on port ${PORT}`);
        startBackupSchedule(db);
    });
}

export default app;
export { app, httpServer };
