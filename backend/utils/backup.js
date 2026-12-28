import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { siteSettings } from '../config/site-settings.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** Folder for backup copies: BACKUP_DIR, or backend/backups (ignored by git). */
export const backupDir = () => path.resolve(process.env.BACKUP_DIR || path.join(__dirname, '..', 'backups'));
const keepCount = () => siteSettings().backup.retention; // System Settings page; BACKUP_KEEP until it is set there
const NAME_RE = /^tt-backup-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}(-\d+)?\.sqlite$/;

/** Backup files, newest first. */
export function listBackups() {
    const dir = backupDir();
    if (!fs.existsSync(dir)) return [];
    return fs.readdirSync(dir)
        .filter(n => NAME_RE.test(n))
        .map(n => { const s = fs.statSync(path.join(dir, n)); return { filename: n, size: s.size, created_at: s.mtime.toISOString() }; })
        .sort((a, b) => b.created_at.localeCompare(a.created_at));
}

/** Full path of a backup, or null if the name isn't one of ours (blocks ../ tricks). */
export function backupPath(filename) {
    if (!NAME_RE.test(String(filename || ''))) return null;
    const full = path.join(backupDir(), filename);
    return fs.existsSync(full) ? full : null;
}

/**
 * Writes a consistent copy of the live database with SQLite's VACUUM INTO (safe while the
 * site is running, unlike copying the file), then deletes the oldest copies beyond the number to keep.
 */
export async function createBackup(db) {
    const dir = backupDir();
    fs.mkdirSync(dir, { recursive: true });
    const stamp = new Date().toISOString().replace(/\..+$/, '').replace(/:/g, '-');
    let filename = `tt-backup-${stamp}.sqlite`;
    for (let i = 1; fs.existsSync(path.join(dir, filename)); i++) filename = `tt-backup-${stamp}-${i}.sqlite`;
    const target = path.join(dir, filename);

    await db.run('VACUUM INTO ?', [target]);

    const removed = [];
    for (const old of listBackups().slice(keepCount())) {
        fs.unlinkSync(path.join(dir, old.filename));
        removed.push(old.filename);
    }
    return { filename, path: target, size: fs.statSync(target).size, removed };
}
