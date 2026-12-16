import crypto from 'crypto';
import { sendOTPEmail } from './emailService.js';

const MAX_ATTEMPTS = 5; // wrong guesses allowed per emailed code before it stops working

/** 6-digit code from a cryptographically secure source (Math.random is predictable). */
const generateOTP = () => String(crypto.randomInt(100000, 1000000));

export const requestOTP = async (db, email, type = 'Verification') => {
    const otp = generateOTP();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString(); // 10 minutes

    try {
        // One live code per email: a new request replaces the old one.
        await db.run('DELETE FROM otp_codes WHERE email = ?', [email]);
        await db.run('INSERT INTO otp_codes (email, otp, expires_at, attempts) VALUES (?, ?, ?, 0)', [email, otp, expiresAt]);

        try {
            await sendOTPEmail(email, otp, type);
        } catch (mailError) {
            // Local development without a mail account: print the code so the flow can still be tested.
            if (process.env.NODE_ENV !== 'production') {
                console.warn(`[email] Could not send (${mailError.message}). ${type} code for ${email}: ${otp}`);
                return { success: true, message: 'OTP created (printed in the server console).' };
            }
            throw mailError;
        }
        return { success: true, message: 'OTP sent to email.' };
    } catch (error) {
        console.error('OTP Request Error:', error);
        throw error;
    }
};

export const verifyOTP = async (db, email, otp) => {
    try {
        const record = await db.get('SELECT * FROM otp_codes WHERE email = ?', [email]);
        if (!record) return { success: false, message: 'Invalid or expired code.' };

        if (record.expires_at < new Date().toISOString()) {
            await db.run('DELETE FROM otp_codes WHERE email = ?', [email]);
            return { success: false, message: 'This code has expired. Please request a new one.' };
        }

        const given = Buffer.from(String(otp ?? ''));
        const expected = Buffer.from(String(record.otp));
        const matches = given.length === expected.length && crypto.timingSafeEqual(given, expected);
        if (!matches) {
            const attempts = (record.attempts || 0) + 1;
            if (attempts >= MAX_ATTEMPTS) {
                await db.run('DELETE FROM otp_codes WHERE email = ?', [email]);
                return { success: false, message: 'Too many wrong codes. Please request a new one.' };
            }
            await db.run('UPDATE otp_codes SET attempts = ? WHERE id = ?', [attempts, record.id]);
            return { success: false, message: 'Invalid or expired code.' };
        }

        await db.run('DELETE FROM otp_codes WHERE email = ?', [email]);
        return { success: true };
    } catch (error) {
        console.error('OTP Verification Error:', error);
        throw error;
    }
};
