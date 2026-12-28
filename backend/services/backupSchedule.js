import { siteSettings } from '../config/site-settings.js';
import { createBackup, listBackups } from '../utils/backup.js';

const HOUR = 60 * 60 * 1000;
const EVERY = { daily: 24 * HOUR, weekly: 7 * 24 * HOUR, monthly: 30 * 24 * HOUR };

/** Makes a backup when automatic backups are on and the newest copy is old enough. Returns its name, or null. */
export async function backupIfDue(db, now = Date.now()) {
    const { autoBackup, frequency } = siteSettings().backup;
    if (!autoBackup || process.env.VERCEL) return null;
    const newest = listBackups()[0];
    // Half an hour early is fine: the check runs once an hour and must not slip a little every day.
    if (newest && now - new Date(newest.created_at).getTime() < EVERY[frequency] - HOUR / 2) return null;
    const { filename } = await createBackup(db);
    console.log(`[backup] ${filename} created automatically (${frequency})`);
    return filename;
}

/** Checks shortly after the server starts, then every hour. */
export function startBackupSchedule(db) {
    const check = () => backupIfDue(db).catch((error) => console.error('[backup] automatic backup failed:', error.message));
    setTimeout(check, 60 * 1000).unref();
    setInterval(check, HOUR).unref();
}
