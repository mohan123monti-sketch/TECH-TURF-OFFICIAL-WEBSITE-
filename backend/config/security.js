import crypto from 'crypto';
import dotenv from 'dotenv';
dotenv.config();

/**
 * JWT signing secret.
 *
 * Production: JWT_SECRET must be set (at least 32 characters) or the server
 * refuses to start. A missing secret used to fall back to the word 'secret',
 * which let anyone forge an admin token.
 *
 * Development: if it's missing, a random secret is generated for this run, so
 * logins work locally but are invalidated whenever the server restarts.
 */
function resolveJwtSecret() {
    const fromEnv = (process.env.JWT_SECRET || '').trim();
    const isProduction = process.env.NODE_ENV === 'production' || !!process.env.VERCEL;

    if (fromEnv && fromEnv.length >= 32 && fromEnv !== 'secret') return fromEnv;

    if (isProduction) {
        throw new Error(
            'JWT_SECRET is missing or too short (min 32 characters). ' +
            'Set it in the environment, e.g. node -e "console.log(require(\'crypto\').randomBytes(64).toString(\'hex\'))"'
        );
    }

    console.warn('[security] JWT_SECRET is not set (or too short). Using a random secret for this run; ' +
        'logins will reset when the server restarts. Set JWT_SECRET in backend/.env.');
    return crypto.randomBytes(64).toString('hex');
}

export const JWT_SECRET = resolveJwtSecret();
