// Uploaded files always live in backend/uploads, whichever folder the server is started from.
// Otherwise pictures disappear when the website is started another way.
import path from 'path';
import { fileURLToPath } from 'url';

export const UPLOADS_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'uploads');

/**
 * Where a saved address such as "/uploads/media/photo.png" is on disk, or '' when it is not an uploaded file.
 * Files are deleted together with their post, product or account, and the address was typed by a person:
 * something like "/uploads/../.env" must never lead to another file.
 */
export const uploadFilePath = (address) => {
    const relative = String(address || '').trim().replace(/\\/g, '/').replace(/^\//, '');
    const file = path.resolve(UPLOADS_DIR, '..', relative);
    return file.startsWith(UPLOADS_DIR + path.sep) ? file : '';
};
