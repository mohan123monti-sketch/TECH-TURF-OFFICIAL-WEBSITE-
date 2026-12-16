
export const getAllPromos = async (req, res) => {
    try {
        const promos = await req.db.all('SELECT * FROM promos ORDER BY created_at DESC');
        res.json(promos);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

export const createPromo = async (req, res) => {
    const { code, type, value, minOrder, expiryDate } = req.body;
    try {
        const result = await req.db.run(
            'INSERT INTO promos (code, type, value, minOrder, expiryDate) VALUES (?, ?, ?, ?, ?)',
            [code, type, value, minOrder, expiryDate]
        );
        const newPromo = await req.db.get('SELECT * FROM promos WHERE id = ?', [result.lastID]);
        res.status(201).json(newPromo);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

export const updatePromo = async (req, res) => {
    const { type, value, minOrder, expiryDate, isActive } = req.body;
    try {
        await req.db.run(
            'UPDATE promos SET type=?, value=?, minOrder=?, expiryDate=?, isActive=? WHERE id=?',
            [type, value, minOrder, expiryDate, isActive ? 1 : 0, req.params.id]
        );
        const updatedPromo = await req.db.get('SELECT * FROM promos WHERE id = ?', [req.params.id]);
        res.json(updatedPromo);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

export const deletePromo = async (req, res) => {
    try {
        await req.db.run('DELETE FROM promos WHERE id = ?', [req.params.id]);
        res.json({ message: 'Promo deleted' });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

/**
 * Works out the discount a promo code gives on a subtotal. Used by the checkout's
 * "Apply" button and again when the order is placed, so the browser can't set its own discount.
 * Returns { promo, discount } or { status, message } when the code can't be used.
 */
export async function computePromo(db, code, subtotal) {
    const clean = String(code || '').trim();
    if (!clean || clean.length > 40) return { status: 404, message: 'Invalid or expired promo code' };
    const promo = await db.get('SELECT * FROM promos WHERE upper(code) = upper(?) AND isActive = 1', [clean]);
    if (!promo) return { status: 404, message: 'Invalid or expired promo code' };
    if (promo.expiryDate && new Date(promo.expiryDate) < new Date()) return { status: 400, message: 'Promo code has expired' };
    const amount = Number(subtotal) || 0;
    if (promo.minOrder && amount < Number(promo.minOrder)) {
        return { status: 400, message: `This code needs an order of at least INR ${Number(promo.minOrder).toFixed(2)}.` };
    }
    const value = Math.max(0, Number(promo.value) || 0);
    const raw = promo.type === 'fixed' ? value : amount * Math.min(value, 100) / 100;
    const discount = Math.round(Math.min(raw, amount) * 100) / 100;
    return { promo, discount };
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
