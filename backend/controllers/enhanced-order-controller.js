// Enhanced Order Management Controller
import { ORDER_STATUSES, changeOrder, normalizeOrder, orderAmounts, round2 } from './order-controller.js';
import { promoDiscount } from './promo-controller.js';
import { countPieces, readHeld, returnStock, takeStock } from '../services/stockService.js';
import { clean } from '../utils/validate.js';

const PAYMENT_STATUSES = ['pending', 'paid', 'failed', 'refunded'];
const paymentProblem = (value) => (value && !PAYMENT_STATUSES.includes(value) ? `Payment status must be one of: ${PAYMENT_STATUSES.join(', ')}` : null);

// Enhanced order with additional fields
export const getEnhancedOrders = async (req, res) => {
    try {
        const { status, payment_status, date_from, date_to, search } = req.query;
        let query = `
            SELECT o.*, u.name as userName, u.email as userEmail
            FROM orders o
            LEFT JOIN users u ON o.user_id = u.id
        `;
        const params = [];
        const conditions = [];
        
        if (status) {
            conditions.push('o.status = ?');
            params.push(status);
        }
        
        if (payment_status) {
            conditions.push('o.payment_status = ?');
            params.push(payment_status);
        }
        
        if (date_from) {
            conditions.push('DATE(o.created_at) >= ?');
            params.push(date_from);
        }
        
        if (date_to) {
            conditions.push('DATE(o.created_at) <= ?');
            params.push(date_to);
        }
        
        if (search) {
            conditions.push('(o.id LIKE ? OR u.name LIKE ? OR u.email LIKE ? OR o.tracking_number LIKE ?)');
            params.push(`%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`);
        }
        
        if (conditions.length > 0) {
            query += ' WHERE ' + conditions.join(' AND ');
        }
        
        query += ' ORDER BY o.created_at DESC';
        
        const orders = await req.db.all(query, params);
        
        // Parse items and add calculated fields
        const enhancedOrders = orders.map(({ stockHeld, ...order }) => {
            const items = JSON.parse(order.items || '[]');
            return {
                ...order,
                orderItems: items,
                totalItems: items.reduce((sum, item) => sum + (item.qty || item.quantity || 1), 0),
                isOverdue: order.status !== 'Delivered' && new Date(order.created_at) < new Date(Date.now() - 7 * 24 * 60 * 60 * 1000)
            };
        });
        
        res.json(enhancedOrders);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

export const updateEnhancedOrderStatus = async (req, res) => {
    const { status, payment_status, tracking_number, shipping_method, estimated_delivery, notes } = req.body;
    const orderId = req.params.id;
    const problem = paymentProblem(payment_status);
    if (problem) return res.status(400).json({ message: problem });
    
    try {
        // Get current order for history
        const currentOrder = await req.db.get('SELECT * FROM orders WHERE id = ?', [orderId]);
        if (!currentOrder) {
            return res.status(404).json({ message: 'Order not found' });
        }
        
        if (status && status !== currentOrder.status) {
            const result = await changeOrder(req, currentOrder, { status, reason: notes });
            if (!result.order) return res.status(result.code).json({ message: result.message });
        }
        
        // Update order
        await req.db.run(`
            UPDATE orders SET 
                payment_status=?, tracking_number=?, shipping_method=?, 
                estimated_delivery=?, notes=?, updated_at=CURRENT_TIMESTAMP
            WHERE id=?
        `, [
            payment_status || currentOrder.payment_status,
            tracking_number || currentOrder.tracking_number,
            shipping_method || currentOrder.shipping_method,
            estimated_delivery || currentOrder.estimated_delivery,
            notes || currentOrder.notes,
            orderId
        ]);
        
        // Record order history
        await req.db.run(`
            INSERT INTO order_history (order_id, user_id, action, old_status, new_status, notes)
            VALUES (?, ?, ?, ?, ?, ?)
        `, [
            orderId,
            req.user.id,
            'status_update',
            currentOrder.status,
            status || currentOrder.status,
            notes || `Status updated to ${status || currentOrder.status}`
        ]);
        
        // Set actual delivery date if delivered
        if (status === 'Delivered' && currentOrder.status !== 'Delivered') {
            await req.db.run('UPDATE orders SET actual_delivery = CURRENT_DATE WHERE id = ?', [orderId]);
        }
        
        const updatedOrder = await req.db.get('SELECT * FROM orders WHERE id = ?', [orderId]);
        res.json(normalizeOrder(updatedOrder));
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

/**
 * Checks the new item list of an order. Staff may set a price of their own (a price agreed with the
 * customer); without one, the product's current price is used. Returns { items } or { message }.
 */
async function readItems(db, list) {
    if (!Array.isArray(list) || !list.length) return { message: 'Send the items of the order as a list.' };
    if (list.length > 50) return { message: 'Too many different items in one order.' };
    const items = [];
    for (const raw of list) {
        const qty = Number(raw?.qty ?? raw?.quantity ?? 1);
        if (!Number.isInteger(qty) || qty < 1 || qty > 999) return { message: 'Each quantity must be a whole number, 1 or more.' };
        const id = raw?.product ?? raw?.productId;
        const product = id == null || id === '' ? null : await db.get('SELECT id, name, price, image_url FROM products WHERE id = ?', [Number(id)]);
        if (id != null && id !== '' && !product) return { message: `Product ${clean(id, 20)} does not exist.` };
        const price = raw.price == null || raw.price === '' ? (product ? Number(product.price) : NaN) : Number(raw.price);
        if (!Number.isFinite(price) || price < 0) return { message: 'Each price must be a number, 0 or more.' };
        const name = clean(raw.name, 200) || product?.name;
        if (!name) return { message: 'Each item needs a product or a name.' };
        items.push({ product: product ? String(product.id) : '', name, qty, price: round2(price), image: clean(raw.image, 500) || product?.image_url || '' });
    }
    return { items };
}

export const modifyOrderItems = async (req, res) => {
    const { reason } = req.body;
    const orderId = req.params.id;
    const db = req.db;
    
    try {
        const currentOrder = await db.get('SELECT * FROM orders WHERE id = ?', [orderId]);
        if (!currentOrder) {
            return res.status(404).json({ message: 'Order not found' });
        }
        if (['Cancelled', 'Delivered'].includes(currentOrder.status)) {
            return res.status(400).json({ message: `The items of a ${currentOrder.status.toLowerCase()} order cannot be changed.` });
        }
        const { items, message } = await readItems(db, req.body.items);
        if (!items) return res.status(400).json({ message });
        
        // The promo code the customer used still applies to the new items, even if it has ended since.
        const subtotal = round2(items.reduce((sum, item) => sum + item.price * item.qty, 0));
        const promo = currentOrder.promoCode && await db.get('SELECT * FROM promos WHERE upper(code) = upper(?)', [currentOrder.promoCode]);
        const discount = promo ? promoDiscount(promo, subtotal) : Number(currentOrder.discountAmount) || 0;
        const amounts = orderAmounts(subtotal, discount, Number(currentOrder.shippingPrice) || 0);
        
        // Take the extra pieces first; give back the ones no longer needed once the order is saved.
        const before = readHeld(currentOrder), wanted = countPieces(items);
        const extra = {}, spare = {}, kept = {};
        for (const id of new Set([...Object.keys(before), ...Object.keys(wanted)])) {
            const had = before[id] || 0, needs = wanted[id] || 0;
            if (needs > had) extra[id] = needs - had;
            if (had > needs) spare[id] = had - needs;
            if (Math.min(had, needs)) kept[id] = Math.min(had, needs);
        }
        const stock = await takeStock(db, extra);
        if (!stock.held) return res.status(400).json({ message: stock.message });
        for (const [id, qty] of Object.entries(stock.held)) kept[id] = (kept[id] || 0) + qty;
        
        let saved;
        try {
            saved = await db.run(`
                UPDATE orders SET items=?, itemsPrice=?, taxPrice=?, discountAmount=?, totalPrice=?, stockHeld=?, updated_at=CURRENT_TIMESTAMP
                WHERE id=? AND status IS ? AND stockHeld IS ?
            `, [JSON.stringify(items), amounts.itemsPrice, amounts.taxPrice, amounts.discountAmount, amounts.totalPrice, JSON.stringify(kept),
                orderId, currentOrder.status, currentOrder.stockHeld]);
        } finally {
            await returnStock(db, saved?.changes ? spare : stock.held);
        }
        if (!saved.changes) return res.status(409).json({ message: 'This order was just changed by someone else. Please refresh and try again.' });
        
        // Record history
        await db.run(`
            INSERT INTO order_history (order_id, user_id, action, notes)
            VALUES (?, ?, ?, ?)
        `, [orderId, req.user.id, 'items_modified', reason || 'Order items modified']);
        
        const updatedOrder = await db.get('SELECT * FROM orders WHERE id = ?', [orderId]);
        res.json(normalizeOrder(updatedOrder));
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

export const getOrderHistory = async (req, res) => {
    try {
        const history = await req.db.all(`
            SELECT oh.*, u.name as user_name
            FROM order_history oh
            LEFT JOIN users u ON oh.user_id = u.id
            WHERE oh.order_id = ?
            ORDER BY oh.created_at DESC
        `, [req.params.id]);
        
        res.json(history);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// Bulk operations
export const bulkUpdateOrderStatus = async (req, res) => {
    const { orderIds, status, payment_status, notes } = req.body;
    if (!Array.isArray(orderIds) || !orderIds.length || orderIds.length > 500) return res.status(400).json({ message: 'Send the orders to change as a list of ids (500 at most).' });
    if (!status && !payment_status) return res.status(400).json({ message: 'Choose a status or a payment status.' });
    if (status && !ORDER_STATUSES.includes(status)) return res.status(400).json({ message: `Status must be one of: ${ORDER_STATUSES.join(', ')}` });
    const problem = paymentProblem(payment_status);
    if (problem) return res.status(400).json({ message: problem });
    
    try {
        const results = [];
        
        for (const orderId of orderIds) {
            const currentOrder = await req.db.get('SELECT * FROM orders WHERE id = ?', [orderId]);
            if (!currentOrder) {
                results.push({ orderId, success: false, error: 'Order not found' });
                continue;
            }
            
            if (status && status !== currentOrder.status) {
                const result = await changeOrder(req, currentOrder, { status, reason: notes });
                if (!result.order) { results.push({ orderId, success: false, error: result.message }); continue; }
                if (status === 'Delivered') await req.db.run('UPDATE orders SET actual_delivery = CURRENT_DATE WHERE id = ?', [orderId]);
            }
            if (payment_status) await req.db.run('UPDATE orders SET payment_status=?, updated_at=CURRENT_TIMESTAMP WHERE id=?', [payment_status, orderId]);
            
            // Record history
            await req.db.run(`
                INSERT INTO order_history (order_id, user_id, action, old_status, new_status, notes)
                VALUES (?, ?, ?, ?, ?, ?)
            `, [
                orderId, req.user.id, 'bulk_status_update',
                currentOrder.status, status || currentOrder.status,
                notes || `Bulk status update to ${status || currentOrder.status}`
            ]);
            
            results.push({ orderId, success: true });
        }
        
        res.json({ message: `${results.filter((r) => r.success).length} of ${results.length} orders updated`, results });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

export const exportOrders = async (req, res) => {
    try {
        const { format, status, date_from, date_to } = req.query;
        
        let query = `
            SELECT o.id, o.created_at, o.status, o.payment_status, o.totalPrice,
                   u.name as customer_name, u.email as customer_email,
                   o.tracking_number, o.shipping_method, o.notes
            FROM orders o
            LEFT JOIN users u ON o.user_id = u.id
        `;
        const params = [];
        const conditions = [];
        
        if (status) {
            conditions.push('o.status = ?');
            params.push(status);
        }
        
        if (date_from) {
            conditions.push('DATE(o.created_at) >= ?');
            params.push(date_from);
        }
        
        if (date_to) {
            conditions.push('DATE(o.created_at) <= ?');
            params.push(date_to);
        }
        
        if (conditions.length > 0) {
            query += ' WHERE ' + conditions.join(' AND ');
        }
        
        query += ' ORDER BY o.created_at DESC';
        
        const orders = await req.db.all(query, params);
        
        if (format === 'csv') {
            const csv = [
                'Order ID,Date,Status,Payment Status,Total,Customer Name,Customer Email,Tracking Number,Shipping Method,Notes',
                ...orders.map(order => [
                    order.id,
                    new Date(order.created_at).toISOString(),
                    order.status,
                    order.payment_status,
                    order.totalPrice,
                    `"${order.customer_name || ''}"`,
                    `"${order.customer_email || ''}"`,
                    order.tracking_number || '',
                    order.shipping_method || '',
                    `"${order.notes || ''}"`
                ].join(','))
            ].join('\n');
            
            res.setHeader('Content-Type', 'text/csv');
            res.setHeader('Content-Disposition', `attachment; filename="orders-${new Date().toISOString().split('T')[0]}.csv"`);
            res.send(csv);
        } else {
            res.json(orders);
        }
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// Order analytics
export const getOrderAnalytics = async (req, res) => {
    try {
        const { period = '30d' } = req.query;
        let dateCondition = 'created_at >= date("now", "-30 days")';
        
        if (period === '7d') dateCondition = 'created_at >= date("now", "-7 days")';
        if (period === '90d') dateCondition = 'created_at >= date("now", "-90 days")';
        if (period === '1y') dateCondition = 'created_at >= date("now", "-1 year")';
        
        const analytics = await req.db.all(`
            SELECT 
                COUNT(*) as total_orders,
                COUNT(CASE WHEN status = 'Delivered' THEN 1 END) as delivered_orders,
                COUNT(CASE WHEN status = 'Pending' THEN 1 END) as pending_orders,
                COUNT(CASE WHEN status = 'Processing' THEN 1 END) as processing_orders,
                COUNT(CASE WHEN payment_status = 'paid' THEN 1 END) as paid_orders,
                COUNT(CASE WHEN payment_status = 'pending' THEN 1 END) as unpaid_orders,
                SUM(totalPrice) as total_revenue,
                AVG(totalPrice) as avg_order_value
            FROM orders
            WHERE ${dateCondition}
        `);
        
        const statusBreakdown = await req.db.all(`
            SELECT status, COUNT(*) as count, SUM(totalPrice) as revenue
            FROM orders
            WHERE ${dateCondition}
            GROUP BY status
            ORDER BY count DESC
        `);
        
        const dailyRevenue = await req.db.all(`
            SELECT DATE(created_at) as date, COUNT(*) as orders, SUM(totalPrice) as revenue
            FROM orders
            WHERE ${dateCondition}
            GROUP BY DATE(created_at)
            ORDER BY date DESC
            LIMIT 30
        `);
        
        res.json({
            summary: analytics[0],
            statusBreakdown,
            dailyRevenue
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};
