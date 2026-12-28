/**
 * Stock of the shop's products.
 *
 * Placing an order takes the pieces off products.stock; cancelling it puts them back.
 * orders.stockHeld remembers what an order took, as {"<product id>": pieces}, so the same pieces
 * are never returned twice, and orders from before this existed return nothing.
 * A product whose stock is empty (NULL) has no limit and is never counted.
 */

/** { "12": 3 } from a list of order items. */
export function countPieces(items) {
    const pieces = {};
    for (const item of items || []) {
        const id = Number(item?.product);
        if (Number.isInteger(id) && id > 0) pieces[id] = (pieces[id] || 0) + Number(item.qty || 0);
    }
    return pieces;
}

export const readHeld = (order) => {
    try { return JSON.parse(order?.stockHeld || '{}') || {}; } catch { return {}; }
};

export async function returnStock(db, pieces) {
    for (const [id, qty] of Object.entries(pieces || {})) {
        if (qty > 0) await db.run('UPDATE products SET stock = stock + ? WHERE id = ? AND stock IS NOT NULL', [qty, id]);
    }
}

/**
 * Takes `pieces` off the stock. Each product is checked and lowered in one statement, so two customers
 * can never both get the last one. Returns { held } or, when something is short, { message } with nothing taken.
 */
export async function takeStock(db, pieces) {
    const held = {};
    try {
        for (const [id, qty] of Object.entries(pieces)) {
            if (!(qty > 0)) continue;
            const result = await db.run('UPDATE products SET stock = stock - ? WHERE id = ? AND stock >= ?', [qty, id, qty]);
            if (result.changes) { held[id] = qty; continue; }
            const product = await db.get('SELECT name, stock FROM products WHERE id = ?', [id]);
            if (product && product.stock == null) continue; // no limit
            await returnStock(db, held);
            if (!product) return { message: 'A product in this order is no longer available. Please remove it and try again.' };
            return { message: Number(product.stock) > 0 ? `Only ${product.stock} of "${product.name}" left in stock.` : `"${product.name}" is out of stock.` };
        }
    } catch (error) {
        await returnStock(db, held);
        throw error;
    }
    return { held };
}

/** Puts back what an order took. Safe to call twice: only the first call finds something to return. */
export async function releaseOrderStock(db, orderId) {
    const order = await db.get('SELECT stockHeld FROM orders WHERE id = ?', [orderId]);
    if (!order?.stockHeld) return;
    const result = await db.run('UPDATE orders SET stockHeld = NULL WHERE id = ? AND stockHeld = ?', [orderId, order.stockHeld]);
    if (result.changes) await returnStock(db, readHeld(order));
}
