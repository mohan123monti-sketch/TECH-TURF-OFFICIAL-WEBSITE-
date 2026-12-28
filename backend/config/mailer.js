import nodemailer from 'nodemailer';
import dotenv from 'dotenv';
dotenv.config();

/*
 * Outgoing email (reset codes, 2-step login codes, notifications).
 *
 * Gmail (default): set in backend/.env
 *   EMAIL_USER=your-account@gmail.com
 *   EMAIL_PASS=16-character Google "App password" (not your normal Gmail password;
 *              create one at https://myaccount.google.com/apppasswords, needs 2-Step Verification on)
 *
 * Any other mail provider: also set SMTP_HOST, SMTP_PORT (465 = SSL, 587 = STARTTLS).
 */
const user = (process.env.EMAIL_USER || '').trim();
const pass = (process.env.EMAIL_PASS || '').replace(/\s+/g, ''); // Google shows app passwords with spaces
const host = (process.env.SMTP_HOST || '').trim();
const port = Number(process.env.SMTP_PORT) || 587;

export const mailConfigured = Boolean(user && pass);
/** What the System Settings page shows. Never includes the password. */
export const mailInfo = { configured: mailConfigured, smtpServer: host || 'smtp.gmail.com', smtpPort: host ? port : 465, username: user };
export const mailFrom = process.env.EMAIL_FROM || (user ? `"Tech Turf" <${user}>` : '');

const transporter = nodemailer.createTransport(host
    ? { host, port, secure: port === 465, auth: { user, pass } }
    : { service: 'gmail', auth: { user, pass } });

if (!mailConfigured) {
    console.warn('[email] Not set up: add EMAIL_USER and EMAIL_PASS to backend/.env (see .env.example). ' +
        'Until then no emails are sent' + (process.env.NODE_ENV === 'production' ? '.' : '; codes are printed here instead.'));
}

export default transporter;
