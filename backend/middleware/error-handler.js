import path from 'path';
import { fileURLToPath } from 'url';
import { explainDbError } from '../utils/db-errors.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const IS_PRODUCTION = () => process.env.NODE_ENV === 'production' || !!process.env.VERCEL;
const GENERIC = 'Something went wrong on our side. Please try again in a moment.';

/**
 * When the database refuses a value (missing, already used, or linked to something else), the sender
 * can fix it: answer 400 or 409 with a clear message instead of a server error.
 *
 * In production, API answers with a 5xx status never show the internal error text
 * (SQL errors, file paths, library messages): many routes reply with error.message.
 * The real message is logged on the server instead.
 */
export const hideServerErrors = (req, res, next) => {
    if (!req.originalUrl.startsWith('/api/')) return next();
    const json = res.json.bind(res);
    res.json = (body) => {
        const refused = res.statusCode === 500 && explainDbError(body?.message);
        if (refused) {
            console.warn(`[api ${refused.status}] ${req.method} ${req.originalUrl}:`, body.message);
            res.status(refused.status);
            return json({ message: refused.message });
        }
        if (IS_PRODUCTION() && res.statusCode >= 500 && res.statusCode !== 503) {
            console.error(`[api ${res.statusCode}] ${req.method} ${req.originalUrl}:`, body && body.message ? body.message : body);
            return json({ message: GENERIC });
        }
        return json(body);
    };
    next();
};

export const errorHandler = (err, req, res, next) => {
    // Errors from the JSON body parser and CORS are the client's fault, not a server failure.
    let statusCode = err.status || err.statusCode || (res.statusCode >= 400 ? res.statusCode : 500);
    let message = err.message;
    if (err.type === 'entity.parse.failed') { statusCode = 400; message = 'The request body is not valid JSON.'; }
    else if (err.type === 'entity.too.large') { statusCode = 413; message = 'The request is too large.'; }
    else if (err.message === 'Not allowed by CORS') { statusCode = 403; message = 'This website is not allowed to use the API.'; }
    else if (err.name === 'MulterError') { statusCode = 400; }

    if (statusCode >= 500) console.error(`[error] ${req.method} ${req.originalUrl}:`, err);
    res.status(statusCode);

    if (req.originalUrl && req.originalUrl.startsWith('/api/')) {
        const hide = IS_PRODUCTION() && statusCode >= 500;
        return res.json({
            message: hide ? GENERIC : message,
            ...(IS_PRODUCTION() ? {} : { stack: err.stack })
        });
    }

    if (statusCode === 404) {
        return res.sendFile(path.resolve(__dirname, '../../frontend/pages/404.html'));
    }
    return res.sendFile(path.resolve(__dirname, '../../frontend/pages/500.html'));
};

export const notFound = (req, res, next) => {
    const error = new Error(`Not Found - ${req.originalUrl}`);
    error.status = 404;
    next(error);
};
