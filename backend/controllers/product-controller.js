
import fs from 'fs';
import { uploadFilePath } from '../config/uploads.js';
import { hasPermission } from '../config/roles.js';
import { readProduct, PUBLIC_PRODUCT } from '../utils/product-rules.js';

const normalizeImageUrl = (value) => {
    if (!value) return '';
    return String(value).trim().replace(/\\/g, '/');
};

const isLocalUploadUrl = (value) => {
    const normalized = normalizeImageUrl(value);
    return normalized.startsWith('/uploads/') || normalized.startsWith('uploads/');
};

const serializeProduct = (product) => ({
    ...product,
    image_url: normalizeImageUrl(product.image_url),
    imageUrl: normalizeImageUrl(product.imageUrl || product.image_url)
});

// Visitors get only what the shop sells. Staff who manage products, and the Workspace, get the hidden ones too.
const seesHidden = (req) => hasPermission(req.user?.role, 'products');

export const getAllProducts = async (req, res) => {
    try {
        const products = await req.db.all(`SELECT * FROM products ${seesHidden(req) ? '' : `WHERE ${PUBLIC_PRODUCT}`} ORDER BY created_at DESC`);
        res.json(products.map(serializeProduct));
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

export const getProductById = async (req, res) => {
    try {
        const product = await req.db.get(`SELECT * FROM products WHERE id = ? ${seesHidden(req) ? '' : `AND ${PUBLIC_PRODUCT}`}`, [req.params.id]);
        if (!product) return res.status(404).json({ message: 'Product not found' });
        res.json(serializeProduct(product));
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

const FIELDS = ['name', 'description', 'price', 'stock', 'category', 'branch', 'status'];

export const createProduct = async (req, res) => {
    const { values: p, error: problem } = readProduct(req.body, FIELDS);
    if (problem) return res.status(400).json({ message: problem });
    const normalizedImageUrl = normalizeImageUrl(req.body.image_url || req.body.imageUrl);
    try {
        const result = await req.db.run(
            'INSERT INTO products (name, description, price, stock, category, branch, status, image_url) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
            [p.name, p.description, p.price, p.stock, p.category, p.branch, p.status, normalizedImageUrl]
        );
        const newProduct = await req.db.get('SELECT * FROM products WHERE id = ?', [result.lastID]);
        res.status(201).json(serializeProduct(newProduct));
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

export const updateProduct = async (req, res) => {
    const { image_url, imageUrl } = req.body;
    try {
        const existing = await req.db.get('SELECT * FROM products WHERE id = ?', [req.params.id]);
        if (!existing) return res.status(404).json({ message: 'Product not found' });
        // A form that does not send a status (admin/products.html) must not clear it: an inactive product would show again.
        const body = { ...req.body, status: req.body.status || existing.status || 'active' };
        const { values: p, error: problem } = readProduct(body, FIELDS, existing);
        if (problem) return res.status(400).json({ message: problem });
        const picture = image_url === undefined && imageUrl === undefined ? existing.image_url : normalizeImageUrl(image_url || imageUrl);
        await req.db.run(
            'UPDATE products SET name=?, description=?, price=?, stock=?, category=?, branch=?, image_url=?, status=?, updated_at=CURRENT_TIMESTAMP WHERE id=?',
            [p.name, p.description, p.price, p.stock, p.category, p.branch, picture, p.status, existing.id]
        );
        const updatedProduct = await req.db.get('SELECT * FROM products WHERE id = ?', [existing.id]);
        res.json(serializeProduct(updatedProduct));
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

export const deleteProduct = async (req, res) => {
    try {
        const product = await req.db.get('SELECT * FROM products WHERE id = ?', [req.params.id]);
        if (!product) {
            return res.status(404).json({ message: 'Product not found' });
        }

        const imageUrl = normalizeImageUrl(product.image_url);
        if (isLocalUploadUrl(imageUrl)) {
            const filePath = uploadFilePath(imageUrl);
            if (filePath && fs.existsSync(filePath)) {
                fs.unlinkSync(filePath);
            }

            await req.db.run(
                `DELETE FROM media
                 WHERE REPLACE(filepath, '\\', '/') = ?
                    OR REPLACE(filepath, '\\', '/') = ?
                    OR REPLACE(filepath, '\\', '/') = ?`,
                [
                    imageUrl.replace(/^\//, ''),
                    imageUrl,
                    filePath.replace(/\\/g, '/')
                ]
            );
        }

        await req.db.run('DELETE FROM products WHERE id = ?', [req.params.id]);
        res.json({ message: 'Product deleted' });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};
