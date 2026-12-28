import fs from 'fs';
import { uploadFilePath } from '../config/uploads.js';

const normalizeImageUrl = (value) => {
    if (!value) return '';
    return String(value).trim().replace(/\\/g, '/');
};

const isLocalUploadUrl = (value) => {
    const normalized = normalizeImageUrl(value);
    return normalized.startsWith('/uploads/') || normalized.startsWith('uploads/');
};
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { OAuth2Client } from 'google-auth-library';
import { isPrivileged, isStaff, isBlockedStatus, checkUserChange } from '../config/roles.js';

// Where each role lands in the admin panel after signing in (null = not staff).
const ADMIN_HOME = {
    superadmin: '/admin/dashboard.html',
    admin: '/admin/dashboard.html',
    content_manager: '/admin/projects.html',
    product_manager: '/admin/products.html',
    support_agent: '/admin/support.html'
};
const SUSPENDED_MESSAGE = 'This account has been suspended. Please contact Tech Turf.';
import { requestOTP, verifyOTP } from '../services/otpService.js';
import dotenv from 'dotenv';
import crypto from 'crypto';
import { JWT_SECRET } from '../config/security.js';
import { isValidEmail, passwordProblem } from '../utils/validate.js';
import { clearUserLinks } from '../utils/user-links.js';
import { siteSettings, adminIpAllowed } from '../config/site-settings.js';
import { clientIp } from '../middleware/rate-limit.js';

// After this many wrong passwords in a row an account is locked for LOCK_MINUTES.
const LOCK_AFTER = 5;
const LOCK_MINUTES = 15;
dotenv.config();

export const getGoogleConfig = (req, res) => {
    res.json({ clientId: process.env.GOOGLE_CLIENT_ID || '' });
};

const client = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

const buildSafeName = (name, email) => {
    const cleanName = (name || '').trim();
    if (cleanName) return cleanName;

    const localPart = String(email || '').split('@')[0].trim();
    if (localPart) return localPart;

    return 'User';
};

const toNullIfEmpty = (value) => {
    const trimmed = typeof value === 'string' ? value.trim() : value;
    return trimmed ? trimmed : null;
};

const selectPrimaryAddress = async (db, userId) => {
    return db.get(
        'SELECT * FROM user_addresses WHERE user_id = ? ORDER BY isDefault DESC, created_at DESC LIMIT 1',
        [userId]
    );
};

const selectPrimaryPayment = async (db, userId) => {
    return db.get(
        'SELECT * FROM user_payment_details WHERE user_id = ? ORDER BY updated_at DESC, created_at DESC LIMIT 1',
        [userId]
    );
};

const selectUserCart = async (db, userId) => {
    return db.get('SELECT * FROM user_carts WHERE user_id = ?', [userId]);
};

const selectUserWishlist = async (db, userId) => {
    return db.get('SELECT * FROM user_wishlists WHERE user_id = ?', [userId]);
};

const selectUserCompare = async (db, userId) => {
    return db.get('SELECT * FROM user_compares WHERE user_id = ?', [userId]);
};

// Remember when each person last signed in (shown on the admin Users page). Never blocks sign-in.
const recordSignIn = (db, id) => db.run('UPDATE users SET last_login = CURRENT_TIMESTAMP WHERE id = ?', [id]).catch(() => {});

const generateToken = (id, role) => {
    const expiresIn = isPrivileged(role) ? `${siteSettings().security.sessionHours}h` : '7d';
    return jwt.sign({ id, role }, JWT_SECRET, { expiresIn });
};

/** The account for an email, whatever capital letters it is typed with. An exact match wins. */
const findByEmail = (db, email) => (typeof email === 'string'
    ? db.get('SELECT * FROM users WHERE lower(email) = lower(?) ORDER BY email = ? DESC LIMIT 1', [email.trim(), email.trim()])
    : undefined);

/** Answers a finished sign-in. */
const sendSession = async (db, res, user) => {
    const userData = {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        isAdmin: isPrivileged(user.role),
        isStaff: isStaff(user.role),
        adminHome: ADMIN_HOME[user.role] || null
    };
    await recordSignIn(db, user.id);
    res.json({
        ...userData,
        user: userData,
        data: { user: userData },
        token: generateToken(user.id, user.role)
    });
};

