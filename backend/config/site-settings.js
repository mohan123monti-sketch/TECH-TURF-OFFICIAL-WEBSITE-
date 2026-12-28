import net from 'net';

/**
 * Settings an admin can change on the System Settings page. They take effect at once.
 *
 * Stored in system_settings under "settings.backup" and "settings.security" and kept in memory, so
 * reading them costs nothing. Email, keys and allowed websites are set in backend/.env instead: this
 * table is part of every backup copy, so no password or key may ever be stored in it.
 */
const DEFAULTS = {
    backup: { autoBackup: false, frequency: 'daily', retention: Math.max(1, Number(process.env.BACKUP_KEEP) || 14) },
    security: { require2FA: false, passwordPolicy: 'standard', sessionHours: 168, allowedIPs: [] }
};
const wholeNumber = (min, max, message) => (v) => (String(v).trim() !== '' && Number.isInteger(Number(v)) && v >= min && v <= max ? { value: Number(v) } : { error: message });
const oneOf = (list, message) => (v) => (list.includes(v) ? { value: v } : { error: message });
const yesNo = (v) => ({ value: v === true || v === 1 });

/** "::ffff:10.0.0.1" and "10.0.0.1" are the same address. */
export const plainIp = (ip) => String(ip || '').trim().toLowerCase().replace(/^::ffff:(?=\d+\.)/, '');

const CHECKS = {
    backup: {
        autoBackup: yesNo,
        frequency: oneOf(['daily', 'weekly', 'monthly'], 'Backups can be daily, weekly or monthly.'),
        retention: wholeNumber(1, 365, 'The number of backups to keep must be between 1 and 365.')
    },
    security: {
        require2FA: yesNo,
        passwordPolicy: oneOf(['standard', 'strong'], 'The password policy must be standard or strong.'),
        sessionHours: wholeNumber(1, 720, 'The sign-in time must be between 1 and 720 hours.'),
        allowedIPs(v) {
            const list = [...new Set((Array.isArray(v) ? v : String(v ?? '').split(/[\s,;]+/)).map(plainIp).filter(Boolean))];
            const wrong = list.find((ip) => !net.isIP(ip));
            return wrong ? { error: `"${wrong.slice(0, 60)}" is not an IP address.` } : { value: list };
        }
    }
};

let current = structuredClone(DEFAULTS);
export const siteSettings = () => current;

export async function loadSiteSettings(db) {
    current = structuredClone(DEFAULTS);
    for (const group of Object.keys(DEFAULTS)) {
        const row = await db.get('SELECT value FROM system_settings WHERE key = ?', [`settings.${group}`]);
        let saved = {};
        try { saved = JSON.parse(row?.value || '{}') || {}; } catch { /* unreadable: use the defaults */ }
        for (const [name, check] of Object.entries(CHECKS[group])) {
            const result = saved[name] === undefined ? {} : check(saved[name]);
            if (result.value !== undefined) current[group][name] = result.value;
        }
    }
    return current;
}

/** Checks the settings that were sent; ones left out keep their value. Returns { settings } or { error }. */
export function readSettings(input) {
    const next = structuredClone(current);
    for (const [group, checks] of Object.entries(CHECKS)) {
        for (const [name, check] of Object.entries(checks)) {
            const value = input?.[group]?.[name];
            if (value === undefined) continue;
            const result = check(value);
            if (result.error) return { error: result.error };
            next[group][name] = result.value;
        }
    }
    return { settings: next };
}

export async function saveSiteSettings(db, settings, userId = null) {
    for (const group of Object.keys(DEFAULTS)) {
        await db.run(
            `INSERT INTO system_settings (key, value, description, category, updated_by) VALUES (?, ?, 'System Settings page', 'system', ?)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_by = excluded.updated_by, updated_at = CURRENT_TIMESTAMP`,
            [`settings.${group}`, JSON.stringify(settings[group]), userId]
        );
    }
    current = settings;
}

/** Whether admin accounts may be used from this address. An empty list allows every address. */
export const adminIpAllowed = (ip, list = current.security.allowedIPs) => !list.length || list.includes(plainIp(ip));
