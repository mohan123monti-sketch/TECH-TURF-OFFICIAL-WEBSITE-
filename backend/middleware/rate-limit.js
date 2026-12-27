import { isWorkspaceKey } from '../config/workspace-link.js';

/**
 * Minimal in-memory rate limiter (no extra dependency).
 *
 * Counts requests per client IP in a fixed time window. Good enough for a
 * single server process; on serverless (Vercel) each instance keeps its own
 * counts, so it slows down abuse rather than giving an exact global limit.
 */
/**
 * The visitor's IP address. X-Forwarded-For is only believed behind a proxy that sets it
 * (Vercel, or TRUST_PROXY=true for nginx and similar); otherwise a client could send a
 * different made-up address with every request and never hit a limit.
 */
export function clientIp(req) {
    const behindProxy = !!process.env.VERCEL || process.env.TRUST_PROXY === 'true';
    if (behindProxy) {
        const forwarded = String(req.headers['x-vercel-forwarded-for'] || req.headers['x-real-ip'] || req.headers['x-forwarded-for'] || '')
            .split(',')[0].trim();
        if (forwarded) return forwarded;
    }
    return req.socket?.remoteAddress || req.ip || 'unknown';
}

export function rateLimit({ windowMs = 15 * 60 * 1000, max = 100, message = 'Too many requests. Please try again later.' } = {}) {
    const hits = new Map(); // ip -> { count, resetAt }

    // Drop expired entries now and then so the map can't grow without bound.
    const sweep = setInterval(() => {
        const now = Date.now();
        for (const [ip, entry] of hits) if (entry.resetAt <= now) hits.delete(ip);
    }, Math.max(windowMs, 60 * 1000));
    if (sweep.unref) sweep.unref();

    return function rateLimitMiddleware(req, res, next) {
        if (req.method === 'OPTIONS') return next();
        // The whole team reaches the API from the Workspace server's one address. A wrong key is still counted.
        if (isWorkspaceKey(req.headers['x-workspace-key'])) return next();
        const ip = clientIp(req);
        const now = Date.now();

        let entry = hits.get(ip);
        if (!entry || entry.resetAt <= now) {
            entry = { count: 0, resetAt: now + windowMs };
            hits.set(ip, entry);
        }
        entry.count += 1;

        const remaining = Math.max(0, max - entry.count);
        res.setHeader('RateLimit-Limit', String(max));
        res.setHeader('RateLimit-Remaining', String(remaining));
        res.setHeader('RateLimit-Reset', String(Math.ceil((entry.resetAt - now) / 1000)));

        if (entry.count > max) {
            res.setHeader('Retry-After', String(Math.ceil((entry.resetAt - now) / 1000)));
            return res.status(429).json({ message });
        }
        next();
    };
}
