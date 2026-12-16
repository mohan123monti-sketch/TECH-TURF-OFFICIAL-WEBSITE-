/**
 * Create an admin account, or reset an existing account's password and role.
 *
 * Usage (from the backend folder), PowerShell:
 *   $env:ADMIN_EMAIL="you@example.com"; $env:ADMIN_PASSWORD="a-long-unique-password"; npm run script:admin:reset
 *
 * Optional: $env:ADMIN_ROLE="admin" (default "superadmin").
 * The password must be at least 12 characters. There is no built-in default password.
 */
import sqlite3 from 'sqlite3';
import { open } from 'sqlite';
import bcrypt from 'bcryptjs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

async function resetAdmin() {
    const email = String(process.env.ADMIN_EMAIL || '').trim().toLowerCase();
    const password = String(process.env.ADMIN_PASSWORD || '');
    const role = process.env.ADMIN_ROLE || 'superadmin';

    if (!email || !password) {
        console.error('Set ADMIN_EMAIL and ADMIN_PASSWORD first. See the comment at the top of this file.');
        process.exit(1);
    }
    if (password.length < 12 || /^(admin|password)\d*$/i.test(password)) {
        console.error('ADMIN_PASSWORD is too weak: use at least 12 characters and not a common default.');
        process.exit(1);
    }
    if (!['admin', 'superadmin'].includes(role)) {
        console.error('ADMIN_ROLE must be "admin" or "superadmin".');
        process.exit(1);
    }

    const db = await open({
        filename: path.resolve(__dirname, '../../database/database.sqlite'),
        driver: sqlite3.Database
    });

    const hashed = await bcrypt.hash(password, 10);
    const user = await db.get('SELECT id FROM users WHERE email = ?', [email]);
    if (user) {
        await db.run("UPDATE users SET password = ?, role = ?, account_status = 'active', updated_at = CURRENT_TIMESTAMP WHERE id = ?",
            [hashed, role, user.id]);
        console.log(`Updated ${email}: new password set, role is now ${role}.`);
    } else {
        await db.run("INSERT INTO users (name, email, password, role, account_status) VALUES (?, ?, ?, ?, 'active')",
            ['Admin', email, hashed, role]);
        console.log(`Created ${role} account for ${email}.`);
    }
    await db.close();
}

resetAdmin().catch((err) => { console.error(err); process.exit(1); });