/*
 * 2-step sign-in. The first step (password or Google) answers with a short-lived twoStepToken, and the
 * second step needs it: a code alone never signs anyone in. It is signed with a key of its own, so it
 * can't be used as a normal sign-in token.
 */
const TWO_STEP_SECRET = crypto.createHmac('sha256', JWT_SECRET).update('two-step sign-in').digest('hex');
const needsTwoStep = (user) => !!user.two_factor_enabled || (siteSettings().security.require2FA && isPrivileged(user.role));

const startTwoStep = async (db, res, user, type) => {
    let message = '2-Step Verification required. We emailed you a code.';
    try {
        await requestOTP(db, user.email, type);
    } catch (error) {
        console.error('2-step code could not be sent:', error.message);
        message = 'We could not email your code. Use one of your backup codes, or try again later.';
    }
    res.json({
        twoFactorRequired: true,
        email: user.email,
        twoStepToken: jwt.sign({ id: user.id }, TWO_STEP_SECRET, { expiresIn: '10m' }),
        message
    });
};

/** Admins may be limited to certain network addresses (System Settings page). */
const wrongNetwork = (req, user) => isPrivileged(user.role) && !adminIpAllowed(clientIp(req));
const NETWORK_MESSAGE = 'Admin accounts cannot be used from this network address.';

