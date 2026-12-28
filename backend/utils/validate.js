import crypto from 'crypto';
import { siteSettings } from '../config/site-settings.js';

/** Shared server-side checks. The browser checks forms too, but anyone can skip those. */

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export const isValidEmail = (v) => typeof v === 'string' && v.trim().length <= 254 && EMAIL_RE.test(v.trim());

const COMMON_PASSWORDS = new Set([
    'password', 'password1', 'password123', '12345678', '123456789', '1234567890', 'qwerty123',
    'admin123', 'admin@123', 'welcome123', 'iloveyou', 'abc12345', 'techturf', 'techturf123', 'letmein123'
]);

/** Returns a message explaining what's wrong with the password, or null when it's acceptable. */
export function passwordProblem(password) {
    const p = typeof password === 'string' ? password : '';
    if (p.length < 8) return 'Password must be at least 8 characters.';
    if (p.length > 128) return 'Password must be at most 128 characters.';
    if (!/[A-Za-z]/.test(p) || !/\d/.test(p)) return 'Password must include at least one letter and one number.';
    if (siteSettings().security.passwordPolicy === 'strong' && !/[^A-Za-z0-9\s]/.test(p)) return 'Password must include at least one symbol, such as ! or #.';
    if (COMMON_PASSWORDS.has(p.toLowerCase())) return 'That password is too common. Please choose another.';
    return null;
}

/** Compares two secrets in constant time, so response timing doesn't leak how much matched. */
export function safeEqual(a, b) {
    const x = Buffer.from(String(a ?? ''));
    const y = Buffer.from(String(b ?? ''));
    if (x.length !== y.length) return false;
    return crypto.timingSafeEqual(x, y);
}

/** Number of web links in a piece of text (used to spot link spam in contact forms). */
export const countLinks = (text) => (String(text || '').match(/https?:\/\/|www\./gi) || []).length;

/** Trimmed string cut to `max` characters, or '' for anything that isn't a string or number. */
export const clean = (v, max) => (typeof v === 'string' || typeof v === 'number') ? String(v).trim().slice(0, max) : '';
