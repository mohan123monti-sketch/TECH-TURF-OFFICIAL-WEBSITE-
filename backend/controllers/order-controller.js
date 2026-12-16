import { computePromo } from './promo-controller.js';
import { clean } from '../utils/validate.js';
import { hasPermission } from '../config/roles.js';

const parseJSONSafe = (value, fallback) => {
    if (value == null) return fallback;
    if (typeof value === 'object') return value;
    try {
        return JSON.parse(value);
    } catch {
        return fallback;
    }
};

const normalizeOrder = (order) => {
    const items = parseJSONSafe(order.items, []);
    const shippingAddress = parseJSONSafe(order.shippingAddress, {});
    const normalized = {
        ...order,
        items,
        orderItems: items,
        shippingAddress,
        _id: String(order.id),
        createdAt: order.created_at,
        updatedAt: order.updated_at
    };
    return normalized;
};

export const getAllOrders = async (req, res) => {
    try {
        const orders = await req.db.all(`
            SELECT o.*, u.name as userName, u.email as userEmail 
            FROM orders o 
            LEFT JOIN users u ON o.user_id = u.id 
            ORDER BY o.created_at DESC
        `);
        res.json(orders.map(normalizeOrder));
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

export const getMyOrders = async (req, res) => {
    try {
        const orders = await req.db.all(
            'SELECT * FROM orders WHERE user_id = ? ORDER BY created_at DESC',
            [req.user.id]
        );
        res.json(orders.map(normalizeOrder));
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

export const getOrderById = async (req, res) => {
    try {
        // Accepts the order ID customers see (TT-ORD-0001) or the internal number.
        const key = String(req.params.id || '').trim();
        const order = /^tt-ord-\d+$/i.test(key)
            ? await req.db.get('SELECT * FROM orders WHERE orderCode = ? COLLATE NOCASE', [key])
            : await req.db.get('SELECT * FROM orders WHERE id = ?', [key]);
        if (!order) return res.status(404).json({ message: 'Order not found' });

        if (!hasPermission(req.user?.role, 'products') && String(order.user_id) !== String(req.user?.id)) {
            return res.status(403).json({ message: 'Not authorized to view this order' });
        }

        res.json(normalizeOrder(order));
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

const TAX_RATE = 0.18; // GST shown at checkout
const round2 = (n) => Math.round(n * 100) / 100;

/**
 * Places an order for the signed-in customer.
 *
 * Prices, tax, discount and total are worked out here from the products table and the
 * promo code. Anything the browser sends for them is ignored: it used to be stored as-is,
 * so anyone could place an order at a price they chose, or under another customer's id.
 */
export const createOrder = async (req, res) => {
    const body = req.body || {};
    const user_id = req.user.id;
    const rawItems = body.items || body.orderItems || [];
    const paymentMethod = String(body.paymentMethod || body.payment_method || 'COD').toUpperCase();
    const addr = body.shippingAddress || body.shipping_address || {};
    const deliverySlot = clean(body.deliverySlot ?? body.delivery_slot, 60);
    const orderNotes = clean(body.orderNotes ?? body.order_notes, 1000);
    const giftMessage = clean(body.giftMessage ?? body.gift_message, 300);
    const code = clean(body.promoCode ?? body.promo_code, 40);

    if (!Array.isArray(rawItems) || rawItems.length === 0) {
        return res.status(400).json({ message: 'Order items are required' });
    }
    if (rawItems.length > 50) return res.status(400).json({ message: 'Too many different items in one order.' });
    if (paymentMethod !== 'COD') return res.status(400).json({ message: 'Only cash on delivery is available right now.' });
    if (!addr || typeof addr !== 'object') return res.status(400).json({ message: 'A delivery address is required.' });

    const shippingAddress = {
        address: clean(addr.address, 300),
        city: clean(addr.city, 100),
        state: clean(addr.state, 100),
        postalCode: clean(addr.postalCode ?? addr.zip ?? addr.pincode, 12),
        country: clean(addr.country, 60) || 'India',
        phone: clean(addr.phone, 20),
        company: clean(addr.company, 120),
        gstin: clean(addr.gstin, 20)
    };
    if (!shippingAddress.address || !shippingAddress.city || !shippingAddress.postalCode || !shippingAddress.phone) {
        return res.status(400).json({ message: 'Please fill in your address, city, PIN code and phone number.' });
    }
    if (!/^[0-9+()\-\s]{7,20}$/.test(shippingAddress.phone)) return res.status(400).json({ message: 'Please enter a valid phone number.' });
    if (!/^[A-Za-z0-9\-\s]{3,12}$/.test(shippingAddress.postalCode)) return res.status(400).json({ message: 'Please enter a valid PIN code.' });

    // Same product twice in the cart counts as one line with the quantities added up.
    const wanted = new Map();
    for (const it of rawItems) {
        const id = Number(it?.product ?? it?.productId ?? it?.id ?? it?._id);
        const qty = Number(it?.qty ?? it?.quantity ?? 1);
        if (!Number.isInteger(id) || id <= 0 || !Number.isInteger(qty) || qty < 1 || qty > 99) {
            return res.status(400).json({ message: 'One of the items in your cart is not valid. Please refresh your cart and try again.' });
        }
        wanted.set(id, (wanted.get(id) || 0) + qty);
    }

    try {
        const items = [];
        let subtotal = 0;
        for (const [id, qty] of wanted) {
            const p = await req.db.get('SELECT id, name, price, stock, status, image_url FROM products WHERE id = ?', [id]);
            if (!p || (p.status && p.status !== 'active')) {
                return res.status(400).json({ message: 'A product in your cart is no longer available. Please remove it and try again.' });
            }
            if (p.stock != null && qty > Number(p.stock)) {
                return res.status(400).json({ message: Number(p.stock) > 0 ? `Only ${p.stock} of "${p.name}" left in stock.` : `"${p.name}" is out of stock.` });
            }
            const price = Number(p.price) || 0;
            items.push({ product: String(p.id), name: p.name, qty, price, image: p.image_url || '' });
            subtotal += price * qty;
        }

        const itemsPrice = round2(subtotal);
        let discountAmount = 0;
        let promoCode = '';
        if (code) {
            const promo = await computePromo(req.db, code, itemsPrice);
            if (!promo.promo) return res.status(promo.status).json({ message: promo.message });
            discountAmount = promo.discount;
            promoCode = promo.promo.code;
        }
        const taxPrice = round2(itemsPrice * TAX_RATE);
        const shippingPrice = 0;
        const totalPrice = round2(Math.max(0, itemsPrice + taxPrice + shippingPrice - discountAmount));

        const result = await req.db.run(
            `INSERT INTO orders (
                user_id, items, totalPrice, paymentMethod, shippingAddress,
                itemsPrice, taxPrice, shippingPrice, promoCode, discountAmount,
                deliverySlot, orderNotes, giftMessage
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                user_id,
                JSON.stringify(items),
                totalPrice,
                paymentMethod,
                JSON.stringify(shippingAddress),
                itemsPrice,
                taxPrice,
                shippingPrice,
                promoCode,
                discountAmount,
                deliverySlot,
                orderNotes,
                giftMessage
            ]
        );
        // Next TT-ORD-#### in one statement, so two orders at once can't get the same number.
        await req.db.run(
            `UPDATE orders SET orderCode = 'TT-ORD-' || printf('%04d',
                (SELECT COALESCE(MAX(CAST(substr(orderCode, 8) AS INTEGER)), 0) + 1 FROM orders WHERE orderCode LIKE 'TT-ORD-%'))
             WHERE id = ?`,
            [result.lastID]
        );
        const newOrder = await req.db.get('SELECT * FROM orders WHERE id = ?', [result.lastID]);
        res.status(201).json(normalizeOrder(newOrder));
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

const ORDER_STATUSES = ['Pending', 'Processing', 'Shipped', 'Delivered', 'Cancelled'];

// Tell open pages (admin list, the customer's orders page) that an order changed.
// This reaches every connected browser, so it carries ids and status only, no customer details.
const announceOrder = (req, order) => {
    req.app.get('io')?.emit('order_updated', {
        orderId: String(order.id),
        orderCode: order.orderCode || null,
        userId: order.user_id == null ? null : String(order.user_id),
        status: order.status
    });
};

export const updateOrderStatus = async (req, res) => {
    const { status, isPaid, isDelivered } = req.body;
    if (status !== undefined && !ORDER_STATUSES.includes(status)) {
        return res.status(400).json({ message: `Status must be one of: ${ORDER_STATUSES.join(', ')}` });
    }
    // Cancelling has its own endpoint so the reason and time are recorded.
    if (status === 'Cancelled') return cancelOrder(req, res);
    try {
        const existing = await req.db.get('SELECT * FROM orders WHERE id = ?', [req.params.id]);
        if (!existing) return res.status(404).json({ message: 'Order not found' });
        if (existing.status === 'Cancelled' && status && status !== 'Cancelled') {
            return res.status(400).json({ message: 'This order was cancelled and cannot be moved to another status.' });
        }
        // Only change the flags that were sent; previously a status change reset isPaid/isDelivered to 0.
        const nextStatus = status ?? existing.status;
        const nextPaid = isPaid === undefined ? existing.isPaid : (isPaid ? 1 : 0);
        const nextDelivered = isDelivered === undefined
            ? (nextStatus === 'Delivered' ? 1 : existing.isDelivered)
            : (isDelivered ? 1 : 0);
        await req.db.run(
            'UPDATE orders SET status=?, isPaid=?, isDelivered=?, updated_at=CURRENT_TIMESTAMP WHERE id=?',
            [nextStatus, nextPaid, nextDelivered, req.params.id]
        );
        const updatedOrder = await req.db.get('SELECT * FROM orders WHERE id = ?', [req.params.id]);
        announceOrder(req, updatedOrder);
        res.json(normalizeOrder(updatedOrder));
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// @desc    Cancel an order (admin). Body: { reason?: string }
// @route   POST /api/orders/:id/cancel
export const cancelOrder = async (req, res) => {
    const reason = String(req.body?.reason ?? '').trim().slice(0, 500);
    try {
        const order = await req.db.get('SELECT * FROM orders WHERE id = ?', [req.params.id]);
        if (!order) return res.status(404).json({ message: 'Order not found' });
        if (order.status === 'Cancelled') return res.status(400).json({ message: 'This order is already cancelled.' });
        if (order.status === 'Delivered' || order.isDelivered) {
            return res.status(400).json({ message: 'Delivered orders cannot be cancelled. Use a return or refund instead.' });
        }
        await req.db.run(
            `UPDATE orders SET status='Cancelled', cancelReason=?, cancelledAt=CURRENT_TIMESTAMP, cancelledBy=?,
             updated_at=CURRENT_TIMESTAMP WHERE id=?`,
            [reason || null, req.user?.id ?? null, req.params.id]
        );
        const updatedOrder = await req.db.get(`
            SELECT o.*, u.name as userName, u.email as userEmail
            FROM orders o LEFT JOIN users u ON o.user_id = u.id WHERE o.id = ?`, [req.params.id]);
        announceOrder(req, updatedOrder);
        res.json(normalizeOrder(updatedOrder));
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

export const deleteOrder = async (req, res) => {
    try {
        await req.db.run('DELETE FROM orders WHERE id = ?', [req.params.id]);
        res.json({ message: 'Order deleted' });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};