// @desc    Register user
// @route   POST /api/auth/register
export const registerUser = async (req, res) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim() : '';
    const { password } = req.body || {};
    // The sign-up forms (pages/register.html, src/js/core/auth.js) send the Name field as
    // "username"; accept either so the person's name is saved instead of their email.
    const name = [req.body.name, req.body.username, req.body.fullName]
        .find(v => typeof v === 'string' && v.trim());
    const db = req.db;
    const safeName = buildSafeName(name, email);
    const safeUsername = buildSafeName(name, email).toLowerCase().replace(/\s+/g, '.');

    if (!isValidEmail(email)) return res.status(400).json({ message: 'Please enter a valid email address.' });
    const weak = passwordProblem(password);
    if (weak) return res.status(400).json({ message: weak });
    if (name && name.length > 100) return res.status(400).json({ message: 'Name is too long.' });

    try {
        const userExists = await db.get('SELECT id FROM users WHERE lower(email) = lower(?)', [email]);
        if (userExists) return res.status(400).json({ message: 'User already exists' });

        const hashedPassword = await bcrypt.hash(password, 10);
        // Generate backup codes upon registration
        const backupCodes = Array.from({ length: 5 }, () => crypto.randomBytes(4).toString('hex')).join(',');

        const result = await db.run(
            'INSERT INTO users (name, username, email, password, backup_codes) VALUES (?, ?, ?, ?, ?)',
            [safeName, safeUsername, email, hashedPassword, backupCodes]
        );

        const newUser = await db.get('SELECT id, name, email, role FROM users WHERE id = ?', [result.lastID]);
        const userData = { id: newUser.id, name: newUser.name, email: newUser.email, role: newUser.role };
        res.status(201).json({
            ...userData,
            user: userData,
            data: { user: userData },
            token: generateToken(newUser.id, newUser.role)
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// @desc    Login user
// @route   POST /api/auth/login
export const loginUser = async (req, res) => {
    const { email, password } = req.body;
    const db = req.db;

    try {
        const user = await findByEmail(db, email);
        // Same message whether the email or the password is wrong, so the login form
        // can't be used to find out which emails have accounts.
        const invalid = () => res.status(401).json({ message: 'Login failed: incorrect email or password.' });
        if (!user || !user.password) return invalid();

        if (user.locked_until && new Date(user.locked_until) > new Date()) {
            const minutes = Math.max(1, Math.ceil((new Date(user.locked_until) - new Date()) / 60000));
            return res.status(429).json({ message: `Too many wrong passwords. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}, or reset your password.` });
        }

        const isMatch = await bcrypt.compare(String(password || ''), user.password);
        if (!isMatch) {
            const failed = (user.failed_logins || 0) + 1;
            if (failed >= LOCK_AFTER) {
                const until = new Date(Date.now() + LOCK_MINUTES * 60000).toISOString();
                await db.run('UPDATE users SET failed_logins = 0, locked_until = ? WHERE id = ?', [until, user.id]);
                console.warn(`[security] account ${user.id} locked for ${LOCK_MINUTES} minutes after ${failed} wrong passwords`);
            } else {
                await db.run('UPDATE users SET failed_logins = ? WHERE id = ?', [failed, user.id]);
            }
            return invalid();
        }
        if (user.failed_logins || user.locked_until) {
            await db.run('UPDATE users SET failed_logins = 0, locked_until = NULL WHERE id = ?', [user.id]);
        }

        if (isBlockedStatus(user.account_status)) {
            return res.status(403).json({ message: SUSPENDED_MESSAGE });
        }

        if (wrongNetwork(req, user)) return res.status(403).json({ message: NETWORK_MESSAGE });

        if (needsTwoStep(user)) return await startTwoStep(db, res, user, 'Login Verification');

        await sendSession(db, res, user);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// @desc    Google login
// @route   POST /api/auth/google
export const googleLogin = async (req, res) => {
    const { token } = req.body;
    const db = req.db;

    // Without a client ID, verifyIdToken would accept a Google token issued to any app.
    if (!process.env.GOOGLE_CLIENT_ID) return res.status(503).json({ message: 'Google sign-in is not set up on this server.' });
    if (typeof token !== 'string' || !token) return res.status(400).json({ message: 'Missing Google token.' });

    try {
        const ticket = await client.verifyIdToken({
            idToken: token,
            audience: process.env.GOOGLE_CLIENT_ID
        });
        const { sub: google_id, email, name, picture, email_verified } = ticket.getPayload();
        // Only trust the email (and link it to an existing account) when Google has verified it.
        if (!email || email_verified === false) return res.status(400).json({ message: 'Your Google email address is not verified.' });
        const safeName = buildSafeName(name, email);
        const safeUsername = buildSafeName(name, email).toLowerCase().replace(/\s+/g, '.');

        let user = await db.get('SELECT * FROM users WHERE google_id = ?', [google_id]) || await findByEmail(db, email);

        if (!user) {
            const backupCodes = Array.from({ length: 5 }, () => crypto.randomBytes(4).toString('hex')).join(',');
            const result = await db.run(
                'INSERT INTO users (name, username, email, google_id, backup_codes) VALUES (?, ?, ?, ?, ?)',
                [safeName, safeUsername, email, google_id, backupCodes]
            );
            user = await db.get('SELECT * FROM users WHERE id = ?', [result.lastID]);
        } else if (!user.google_id) {
            await db.run('UPDATE users SET google_id = ? WHERE id = ?', [google_id, user.id]);
            user.google_id = google_id;
        }

        if (isBlockedStatus(user.account_status)) {
            return res.status(403).json({ message: SUSPENDED_MESSAGE });
        }

        if (wrongNetwork(req, user)) return res.status(403).json({ message: NETWORK_MESSAGE });

        // Google login also respects 2-Step
        if (needsTwoStep(user)) return await startTwoStep(db, res, user, 'Google Login Verification');

        await sendSession(db, res, user);
    } catch (error) {
        console.error('Google sign-in failed:', error.message);
        res.status(401).json({ message: 'Google sign-in failed. Please try again.' });
    }
};

// @desc    Verify 2-Step and login
// @route   POST /api/auth/otp/verify-2step
export const verifyTwoStep = async (req, res) => {
    const { otp, backupCode, twoStepToken } = req.body;
    const db = req.db;

    let firstStep;
    try {
        firstStep = jwt.verify(String(twoStepToken || ''), TWO_STEP_SECRET);
    } catch {
        return res.status(401).json({ message: 'Please sign in with your password first.' });
    }

    try {
        const user = await db.get('SELECT * FROM users WHERE id = ?', [firstStep.id]);
        if (!user) return res.status(400).json({ message: 'Invalid or expired code' });
        if (isBlockedStatus(user.account_status)) {
            return res.status(403).json({ message: SUSPENDED_MESSAGE });
        }
        if (wrongNetwork(req, user)) return res.status(403).json({ message: NETWORK_MESSAGE });

        if (backupCode) {
            const typed = String(backupCode).trim().toLowerCase();
            const codes = (user.backup_codes || "").split(',').filter(Boolean);
            // Remove the used code in the same step, so it can't be used twice at once.
            const used = codes.includes(typed) && await db.run('UPDATE users SET backup_codes = ? WHERE id = ? AND backup_codes = ?',
                [codes.filter(c => c !== typed).join(','), user.id, user.backup_codes]);
            if (!used?.changes) {
                return res.status(400).json({ message: 'Invalid backup code' });
            }
        } else {
            const verification = await verifyOTP(db, user.email, String(otp ?? '').trim());
            if (!verification.success) return res.status(400).json(verification);
        }

        await sendSession(db, res, user);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// @desc    Forgot Password
// @route   POST /api/auth/forgot-password
export const forgotPassword = async (req, res) => {
    const { email } = req.body;
    const db = req.db;

    try {
        // Same answer either way, so this form can't be used to find out who has an account.
        const generic = { success: true, message: 'If an account exists for this email, a reset code has been sent to it.' };
        if (!isValidEmail(email)) return res.json(generic);
        const user = await db.get('SELECT id, email FROM users WHERE lower(email) = lower(?)', [String(email).trim()]);
        if (user) {
            try {
                await requestOTP(db, user.email, 'Password Reset');
            } catch (mailError) {
                // Don't turn a mail outage into a different answer: that would reveal the account exists.
                console.error('Password reset email failed:', mailError.message);
            }
        }
        res.json(generic);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// @desc    Reset Password
// @route   POST /api/auth/reset-password
export const resetPassword = async (req, res) => {
    const { email, otp, newPassword } = req.body;
    const db = req.db;

    try {
        const weak = passwordProblem(newPassword);
        if (weak) return res.status(400).json({ message: weak });
        if (!isValidEmail(email) || !/^\d{6}$/.test(String(otp ?? '').trim())) {
            return res.status(400).json({ success: false, message: 'Invalid or expired code.' });
        }
        // The code was stored under the account's own email spelling (see forgotPassword),
        // so look the account up case-insensitively and verify against that.
        const user = await db.get('SELECT id, email FROM users WHERE lower(email) = lower(?)', [String(email).trim()]);
        if (!user) return res.status(400).json({ success: false, message: 'Invalid or expired code.' });
        const verification = await verifyOTP(db, user.email, String(otp).trim());
        if (!verification.success) return res.status(400).json(verification);

        const hashedPassword = await bcrypt.hash(newPassword, 10);
        await db.run('UPDATE users SET password = ?, failed_logins = 0, locked_until = NULL WHERE id = ?', [hashedPassword, user.id]);

        res.json({ success: true, message: 'Password reset successful. You can now login.' });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// @desc    Get current user profile
// @route   GET /api/auth/me
export const getMe = async (req, res) => {
    const db = req.db;
    try {
        const user = await db.get('SELECT id, name, email, role, avatar, created_at, two_factor_enabled FROM users WHERE id = ?', [req.user.id]);
        if (!user) return res.status(404).json({ message: 'User not found' });

        const userData = {
            id: user.id,
            name: user.name,
            email: user.email,
            role: user.role,
            avatar: user.avatar,
            created_at: user.created_at,
            two_factor_enabled: !!user.two_factor_enabled
        };

        const employee = await db.get('SELECT * FROM employees WHERE user_id = ?', [user.id]);
        if (employee) {
            userData.employee_profile = {
                ...employee,
                skills: employee.skills ? JSON.parse(employee.skills) : [],
                social_links: employee.social_links ? JSON.parse(employee.social_links) : {}
            };
        }

        res.json({
            ...userData,
            user: userData,
            data: { user: userData }
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// @desc    Get current user profile (frontend compatibility)
// @route   GET /api/users/profile
export const getUserProfile = async (req, res) => {
    const db = req.db;
    try {
        const user = await db.get('SELECT id, name, username, email, role, avatar, phone, company_name, created_at FROM users WHERE id = ?', [req.user.id]);
        if (!user) return res.status(404).json({ message: 'User not found' });

        const address = await selectPrimaryAddress(db, user.id);
        const payment = await selectPrimaryPayment(db, user.id);

        res.json({
            _id: String(user.id),
            id: user.id,
            fullName: user.name,
            name: user.name,
            username: user.username || user.name,
            accountUsername: user.username,
            email: user.email,
            role: user.role,
            avatar: user.avatar,
            phone: user.phone,
            companyName: user.company_name,
            createdAt: user.created_at,
            created_at: user.created_at,
            address: address ? {
                _id: String(address.id),
                id: address.id,
                label: address.label,
                addressLine1: address.address,
                addressLine2: address.addressLine2,
                address: address.address,
                city: address.city,
                state: address.state,
                postalCode: address.postalCode,
                country: address.country,
                phone: address.phone,
                company: address.company,
                gstin: address.gstin,
                isDefault: !!address.isDefault
            } : null,
            payment: payment ? {
                _id: String(payment.id),
                id: payment.id,
                paymentMethod: payment.paymentMethod,
                billingName: payment.billingName,
                billingAddressLine1: payment.billingAddress1,
                billingAddressLine2: payment.billingAddress2,
                billingAddress: payment.billingAddress1,
                billingCity: payment.billingCity,
                billingState: payment.billingState,
                billingPincode: payment.billingPincode,
                billingCountry: payment.billingCountry
            } : null
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// @desc    Update current user profile
// @route   PUT /api/users/profile
export const updateUserProfile = async (req, res) => {
    const db = req.db;
    try {
        const {
            fullName,
            name,
            username,
            avatar,
            bio,
            phone,
            companyName,
            password,
            confirmPassword,
            currentPassword,
            addressLine1,
            addressLine2,
            city,
            state,
            pincode,
            country,
            paymentMethod,
            billingName,
            billingAddressLine1,
            billingAddressLine2,
            billingCity,
            billingState,
            billingPincode,
            billingCountry
        } = req.body || {};

        const nextName = buildSafeName(fullName || name || username, req.user.email);
        const nextUsername = toNullIfEmpty(username);
        const nextPhone = toNullIfEmpty(phone);
        const nextCompanyName = toNullIfEmpty(companyName);

        if ((password || confirmPassword) && password !== confirmPassword) {
            return res.status(400).json({ message: 'Passwords do not match' });
        }

        if (password) {
            const weak = passwordProblem(password);
            if (weak) return res.status(400).json({ message: weak });
            // A stolen session alone must not be enough to take over the account.
            const current = await db.get('SELECT password FROM users WHERE id = ?', [req.user.id]);
            if (current?.password && !(await bcrypt.compare(String(currentPassword || ''), current.password))) {
                return res.status(400).json({ message: 'Your current password is incorrect.' });
            }
            const hashedPassword = await bcrypt.hash(password, 10);
            await db.run(
                'UPDATE users SET name = ?, username = ?, avatar = COALESCE(?, avatar), bio = COALESCE(?, bio), phone = ?, company_name = ?, password = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
                [nextName, nextUsername, avatar || null, bio || null, nextPhone, nextCompanyName, hashedPassword, req.user.id]
            );
        } else {
            await db.run(
                'UPDATE users SET name = ?, username = ?, avatar = COALESCE(?, avatar), bio = COALESCE(?, bio), phone = ?, company_name = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
                [nextName, nextUsername, avatar || null, bio || null, nextPhone, nextCompanyName, req.user.id]
            );
        }

        const addressProvided = [addressLine1, city, state, pincode, country, addressLine2].some((value) => String(value || '').trim());
        if (addressProvided) {
            const existingAddress = await db.get(
                'SELECT id FROM user_addresses WHERE user_id = ? ORDER BY isDefault DESC, created_at DESC LIMIT 1',
                [req.user.id]
            );
            const normalizedAddressLine1 = toNullIfEmpty(addressLine1);
            const normalizedCity = toNullIfEmpty(city);
            const normalizedState = toNullIfEmpty(state);
            const normalizedPincode = toNullIfEmpty(pincode);
            const normalizedCountry = toNullIfEmpty(country) || 'India';
            const normalizedAddressLine2 = toNullIfEmpty(addressLine2);

            if (!normalizedAddressLine1 || !normalizedCity || !normalizedState || !normalizedPincode) {
                return res.status(400).json({ message: 'Address line 1, city, state, and pincode are required' });
            }

            if (existingAddress) {
                await db.run(
                    `UPDATE user_addresses
                     SET label = ?, address = ?, addressLine2 = ?, city = ?, state = ?, postalCode = ?, country = ?, updated_at = CURRENT_TIMESTAMP
                     WHERE id = ? AND user_id = ?`,
                    ['Primary', normalizedAddressLine1, normalizedAddressLine2, normalizedCity, normalizedState, normalizedPincode, normalizedCountry, existingAddress.id, req.user.id]
                );
            } else {
                await db.run(
                    `INSERT INTO user_addresses (
                        user_id, label, address, addressLine2, city, state, postalCode, country, isDefault
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`,
                    [req.user.id, 'Primary', normalizedAddressLine1, normalizedAddressLine2, normalizedCity, normalizedState, normalizedPincode, normalizedCountry]
                );
            }
        }

        const paymentProvided = [paymentMethod, billingName, billingAddressLine1, billingCity, billingState, billingPincode, billingCountry, billingAddressLine2].some((value) => String(value || '').trim());
        if (paymentProvided) {
            const existingPayment = await db.get(
                'SELECT id FROM user_payment_details WHERE user_id = ? ORDER BY updated_at DESC, created_at DESC LIMIT 1',
                [req.user.id]
            );

            const normalizedPaymentMethod = toNullIfEmpty(paymentMethod) || 'COD';
            const normalizedBillingName = toNullIfEmpty(billingName) || nextName;
            const normalizedBillingAddress1 = toNullIfEmpty(billingAddressLine1);
            const normalizedBillingAddress2 = toNullIfEmpty(billingAddressLine2);
            const normalizedBillingCity = toNullIfEmpty(billingCity);
            const normalizedBillingState = toNullIfEmpty(billingState);
            const normalizedBillingPincode = toNullIfEmpty(billingPincode);
            const normalizedBillingCountry = toNullIfEmpty(billingCountry) || 'India';

            if (existingPayment) {
                await db.run(
                    `UPDATE user_payment_details
                     SET paymentMethod = ?, billingName = ?, billingAddress1 = ?, billingAddress2 = ?, billingCity = ?, billingState = ?, billingPincode = ?, billingCountry = ?, updated_at = CURRENT_TIMESTAMP
                     WHERE id = ? AND user_id = ?`,
                    [normalizedPaymentMethod, normalizedBillingName, normalizedBillingAddress1, normalizedBillingAddress2, normalizedBillingCity, normalizedBillingState, normalizedBillingPincode, normalizedBillingCountry, existingPayment.id, req.user.id]
                );
            } else {
                await db.run(
                    `INSERT INTO user_payment_details (
                        user_id, paymentMethod, billingName, billingAddress1, billingAddress2, billingCity, billingState, billingPincode, billingCountry
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                    [req.user.id, normalizedPaymentMethod, normalizedBillingName, normalizedBillingAddress1, normalizedBillingAddress2, normalizedBillingCity, normalizedBillingState, normalizedBillingPincode, normalizedBillingCountry]
                );
            }
        }

        const updated = await db.get('SELECT id, name, username, email, role, avatar, bio, phone, company_name, created_at FROM users WHERE id = ?', [req.user.id]);
        const savedAddress = await selectPrimaryAddress(db, req.user.id);
        const savedPayment = await selectPrimaryPayment(db, req.user.id);
        res.json({
            _id: String(updated.id),
            id: updated.id,
            fullName: updated.name,
            username: updated.username || updated.name,
            name: updated.name,
            email: updated.email,
            role: updated.role,
            avatar: updated.avatar,
            bio: updated.bio,
            phone: updated.phone,
            companyName: updated.company_name,
            createdAt: updated.created_at,
            created_at: updated.created_at,
            address: savedAddress ? {
                _id: String(savedAddress.id),
                id: savedAddress.id,
                label: savedAddress.label,
                addressLine1: savedAddress.address,
                addressLine2: savedAddress.addressLine2,
                address: savedAddress.address,
                city: savedAddress.city,
                state: savedAddress.state,
                postalCode: savedAddress.postalCode,
                country: savedAddress.country,
                phone: savedAddress.phone,
                company: savedAddress.company,
                gstin: savedAddress.gstin,
                isDefault: !!savedAddress.isDefault
            } : null,
            payment: savedPayment ? {
                _id: String(savedPayment.id),
                id: savedPayment.id,
                paymentMethod: savedPayment.paymentMethod,
                billingName: savedPayment.billingName,
                billingAddressLine1: savedPayment.billingAddress1,
                billingAddressLine2: savedPayment.billingAddress2,
                billingAddress: savedPayment.billingAddress1,
                billingCity: savedPayment.billingCity,
                billingState: savedPayment.billingState,
                billingPincode: savedPayment.billingPincode,
                billingCountry: savedPayment.billingCountry
            } : null
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// @desc    Get saved user addresses
// @route   GET /api/users/addresses
export const getUserAddresses = async (req, res) => {
    const db = req.db;
    try {
        const rows = await db.all(
            'SELECT * FROM user_addresses WHERE user_id = ? ORDER BY isDefault DESC, created_at DESC',
            [req.user.id]
        );

        const addresses = rows.map((a) => ({
            _id: String(a.id),
            id: a.id,
            label: a.label,
            address: a.address,
            addressLine1: a.address,
            addressLine2: a.addressLine2,
            city: a.city,
            state: a.state,
            postalCode: a.postalCode,
            country: a.country,
            phone: a.phone,
            company: a.company,
            gstin: a.gstin,
            isDefault: !!a.isDefault,
            createdAt: a.created_at,
            updatedAt: a.updated_at
        }));

        res.json({ addresses });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// @desc    Save a user address
// @route   POST /api/users/addresses
export const addUserAddress = async (req, res) => {
    const db = req.db;
    try {
        const {
            label = 'Saved',
            address = '',
            addressLine1 = '',
            addressLine2 = '',
            city = '',
            state = '',
            postalCode = '',
            country = 'India',
            phone = '',
            company = '',
            gstin = '',
            isDefault = false
        } = req.body || {};

        const normalizedAddress = (addressLine1 || address || '').trim();
        if (!normalizedAddress || !city || !state || !postalCode) {
            return res.status(400).json({ message: 'address, city, state, and postalCode are required' });
        }

        if (isDefault) {
            await db.run('UPDATE user_addresses SET isDefault = 0 WHERE user_id = ?', [req.user.id]);
        }

        const result = await db.run(
            `INSERT INTO user_addresses (
                user_id, label, address, addressLine2, city, state, postalCode, country, phone, company, gstin, isDefault
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [req.user.id, label, normalizedAddress, toNullIfEmpty(addressLine2), city, state, postalCode, country, phone, company, gstin, isDefault ? 1 : 0]
        );

        const row = await db.get('SELECT * FROM user_addresses WHERE id = ?', [result.lastID]);
        res.status(201).json({
            _id: String(row.id),
            id: row.id,
            label: row.label,
            address: row.address,
            addressLine1: row.address,
            addressLine2: row.addressLine2,
            city: row.city,
            state: row.state,
            postalCode: row.postalCode,
            country: row.country,
            phone: row.phone,
            company: row.company,
            gstin: row.gstin,
            isDefault: !!row.isDefault,
            createdAt: row.created_at,
            updatedAt: row.updated_at
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// @desc    Get saved shopping cart
// @route   GET /api/users/cart
export const getUserCart = async (req, res) => {
    const db = req.db;
    try {
        const cartRow = await selectUserCart(db, req.user.id);
        const cart = cartRow?.cart ? JSON.parse(cartRow.cart) : [];
        res.json({ cart });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// @desc    Save shopping cart
// @route   PUT /api/users/cart
export const saveUserCart = async (req, res) => {
    const db = req.db;
    try {
        const cart = Array.isArray(req.body?.cart) ? req.body.cart : [];
        await db.run(
            `INSERT INTO user_carts (user_id, cart, updated_at)
             VALUES (?, ?, CURRENT_TIMESTAMP)
             ON CONFLICT(user_id) DO UPDATE SET cart = excluded.cart, updated_at = CURRENT_TIMESTAMP`,
            [req.user.id, JSON.stringify(cart)]
        );

        res.json({ success: true, cart });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// @desc    Get saved wishlist
// @route   GET /api/users/wishlist
export const getUserWishlist = async (req, res) => {
    const db = req.db;
    try {
        const wishlistRow = await selectUserWishlist(db, req.user.id);
        const items = wishlistRow?.items ? JSON.parse(wishlistRow.items) : [];
        res.json({ items });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// @desc    Save wishlist
// @route   PUT /api/users/wishlist
export const saveUserWishlist = async (req, res) => {
    const db = req.db;
    try {
        const items = Array.isArray(req.body?.items) ? req.body.items : [];
        await db.run(
            `INSERT INTO user_wishlists (user_id, items, updated_at)
             VALUES (?, ?, CURRENT_TIMESTAMP)
             ON CONFLICT(user_id) DO UPDATE SET items = excluded.items, updated_at = CURRENT_TIMESTAMP`,
            [req.user.id, JSON.stringify(items)]
        );

        res.json({ success: true, items });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// @desc    Get saved compare list
// @route   GET /api/users/compare
export const getUserCompare = async (req, res) => {
    const db = req.db;
    try {
        const compareRow = await selectUserCompare(db, req.user.id);
        const items = compareRow?.items ? JSON.parse(compareRow.items) : [];
        res.json({ items });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// @desc    Save compare list
// @route   PUT /api/users/compare
export const saveUserCompare = async (req, res) => {
    const db = req.db;
    try {
        const items = Array.isArray(req.body?.items) ? req.body.items : [];
        await db.run(
            `INSERT INTO user_compares (user_id, items, updated_at)
             VALUES (?, ?, CURRENT_TIMESTAMP)
             ON CONFLICT(user_id) DO UPDATE SET items = excluded.items, updated_at = CURRENT_TIMESTAMP`,
            [req.user.id, JSON.stringify(items)]
        );

        res.json({ success: true, items });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// @desc    Get public team members for website About page
// @route   GET /api/auth/team
export const getPublicTeam = async (req, res) => {
    const db = req.db;
    try {
        const team = await db.all(
            `SELECT id, name, role, avatar, created_at
             FROM users
             WHERE role != 'user'
             ORDER BY
                CASE role
                    WHEN 'superadmin' THEN 1
                    WHEN 'admin' THEN 2
                    WHEN 'content_manager' THEN 3
                    WHEN 'product_manager' THEN 4
                    WHEN 'support_agent' THEN 5
                    ELSE 6
                END,
                created_at ASC
             LIMIT 9`
        );

        res.json(team);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// @desc    Generate new backup codes for 2FA
// @route   POST /api/auth/backup-codes
export const generateBackupCodes = async (req, res) => {
    const db = req.db;
    try {
        const newCodes = Array.from({ length: 8 }, () => crypto.randomBytes(4).toString('hex'));
        const codesString = newCodes.join(',');
        await db.run('UPDATE users SET backup_codes = ? WHERE id = ?', [codesString, req.user.id]);
        res.json({ success: true, backupCodes: newCodes, message: 'New backup codes generated. Save these in a safe place.' });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// @desc    Get all users (Admin only)
// @route   GET /api/users
export const getAllUsers = async (req, res) => {
    const db = req.db;
    try {
        const users = await db.all('SELECT id, name, email, role, avatar, created_at FROM users');
        res.json(users);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// @desc    Delete a user
// @route   DELETE /api/users/:id
export const deleteUser = async (req, res) => {
    const db = req.db;
    try {
        const user = await db.get('SELECT id, email, avatar, role, account_status FROM users WHERE id = ?', [req.params.id]);
        if (!user) {
            return res.status(404).json({ message: 'User not found' });
        }
        const denied = await checkUserChange(db, req.user, user, { deleting: true });
        if (denied) return res.status(403).json({ message: denied });

        if (isLocalUploadUrl(user.avatar)) {
            const filePath = uploadFilePath(user.avatar);
            if (filePath && fs.existsSync(filePath)) {
                fs.unlinkSync(filePath);
            }

            await db.run(
                `DELETE FROM media
                 WHERE REPLACE(filepath, '\\', '/') = ?
                    OR REPLACE(filepath, '\\', '/') = ?
                    OR REPLACE(filepath, '\\', '/') = ?`,
                [
                    normalizeImageUrl(user.avatar).replace(/^\//, ''),
                    normalizeImageUrl(user.avatar),
                    filePath.replace(/\\/g, '/')
                ]
            );
        }

        // The activity log keeps saying who did it, by email, after the account is gone.
        if (isStaff(user.role)) {
            await db.run("UPDATE access_logs SET resource = COALESCE(resource, '') || ' by ' || ? WHERE user_id = ?", [`${user.email} (deleted account)`, user.id]);
        }
        await clearUserLinks(db, user.id);
        await db.run('DELETE FROM users WHERE id = ?', [user.id]);
        res.json({ message: 'User deleted successfully' });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// @desc    Update a user's role
// @route   PUT /api/users/:id/role
export const updateUserRole = async (req, res) => {
    const db = req.db;
    const { role } = req.body;
    if (!role) return res.status(400).json({ message: 'A role is required' });
    try {
        const user = await db.get('SELECT id, role, account_status FROM users WHERE id = ?', [req.params.id]);
        if (!user) return res.status(404).json({ message: 'User not found' });
        const denied = await checkUserChange(db, req.user, user, { role });
        if (denied) return res.status(403).json({ message: denied });
        await db.run('UPDATE users SET role = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [role, req.params.id]);
        res.json({ message: 'User role updated successfully', role });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};