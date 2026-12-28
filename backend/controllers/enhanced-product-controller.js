// Enhanced Product Management Controller
import { checkProductField, readProduct } from '../utils/product-rules.js';
import { toCsv } from '../utils/csv.js';

const FIELDS = ['name', 'description', 'price', 'stock', 'category', 'sku', 'weight', 'dimensions',
    'tags', 'meta_title', 'meta_description', 'meta_keywords', 'low_stock_threshold', 'status'];
const SKU_TAKEN = 'Another product already uses this SKU.';
const skuTaken = async (db, sku, ownId = 0) => !!sku && !!(await db.get('SELECT id FROM products WHERE sku = ? AND id != ?', [sku, ownId]));

/** The page's filters as SQL, for the list and for the export. */
const productFilter = ({ branch, status, category, search }) => {
    const params = [];
    const conditions = [];
    
    if (branch) {
        conditions.push('EXISTS (SELECT 1 FROM product_branch_inventory WHERE product_id = p.id AND branch_id = ?)');
        params.push(branch);
    }
    
    if (status) {
        conditions.push('p.status = ?');
        params.push(status);
    }
    
    if (category) {
        conditions.push('p.category = ?');
        params.push(category);
    }
    
    if (search) {
        conditions.push('(p.name LIKE ? OR p.description LIKE ? OR p.sku LIKE ?)');
        params.push(`%${search}%`, `%${search}%`, `%${search}%`);
    }
    
    return { where: conditions.length ? ` WHERE ${conditions.join(' AND ')}` : '', params };
};

