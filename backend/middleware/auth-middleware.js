import jwt from 'jsonwebtoken';
import dotenv from 'dotenv';
import { JWT_SECRET } from '../config/security.js';
import { isPrivileged, hasPermission, isBlockedStatus } from '../config/roles.js';
import { adminIpAllowed } from '../config/site-settings.js';
import { clientIp } from './rate-limit.js';
import { isWorkspaceKey, isWorkspaceArea, workspaceUser, logWorkspaceChange } from '../config/workspace-link.js';
dotenv.config();


class AuthError extends Error {
    constructor(status, message) { super(message); this.status = status; }
}

/** The Workspace app signs in with a shared key instead of a user's token (config/workspace-link.js). */
const loadWorkspaceUser = (req) => {
    if (!isWorkspaceKey(req.headers['x-workspace-key'])) throw new AuthError(401, 'The Workspace key is missing or wrong.');
    if (!isWorkspaceArea(req.originalUrl)) throw new AuthError(403, 'The Workspace key does not give access to this.');
    req.user = workspaceUser(req);
    logWorkspaceChange(req);
    return true;
};

/**
 * Reads the Bearer token and loads the user from the database.
 *
 * The role and account status always come from the database, not from the token,
 * so removing someone's admin role or suspending them takes effect immediately
 * instead of when their 7-day token expires.
 *
 * Returns true when a valid user was attached to req.user, false when there was no token.
 * Throws AuthError for a bad token, a deleted account or a suspended account.
 */
const loadUserFromToken = async (req) => {
    if (req.headers['x-workspace-key'] !== undefined) return loadWorkspaceUser(req);

    const header = req.headers.authorization || '';
    if (!header.startsWith('Bearer ')) return false;
    const token = header.slice(7).trim();
    if (!token) return false;

    let decoded;
    try {
        decoded = jwt.verify(token, JWT_SECRET);
    } catch {
        throw new AuthError(401, 'Not authorized, token failed.');
    }

    if (!req.db) throw new AuthError(500, 'Database not ready.');
    const user = await req.db.get(
        'SELECT id, name, email, role, account_status FROM users WHERE id = ?',
        [decoded.id]
    );
    if (!user) throw new AuthError(401, 'Not authorized, account no longer exists.');
    if (isBlockedStatus(user.account_status)) throw new AuthError(403, 'This account has been suspended.');

    if (isPrivileged(user.role) && !adminIpAllowed(clientIp(req))) throw new AuthError(403, 'Admin accounts cannot be used from this network address.');

    req.user = { ...decoded, id: user.id, role: user.role || 'user', name: user.name, email: user.email };
    return true;
};

const fail = (res, error) => {
    const status = error instanceof AuthError ? error.status : 401;
    if (!(error instanceof AuthError)) console.error('Auth check error:', error);
    return res.status(status).json({ message: error.message || 'Not authorized.' });
};

export const protect = async (req, res, next) => {
    try {
        if (await loadUserFromToken(req)) return next();
    } catch (error) {
        return fail(res, error);
    }
    return res.status(401).json({ message: 'Not authorized, no token.' });
};

export const optionalAuth = async (req, res, next) => {
    try {
        await loadUserFromToken(req);
    } catch (error) {
        req.user = undefined; // invalid or suspended: continue as a guest
    }
    next();
};

export const singleTenantFallback = async (req, res, next) => {
    try {
        await loadUserFromToken(req);
    } catch (error) {
        req.user = undefined;
    }

    if (!req.user) {
        req.user = { id: 1, role: 'user' };
    }

    next();
};

/** Admins and super-admins only. */
export const adminOnly = (req, res, next) => {
    if (req.user && isPrivileged(req.user.role)) return next();
    res.status(403).json({ message: 'Not authorized as admin.' });
};

/** Super-admins only. */
export const superadminOnly = (req, res, next) => {
    if (req.user && req.user.role === 'superadmin') return next();
    res.status(403).json({ message: 'Only a super-admin can do this.' });
};

/**
 * Admins, super-admins, or a staff role that has any of `permissions`
 * ('content', 'products' or 'support'; see config/roles.js).
 */
export const requirePermission = (...permissions) => (req, res, next) => {
    if (req.user && permissions.some(p => hasPermission(req.user.role, p))) return next();
    res.status(403).json({ message: 'You do not have permission to do this.' });
};
