/**
 * Back up the database to backend/backups (or BACKUP_DIR), keeping the newest BACKUP_KEEP copies.
 *
 *   npm run script:db:backup
 *
 * Run it on a schedule, e.g. every night with Windows Task Scheduler or cron, and copy the
 * backups folder somewhere off this machine (cloud drive, another disk) now and then.
 */
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { open } from 'sqlite';
import sqlite3 from 'sqlite3';
import { createBackup, backupDir } from '../../utils/backup.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, '..', '..', '.env') });

const dbFile = path.resolve(__dirname, '..', '..', 'database', 'database.sqlite');
const db = await open({ filename: dbFile, driver: sqlite3.Database });
try {
    const result = await createBackup(db);
    console.log(`Backup written: ${result.path} (${(result.size / 1024).toFixed(0)} KB)`);
    if (result.removed.length) console.log(`Removed ${result.removed.length} old backup(s) from ${backupDir()}`);
} catch (error) {
    console.error('Backup failed:', error.message);
    process.exitCode = 1;
} finally {
    await db.close();
}