// Enhanced product with additional fields
export const getEnhancedProducts = async (req, res) => {
    try {
        const { page = 1, limit = 50 } = req.query;
        const offset = (page - 1) * limit;
        
        let query = `
            SELECT p.*, 
                   GROUP_CONCAT(DISTINCT b.name) as branches,
                   COALESCE(SUM(pbi.stock), 0) as total_stock
            FROM products p
            LEFT JOIN product_branch_inventory pbi ON p.id = pbi.product_id
            LEFT JOIN branches b ON pbi.branch_id = b.id
        `;
        let countQuery = `
            SELECT COUNT(DISTINCT p.id) as total
            FROM products p
            LEFT JOIN product_branch_inventory pbi ON p.id = pbi.product_id
            LEFT JOIN branches b ON pbi.branch_id = b.id
        `;
        
        const { where, params } = productFilter(req.query);
        query += where;
        countQuery += where;
        
        query += ' GROUP BY p.id ORDER BY p.name LIMIT ? OFFSET ?';
        params.push(parseInt(limit), offset);
        
        const [products, countResult] = await Promise.all([
            req.db.all(query, params),
            req.db.get(countQuery, params.slice(0, -2)) // Remove limit and offset for count
        ]);
        
        // Parse branches and add branch-specific inventory
        const enhancedProducts = products.map(product => ({
            ...product,
            branches: product.branches ? product.branches.split(',') : [],
            low_stock: product.total_stock <= (product.low_stock_threshold || 5)
        }));
        
        res.json({
            products: enhancedProducts,
            pagination: {
                page: parseInt(page),
                limit: parseInt(limit),
                total: countResult.total,
                pages: Math.ceil(countResult.total / limit)
            }
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// All products that match the page's filters, as a CSV file for Excel
export const exportProducts = async (req, res) => {
    try {
        const { where, params } = productFilter(req.query);
        const products = await req.db.all(`
            SELECT p.*, (
                SELECT GROUP_CONCAT(b.name, ', ') FROM product_branch_inventory pbi
                JOIN branches b ON pbi.branch_id = b.id WHERE pbi.product_id = p.id
            ) as branches
            FROM products p${where} ORDER BY p.name
        `, params);
        
        const csv = toCsv([
            ['ID', 'Name', 'SKU', 'Category', 'Sub-Brand', 'Price (INR)', 'Stock', 'Low-Stock Level', 'Branches', 'Status', 'Tags', 'Description', 'Image'],
            ...products.map((p) => [p.id, p.name, p.sku, p.category, p.branch, p.price, p.stock, p.low_stock_threshold, p.branches, p.status || 'active', p.tags, p.description, p.image_url])
        ]);
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="products-export-${new Date().toISOString().split('T')[0]}.csv"`);
        res.send(csv);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

export const createEnhancedProduct = async (req, res) => {
    const { image_url, imageUrl, branch_id } = req.body;
    const { values, error: problem } = readProduct(req.body, FIELDS);
    if (problem) return res.status(400).json({ message: problem });
    
    try {
        if (await skuTaken(req.db, values.sku)) return res.status(409).json({ message: SKU_TAKEN });
        if (branch_id && !(await req.db.get('SELECT id FROM branches WHERE id = ?', [branch_id]))) {
            return res.status(400).json({ message: 'This branch does not exist.' });
        }
        const result = await req.db.run(
            `INSERT INTO products (${FIELDS.join(', ')}, image_url) VALUES (${FIELDS.map(() => '?').join(', ')}, ?)`,
            [...FIELDS.map((f) => values[f]), image_url || imageUrl || null]
        );
        
        const productId = result.lastID;
        
        // Create branch inventory if specified
        if (branch_id && values.stock > 0) {
            await req.db.run(`
                INSERT INTO product_branch_inventory (product_id, branch_id, stock, low_stock_threshold)
                VALUES (?, ?, ?, ?)
            `, [productId, branch_id, values.stock, values.low_stock_threshold]);
        }
        
        const newProduct = await req.db.get('SELECT * FROM products WHERE id = ?', [productId]);
        res.status(201).json(newProduct);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

export const updateEnhancedProduct = async (req, res) => {
    const { image_url, imageUrl } = req.body;
    
    try {
        const existing = await req.db.get('SELECT * FROM products WHERE id = ?', [req.params.id]);
        if (!existing) return res.status(404).json({ message: 'Product not found' });
        const { values, error: problem } = readProduct(req.body, FIELDS, existing);
        if (problem) return res.status(400).json({ message: problem });
        if (await skuTaken(req.db, values.sku, existing.id)) return res.status(409).json({ message: SKU_TAKEN });
        const picture = image_url === undefined && imageUrl === undefined ? existing.image_url : (image_url || imageUrl || null);
        
        await req.db.run(
            `UPDATE products SET ${FIELDS.map((f) => `${f}=?`).join(', ')}, image_url=?, updated_at=CURRENT_TIMESTAMP WHERE id=?`,
            [...FIELDS.map((f) => values[f]), picture, existing.id]
        );
        
        const updatedProduct = await req.db.get('SELECT * FROM products WHERE id = ?', [existing.id]);
        res.json(updatedProduct);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// Bulk operations
export const bulkUpdateProducts = async (req, res) => {
    const { updates } = req.body; // updates: array of {id, field, value}
    if (!Array.isArray(updates) || !updates.length) return res.status(400).json({ message: 'Send the changes as a list.' });
    
    try {
        const results = [];
        
        for (const update of updates) {
            const { id, field, value } = update || {};
            
            // Validate field
            const allowedFields = ['status', 'category', 'price', 'stock', 'low_stock_threshold'];
            if (!allowedFields.includes(field)) {
                results.push({ id, success: false, error: 'Invalid field' });
                continue;
            }
            const checked = checkProductField(field, value);
            if (checked.error) { results.push({ id, success: false, error: checked.error }); continue; }
            
            const saved = await req.db.run(`UPDATE products SET ${field}=?, updated_at=CURRENT_TIMESTAMP WHERE id=?`, [checked.value, id]);
            results.push(saved.changes ? { id, success: true } : { id, success: false, error: 'Product not found' });
        }
        
        res.json({ message: `${results.filter((r) => r.success).length} of ${results.length} changes saved`, results });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

export const bulkDeleteProducts = async (req, res) => {
    const { productIds } = req.body;
    if (!Array.isArray(productIds) || !productIds.length || productIds.length > 500) {
        return res.status(400).json({ message: 'Send the products to delete as a list of ids (500 at most).' });
    }
    
    try {
        const placeholders = productIds.map(() => '?').join(',');
        const result = await req.db.run(`DELETE FROM products WHERE id IN (${placeholders})`, productIds);
        res.json({ message: `Deleted ${result.changes} products` });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// Product analytics
export const getProductAnalytics = async (req, res) => {
    try {
        const analytics = await req.db.all(`
            SELECT 
                COUNT(*) as total_products,
                COUNT(CASE WHEN status = 'active' THEN 1 END) as active_products,
                COUNT(CASE WHEN status = 'inactive' THEN 1 END) as inactive_products,
                COUNT(CASE WHEN stock <= low_stock_threshold THEN 1 END) as low_stock_products,
                COUNT(CASE WHEN stock = 0 THEN 1 END) as out_of_stock_products,
                AVG(price) as avg_price,
                SUM(stock) as total_stock,
                COUNT(DISTINCT category) as total_categories
            FROM products
        `);
        
        const categoryBreakdown = await req.db.all(`
            SELECT category, COUNT(*) as count, AVG(price) as avg_price, SUM(stock) as total_stock
            FROM products
            GROUP BY category
            ORDER BY count DESC
        `);
        
        const stockAlerts = await req.db.all(`
            SELECT p.*, (p.stock - p.low_stock_threshold) as stock_difference
            FROM products p
            WHERE p.stock <= p.low_stock_threshold
            ORDER BY p.stock ASC
            LIMIT 10
        `);
        
        res.json({
            summary: analytics[0],
            categoryBreakdown,
            stockAlerts
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};
