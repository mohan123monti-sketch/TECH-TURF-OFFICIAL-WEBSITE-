import { clean } from './validate.js';

/** Checks for the values staff type in for products. Every product endpoint uses these. */

const MAX_PRICE = 100000000;
const MAX_STOCK = 10000000;
export const PRODUCT_STATUSES = ['active', 'inactive'];
/** The group's brands a product can belong to: "Branch (Sub-Brand)" on admin/products.html. No brand counts as the first one. */
export const PRODUCT_BRANDS = ['Tech Turf', 'Quinta', 'Trend Hive'];

const isBlank = (v) => v === undefined || v === null || v === '';
// Forms may send numbers as text ("499"). Lists, objects, true/false and blank text are not numbers.
const toNumber = (v) => (typeof v === 'number' || (typeof v === 'string' && v.trim() !== '') ? Number(v) : NaN);

const RULES = {
    price(v) {
        const n = toNumber(v);
        if (!Number.isFinite(n) || n < 0 || n > MAX_PRICE) return { error: 'The price must be a number, 0 or more.' };
        return { value: Math.round(n * 100) / 100 };
    },
    stock(v) {
        if (isBlank(v)) return { value: null }; // no limit
        const n = toNumber(v);
        if (!Number.isInteger(n) || n < 0 || n > MAX_STOCK) return { error: 'The stock must be a whole number, 0 or more.' };
        return { value: n };
    },
    low_stock_threshold(v) {
        if (isBlank(v)) return { value: 5 };
        const n = toNumber(v);
        if (!Number.isInteger(n) || n < 0 || n > MAX_STOCK) return { error: 'The low-stock level must be a whole number, 0 or more.' };
        return { value: n };
    },
    status(v) {
        if (isBlank(v)) return { value: 'active' };
        if (!PRODUCT_STATUSES.includes(v)) return { error: `The status must be one of: ${PRODUCT_STATUSES.join(', ')}.` };
        return { value: v };
    },
    name(v) {
        const value = clean(v, 200);
        return value ? { value } : { error: 'The product needs a name.' };
    },
    branch(v) {
        if (isBlank(v)) return { value: null };
        if (!PRODUCT_BRANDS.includes(v)) return { error: `The branch must be one of: ${PRODUCT_BRANDS.join(', ')}.` };
        return { value: v };
    },
    category: (v) => ({ value: clean(v, 100) || null }),
    sku: (v) => ({ value: clean(v, 100) || null }) // blank is stored as "none": two blanks would count as duplicates
};

/** { value } or { error } for one field. Fields without a rule are returned as they are. */
export const checkProductField = (field, value) => (RULES[field] ? RULES[field](value) : { value: value ?? null });

/**
 * Checks the `fields` of a product. Returns { values } or { error }.
 * With `existing` (an update), a field that was not sent keeps its saved value.
 */
export function readProduct(body, fields, existing = null) {
    const values = {};
    for (const field of fields) {
        if (existing && body[field] === undefined) { values[field] = existing[field]; continue; }
        const { value, error } = checkProductField(field, body[field]);
        if (error) return { error };
        values[field] = value;
    }
    return { values };
}

/** SQL for the products visitors may see and buy. */
export const PUBLIC_PRODUCT = "COALESCE(status, '') IN ('', 'active')";
