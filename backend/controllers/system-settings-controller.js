import os from 'os';
import fs from 'fs/promises';
import transporter, { mailInfo } from '../config/mailer.js';
import { clearPageCache } from '../config/page-text.js';
import { siteSettings, readSettings, saveSiteSettings, adminIpAllowed, plainIp } from '../config/site-settings.js';
import { clientIp } from '../middleware/rate-limit.js';
import { createBackup as makeBackup, listBackups, backupPath, backupDir } from '../utils/backup.js';
import { systemCommandsAllowed } from './system-controller.js';

// System Settings Controller. `backup` and `security` can be changed on the page (config/site-settings.js);
// `email` and `api` only show what is set in backend/.env, without any password or key.
const describeSettings = (req) => {
    const { backup, security } = siteSettings();
    return {
        email: mailInfo,
        backup: { ...backup, location: backupDir(), lastBackup: listBackups()[0]?.created_at || null },
        api: {
            corsOrigins: (process.env.CORS_ORIGIN || '').split(',').map((o) => o.trim()).filter(Boolean),
            workspaceLink: (process.env.WORKSPACE_API_KEY || '').trim().length >= 32
        },
        security: { ...security, yourIp: plainIp(clientIp(req)) }
    };
};

export const getSystemSettings = async (req, res) => {
    try {
        res.json(describeSettings(req));
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

export const updateSystemSettings = async (req, res) => {
    try {
        const { settings, error } = readSettings(req.body);
        if (error) return res.status(400).json({ message: error });

        // Settings that would lock every admin out, the sender included, are refused.
        const { require2FA, allowedIPs } = settings.security;
        const canSendCodes = mailInfo.configured || process.env.NODE_ENV !== 'production'; // in development codes are printed in the console
        if (require2FA && !siteSettings().security.require2FA && !canSendCodes) {
            return res.status(400).json({ message: '2-step sign-in emails a code, and email is not set up yet. Add EMAIL_USER and EMAIL_PASS to backend/.env first.' });
        }
        const ip = plainIp(clientIp(req));
        if (!adminIpAllowed(ip, allowedIPs)) {
            return res.status(400).json({ message: `The allowed addresses must include your own (${ip}), or you would lock yourself out.` });
        }

        await saveSiteSettings(req.db, settings, req.user?.id ?? null);
        await req.db.run('INSERT INTO access_logs (user_id, action, resource, ip_address, success) VALUES (?, ?, ?, ?, 1)',
            [req.user?.id ?? null, 'update_settings', 'system settings', ip]);
        res.json({ message: 'Settings saved', ...describeSettings(req) });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// Signs in to the mail server from backend/.env. No email is sent.
export const testEmailConfiguration = async (req, res) => {
    if (!mailInfo.configured) {
        return res.status(400).json({ message: 'Email is not set up: add EMAIL_USER and EMAIL_PASS to backend/.env and restart the server.' });
    }
    let timer;
    try {
        const tooSlow = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('it did not answer within 15 seconds')), 15000); });
        await Promise.race([transporter.verify(), tooSlow]);
        res.json({ message: `Signed in to ${mailInfo.smtpServer} as ${mailInfo.username}.` });
    } catch (error) {
        console.error('[email] test failed:', error.message);
        // 424, not 5xx: the reason is meant for the admin, and 5xx texts are hidden on the live site.
        res.status(424).json({ message: `The mail server ${mailInfo.smtpServer} could not be used: ${error.message}` });
    } finally {
        clearTimeout(timer);
    }
};

// Real backups (this used to wait two seconds and report a made-up success).
export const createBackup = async (req, res) => {
    if (process.env.VERCEL) {
        return res.status(400).json({ message: 'Backups can\'t be stored on Vercel: its disk is temporary. Use your database host\'s backups instead.' });
    }
    try {
        const result = await makeBackup(req.db);
        console.log(`[backup] ${result.filename} created by user ${req.user?.id}`);
        res.json({
            message: 'Backup created successfully',
            filename: result.filename,
            size: `${(result.size / 1024 / 1024).toFixed(2)} MB`,
            location: backupDir(),
            removed: result.removed
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

export const listBackupFiles = (req, res) => {
    res.json({ location: backupDir(), backups: listBackups() });
};

export const downloadBackup = (req, res) => {
    const file = backupPath(req.params.filename);
    if (!file) return res.status(404).json({ message: 'Backup not found' });
    console.log(`[backup] ${req.params.filename} downloaded by user ${req.user?.id}`);
    res.download(file);
};

// The only thing the server keeps in memory is the text it read from the page files, for the page editor.
export const clearSystemCache = async (req, res) => {
    const pages = clearPageCache();
    res.json({ message: pages ? `Cleared the saved texts of ${pages} page${pages === 1 ? '' : 's'}.` : 'There was nothing to clear.' });
};

// PM2 starts the server again as soon as it stops. Without PM2 it would simply stay off.
export const restartSystem = async (req, res) => {
    if (!systemCommandsAllowed()) {
        return res.status(403).json({ message: 'Restarting is turned off on this server (set ALLOW_SYSTEM_COMMANDS=true to allow it).' });
    }
    if (process.env.pm_id === undefined) {
        return res.status(409).json({ message: 'The server was not started with PM2, so it cannot start itself again. Restart it where you started it.' });
    }
    console.log(`[system] restart requested by user ${req.user?.id}`);
    res.json({ message: 'The server is restarting. This takes a few seconds.' });
    setTimeout(() => process.exit(0), 1000);
};

const oneLine = (value) => String(value ?? '').replace(/[\r\n\t]+/g, ' ');

export const exportSystemLogs = async (req, res) => {
    try {
        const [actions, events] = await Promise.all([
            req.db.all(`
                SELECT al.created_at, al.action, al.resource, al.ip_address, al.success, u.email
                FROM access_logs al LEFT JOIN users u ON al.user_id = u.id
                ORDER BY al.id DESC LIMIT 5000`),
            req.db.all('SELECT created_at, type, title, severity, message FROM system_events ORDER BY id DESC LIMIT 1000')
        ]);
        const lines = [
            `Tech Turf logs, exported ${new Date().toISOString()}. Times are UTC, newest first.`,
            '', `ACTIVITY (${actions.length})`,
            ...actions.map((a) => [a.created_at, a.success ? 'ok' : 'failed', a.action, a.resource, a.email, a.ip_address].map(oneLine).join('\t')),
            '', `SYSTEM EVENTS (${events.length})`,
            ...events.map((e) => [e.created_at, e.severity, e.type, e.title, e.message].map(oneLine).join('\t')), ''
        ];
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="system-logs-${new Date().toISOString().split('T')[0]}.log"`);
        res.send(lines.join('\n'));
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

const level = (usage) => (usage > 90 ? 'Critical' : usage > 75 ? 'Warning' : 'Normal');
const measured = (used, total) => { const usage = Math.round((used / total) * 100); return { usage, status: level(usage) }; };

export const getSystemHealth = async (req, res) => {
    try {
        const database = await req.db.get('SELECT 1').then(() => 'Connected').catch(() => 'Error');
        // The disk the website runs on.
        const disk = await fs.statfs(process.cwd()).catch(() => null);
        res.json({
            server: 'Online',
            database,
            api: 'Active',
            storage: disk?.blocks ? measured(disk.blocks - disk.bavail, disk.blocks) : { usage: null, status: 'Unknown' },
            memory: measured(os.totalmem() - os.freemem(), os.totalmem()),
            uptime: process.uptime()
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};
