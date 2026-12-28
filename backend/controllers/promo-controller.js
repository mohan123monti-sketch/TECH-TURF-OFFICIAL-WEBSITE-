import { clean } from '../utils/validate.js';


export const getAllPromos = async (req, res) => {
    try {
        const promos = await req.db.all('SELECT * FROM promos ORDER BY created_at DESC');
        res.json(promos);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

/**
 * When a code stops working. A plain date means "until the end of that day in India", and a time
 * without a zone is India time, whatever the server's own clock is set to.
 * Returns null for no end date, or undefined when the value is not a date.
 */
export function promoEnd(value) {
    if (value === undefined || value === null || value === '') return null;
    const text = String(value).trim();
    let end;
    if (/^\d{4}-\d{2}-\d{2}$/.test(text)) end = new Date(`${text}T23:59:59.999+05:30`);
    else if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(text)) end = new Date(`${text}+05:30`);
    else end = new Date(text);
    return Number.isNaN(end.getTime()) ? undefined : end;
}

/** Checks a promo code's fields. With `existing`, a field that was not sent keeps its saved value. */
function readPromo(body, existing = {}) {
    const take = (key, fallback) => (body[key] === undefined ? existing[key] ?? fallback : body[key]);
    let type = take('type', 'percentage');
    if (type === 'percent') type = 'percentage';
    if (!['percentage', 'fixed'].includes(type)) return { message: 'The discount type must be percentage or fixed.' };
    const value = Number(take('value') ?? NaN);
    if (!Number.isFinite(value) || value <= 0) return { message: 'The discount must be a number above 0.' };
    if (type === 'percentage' && value > 100) return { message: 'A percentage can be at most 100.' };
    const minOrder = Number(take('minOrder', 0) || 0);
    if (!Number.isFinite(minOrder) || minOrder < 0) return { message: 'The smallest order must be a number, 0 or more.' };
    const expiryDate = take('expiryDate', null) || null;
    if (promoEnd(expiryDate) === undefined) return { message: 'The end date is not a valid date.' };
    return { promo: { type, value, minOrder, expiryDate, isActive: take('isActive', 1) ? 1 : 0 } };
}

export const createPromo = async (req, res) => {
    const code = clean(req.body.code, 41);
    if (!code || code.length > 40) return res.status(400).json({ message: 'Enter a code of up to 40 characters.' });
    const { promo, message } = readPromo(req.body);
    if (!promo) return res.status(400).json({ message });
    try {
        const taken = await req.db.get('SELECT id FROM promos WHERE upper(code) = upper(?)', [code]);
        if (taken) return res.status(409).json({ message: 'This code already exists.' });
        const result = await req.db.run(
            'INSERT INTO promos (code, type, value, minOrder, expiryDate, isActive) VALUES (?, ?, ?, ?, ?, ?)',
            [code, promo.type, promo.value, promo.minOrder, promo.expiryDate, promo.isActive]
        );
        const newPromo = await req.db.get('SELECT * FROM promos WHERE id = ?', [result.lastID]);
        res.status(201).json(newPromo);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

export const updatePromo = async (req, res) => {
    try {
        const existing = await req.db.get('SELECT * FROM promos WHERE id = ?', [req.params.id]);
        if (!existing) return res.status(404).json({ message: 'Promo code not found' });
        const { promo, message } = readPromo(req.body, existing);
        if (!promo) return res.status(400).json({ message });
        await req.db.run(
            'UPDATE promos SET type=?, value=?, minOrder=?, expiryDate=?, isActive=? WHERE id=?',
            [promo.type, promo.value, promo.minOrder, promo.expiryDate, promo.isActive, existing.id]
        );
        const updatedPromo = await req.db.get('SELECT * FROM promos WHERE id = ?', [existing.id]);
        res.json(updatedPromo);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

export const deletePromo = async (req, res) => {
    try {
        const result = await req.db.run('DELETE FROM promos WHERE id = ?', [req.params.id]);
        if (!result.changes) return res.status(404).json({ message: 'Promo code not found' });
        res.json({ message: 'Promo deleted' });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

/** The discount a code gives on `amount`: never more than the amount, and nothing below its smallest order. */
export function promoDiscount(promo, amount) {
    if (promo.minOrder && amount < Number(promo.minOrder)) return 0;
    const value = Math.max(0, Number(promo.value) || 0);
    const raw = promo.type === 'fixed' ? value : amount * Math.min(value, 100) / 100;
    return Math.round(Math.min(raw, amount) * 100) / 100;
}

/**
 * Works out the discount a promo code gives on a subtotal. Used by the checkout's
 * "Apply" button and again when the order is placed, so the browser can't set its own discount.
 * Returns { promo, discount } or { status, message } when the code can't be used.
 */
export async function computePromo(db, code, subtotal) {
    const typed = String(code || '').trim();
    if (!typed || typed.length > 40) return { status: 404, message: 'Invalid or expired promo code' };
    const promo = await db.get('SELECT * FROM promos WHERE upper(code) = upper(?) AND isActive = 1', [typed]);
    if (!promo) return { status: 404, message: 'Invalid or expired promo code' };
    const end = promoEnd(promo.expiryDate);
    if (end && end < new Date()) return { status: 400, message: 'Promo code has expired' };
    const amount = Number(subtotal) || 0;
    if (promo.minOrder && amount < Number(promo.minOrder)) {
        return { status: 400, message: `This code needs an order of at least INR ${Number(promo.minOrder).toFixed(2)}.` };
    }
    return { promo, discount: promoDiscount(promo, amount) };
}

export const validatePromo = async (req, res) => {
    try {
        const result = await computePromo(req.db, req.body?.code, req.body?.orderTotal);
        if (!result.promo) return res.status(result.status).json({ message: result.message });
        const { promo, discount } = result;
        res.json({ code: promo.code, type: promo.type, value: promo.value, minOrder: promo.minOrder, discount });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};
