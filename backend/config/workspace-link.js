import crypto from 'crypto';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

// Read backend/.env by its full path, so the key is found whichever folder the server is started from.
dotenv.config({ path: path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '.env') });

/**
 * Link with the Tech Turf Workspace (the team's CRM).
 *
 * The Workspace backend manages this website through the normal API. It signs in with a shared
 * secret instead of a user account:
 *   x-workspace-key    must equal WORKSPACE_API_KEY (backend/.env)
 *   x-workspace-user   email of the person making the change, for the access log
 *   x-workspace-name   their name, URL-encoded
 *
 * Such a request gets the 'workspace' role (config/roles.js): content, shop and form submissions.
 * It can never reach user accounts, settings, backups or system commands.
 */
const MIN_KEY_LENGTH = 32;

// The only parts of the API the key works on (each as /api/<name> and everything below it).
const ALLOWED_AREAS = [
    'site', 'content', 'page-text', 'blog', 'launches', 'announcements', 'media', 'upload',
    'products', 'orders', 'promos', 'tickets', 'newsletter/subscribers'
];

const configuredKey = () => (process.env.WORKSPACE_API_KEY || '').trim();

if (configuredKey() && configuredKey().length < MIN_KEY_LENGTH) {
    console.warn(`[workspace] WORKSPACE_API_KEY is shorter than ${MIN_KEY_LENGTH} characters, so the Workspace link is off.`);
}

/** Constant-time comparison; always false while the link is not configured. */
export function isWorkspaceKey(provided) {
    const expected = configuredKey();
    if (expected.length < MIN_KEY_LENGTH || typeof provided !== 'string' || !provided) return false;
    const digest = (value) => crypto.createHash('sha256').update(value).digest();
    return crypto.timingSafeEqual(digest(provided), digest(expected));
}

export function isWorkspaceArea(originalUrl) {
    const pathname = String(originalUrl || '').split('?')[0];
    return ALLOWED_AREAS.some((area) => pathname === `/api/${area}` || pathname.startsWith(`/api/${area}/`));
}

/** The person behind the request, as reported by the Workspace. */
export function workspaceUser(req) {
    let name = '';
    try { name = decodeURIComponent(req.get('x-workspace-name') || ''); } catch { name = ''; }
    const email = String(req.get('x-workspace-user') || '').trim().slice(0, 254);
    return { id: null, role: 'workspace', email, name: name.trim().slice(0, 100) || email || 'Workspace' };
}

/** Record every change made through the link in access_logs, once the answer has been sent. */
export function logWorkspaceChange(req) {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method) || !req.res) return;
    const { db, res, user } = req;
    res.once('finish', () => {
        db.run('INSERT INTO access_logs (user_id, action, resource, ip_address, success) VALUES (NULL, ?, ?, ?, ?)', [
            `workspace_${req.method.toLowerCase()}`,
            `${req.originalUrl.split('?')[0]} by ${user.email || 'unknown'}`.slice(0, 500),
            req.ip || '',
            res.statusCode < 400 ? 1 : 0
        ]).catch((error) => console.error('[workspace] could not write the access log:', error.message));
    });
}
