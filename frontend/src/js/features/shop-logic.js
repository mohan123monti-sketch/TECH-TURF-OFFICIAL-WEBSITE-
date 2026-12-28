// Shop Logic for Tech Turf

const resolveApiBaseUrl = () => {
    const explicitBase = window.__TECHTURF_API_BASE__ || localStorage.getItem('tt_api_base');
    if (explicitBase) return explicitBase;

    const currentBase = window.API_BASE_URL;
    if (currentBase && !/^\/api\/?$/.test(currentBase)) return currentBase;

    return ((() => { const l = window.location, h = l.hostname; const dev = l.protocol === 'file:' || h === 'localhost' || h === '127.0.0.1' || h.endsWith('.local') || /^(10|192\.168|172\.(1[6-9]|2\d|3[01]))\./.test(h); return !dev || l.port === '5001' ? `${l.origin}/api` : `http://${h || 'localhost'}:5001/api`; })());
};

window.API_BASE_URL = resolveApiBaseUrl();

function normalizeProductImageUrl(url) {
    if (!url) return '';
    const value = String(url).trim().replace(/\\/g, '/');
    if (!value) return '';
    if (/^data:image\//i.test(value) || /^https?:\/\//i.test(value) || value.startsWith('//')) return value;
    const path = value.startsWith('/') ? value : `/${value}`;
    // Only uploaded files are on the backend; the site's own pictures (/assets, /public) stay on this address.
    if (!path.startsWith('/uploads/')) return path;
    const apiOrigin = (window.API_BASE_URL && window.API_BASE_URL.startsWith('http')) ? new URL(window.API_BASE_URL).origin : window.location.origin;
    return `${apiOrigin}${path}`;
}

window.normalizeProductImageUrl = normalizeProductImageUrl;

// --- State Management ---
// Keep cart key aligned with layout.js (tt_cart). Migrate legacy key if needed.
if (!localStorage.getItem('tt_cart') && localStorage.getItem('techTurfCart')) {
    localStorage.setItem('tt_cart', localStorage.getItem('techTurfCart'));
    localStorage.removeItem('techTurfCart');
}

const state = {
    products: []
};

// --- API Interactions ---

async function fetchProducts(search = '', category = 'all') {
    try {
        let url = `${window.API_BASE_URL}/products`;
        const params = new URLSearchParams();
        if (search) params.append('search', search);
        if (category && category !== 'all') params.append('category', category);
        
        const queryString = params.toString();
        if (queryString) url += `?${queryString}`;

        const response = await fetch(url);
        if (!response.ok) throw new Error('Failed to fetch products');
        const products = await response.json();
        const normalizedProducts = Array.isArray(products)
            ? products.map((product) => ({
                ...product,
                imageUrl: normalizeProductImageUrl(product.imageUrl || product.image_url || product.image),
                image_url: normalizeProductImageUrl(product.image_url || product.imageUrl || product.image)
            }))
            : [];
        state.products = normalizedProducts;
        return normalizedProducts;
    } catch (error) {
        console.error('Error fetching products:', error);
        return [];
    }
}

async function createOrder(orderData, token) {
    try {
        const response = await fetch(`${window.API_BASE_URL}/orders`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify(orderData)
        });

        if (!response.ok) {
            const error = await response.json();
            throw new Error(error.message || 'Order failed');
        }

        return await response.json();
    } catch (error) {
        console.error('Order creation error:', error);
        throw error;
    }
}

// --- Cart Operations ---
// The cart itself (getCart, saveCart, addToCart) is in layout.js, which every shop page loads after
// this file. Keep no second copy here: it could send an old cart back to the server.

// A button passes the product id as text, while the API gives it as a number.
function isCartItem(item, productId) {
    return String(item._id || item.id) === String(productId);
}

function removeFromCart(productId) {
    window.saveCart(window.getCart().filter(item => !isCartItem(item, productId)));
}

function updateCartQuantity(productId, quantity) {
    const qty = parseInt(quantity, 10);
    if (qty <= 0) return removeFromCart(productId);

    const cart = window.getCart();
    const item = cart.find(item => isCartItem(item, productId));
    if (!item) return;
    item.quantity = qty;
    delete item.qty; // very old saved carts have both, and addToCart raises only quantity
    window.saveCart(cart);
}

// --- Auth Helpers ---

function isLoggedIn() {
    return !!localStorage.getItem('tt_token');
}

function getAuthToken() {
    return localStorage.getItem('tt_token');
}

// --- UI Helpers ---

function formatPrice(price) {
    return new Intl.NumberFormat('en-IN', {
        style: 'currency',
        currency: 'INR'
    }).format(price);
}

// --- Initialization ---

// Expose functions globally for inline handlers if needed
window.removeFromCart = removeFromCart;
window.updateCartQuantity = updateCartQuantity;
window.fetchProducts = fetchProducts;
window.createOrder = createOrder;
window.formatPrice = formatPrice;
window.isLoggedIn = isLoggedIn;
window.getAuthToken = getAuthToken;

// Initial setup
document.addEventListener('DOMContentLoaded', () => {
    // Polyfill for simple showMessage if not defined
    if (!window.showMessage) {
        window.showMessage = (type, msg) => {
            alert(`${type.toUpperCase()}: ${msg}`);
        };
    }
    if (window.updateCartDisplay) window.updateCartDisplay();
});
