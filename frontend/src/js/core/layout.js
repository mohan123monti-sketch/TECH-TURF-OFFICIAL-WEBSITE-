/* ========================================================================
   Tech Turf Layout Logic
   Phase 7: Final Integration (Firebase + Dynamic UI + Cursor)
   - Procedural 3D Scrollytelling
   - Magnetic UI
   - Global Toasts & Cart
   - Dynamic Auth State Updating
   - Custom Cursor Logic
   ======================================================================== */

const apiOverride = localStorage.getItem('tt_api_base');
const defaultApiBase = ((() => { const l = window.location, h = l.hostname; const dev = l.protocol === 'file:' || h === 'localhost' || h === '127.0.0.1' || h.endsWith('.local') || /^(10|192\.168|172\.(1[6-9]|2\d|3[01]))\./.test(h); return !dev || l.port === '5001' ? `${l.origin}/api` : `http://${h || 'localhost'}:5001/api`; })());

window.API_BASE_URL = (window.API_BASE_URL && !/^\/api\/?$/.test(window.API_BASE_URL))
    ? window.API_BASE_URL
    : apiOverride || window.__TECHTURF_API_BASE__ || defaultApiBase;

// Files uploaded in the admin panel are saved as "/uploads/..." and served by the backend.
// When the backend is on another address (site on :3601, API on :5001, or a phone on Wi-Fi),
// point every <img>/<video>/<a>/background that uses such a path at the backend, including
// ones that scripts add to the page later. Same code lives in admin/admin-layout.js.
(function fixUploadUrls() {
    let origin;
    try { origin = new URL(window.API_BASE_URL, location.href).origin; } catch { return; }
    if (!origin || origin === 'null' || origin === location.origin) return;
    const fixPath = (v) => v.startsWith('/uploads/') ? origin + v : v.startsWith('uploads/') ? `${origin}/${v}` : v;
    const fixEl = (el) => {
        for (const a of ['src', 'poster', 'href']) {
            const v = el.getAttribute(a);
            if (v && /^\/?uploads\//.test(v)) el.setAttribute(a, fixPath(v));
        }
        const st = el.getAttribute('style');
        if (st && /url\((['"]?)\/?uploads\//.test(st)) el.setAttribute('style', st.replace(/url\((['"]?)\/?uploads\//g, `url($1${origin}/uploads/`));
    };
    const SEL = '[src^="/uploads/"],[src^="uploads/"],[poster^="/uploads/"],[href^="/uploads/"],[href^="uploads/"],[style*="uploads/"]';
    const scan = (node) => {
        if (node.nodeType !== 1) return;
        fixEl(node);
        node.querySelectorAll(SEL).forEach(fixEl);
    };
    scan(document.documentElement);
    new MutationObserver((list) => {
        for (const m of list) {
            if (m.type === 'attributes') fixEl(m.target);
            else m.addedNodes.forEach(scan);
        }
    }).observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['src', 'poster', 'href', 'style'] });
})();

// --- Real-time Order Updates (Socket.io) ---
function initOrderSocket() {
    if (!window.io) return;

    const socketBaseUrl = window.API_BASE_URL.replace(/\/api$/, '');
    const socket = window.io(socketBaseUrl, {
        transports: ['websocket', 'polling']
    });

    socket.on('order_updated', (payload) => {
        window.dispatchEvent(new CustomEvent('orderUpdated', { detail: payload }));
    });
}

function ensureSocketIo() {
    if (window.io) {
        initOrderSocket();
        return;
    }

    const script = document.createElement('script');
    script.src = 'https://cdn.socket.io/4.7.5/socket.io.min.js';
    script.onload = initOrderSocket;
    document.head.appendChild(script);
}

// Live order updates are only shown on the account, dashboard and orders pages, and only to
// signed-in users, so the socket library is not downloaded anywhere else.
if (/\/(account|dashboard|orders)\.html$/.test(location.pathname) && localStorage.getItem('tt_token')) {
    ensureSocketIo();
}

// --- 1. Global Message Handler (Toast) ---
function showMessage(type, message) {
    let container = document.getElementById('message-container');
    if (!container) {
        container = document.createElement('div');
        container.id = 'message-container';
        container.className = 'fixed top-4 right-4 z-[9999] space-y-3 pointer-events-none w-full max-w-sm';
        document.body.appendChild(container);
    }

    const id = 'msg-' + Date.now();
    let icon = '';
    let color = '';

    switch (type) {
        case 'success':
            icon = 'check-circle';
            color = 'bg-green-600';
            break;
        case 'error':
            icon = 'x-octagon';
            color = 'bg-red-600';
            break;
        case 'info':
            icon = 'info';
            color = 'bg-blue-600';
            break;
        default:
            icon = 'message-square';
            color = 'bg-gray-600';
    }

    const msgHTML = `
           <div id="${id}" class="flex items-center p-4 rounded-xl shadow-lg ${color} text-white transition-all duration-300 transform translate-x-full opacity-0 pointer-events-auto">
               <i data-lucide="${icon}" class="w-5 h-5 mr-3 flex-shrink-0"></i>
               <span></span>
               <button onclick="document.getElementById('${id}').remove()" class="ml-auto text-white/70 hover:text-white">
                    <i data-lucide="x" class="w-4 h-4"></i>
               </button>
           </div>
       `;

    container.insertAdjacentHTML('beforeend', msgHTML);
    const msgElement = document.getElementById(id);
    msgElement.querySelector('span').textContent = message; // plain text: it can hold what a visitor typed

    if (window.lucide) lucide.createIcons();

    setTimeout(() => {
        msgElement.classList.remove('translate-x-full', 'opacity-0');
        msgElement.classList.add('translate-x-0', 'opacity-100');
    }, 50);

    setTimeout(() => {
        if (msgElement) {
            msgElement.classList.add('translate-x-full', 'opacity-0');
            msgElement.classList.remove('translate-x-0', 'opacity-100');
            setTimeout(() => msgElement.remove(), 300);
        }
    }, 5000);
}
window.showMessage = showMessage;

// --- 2. Cart Logic (Shopping) ---
function readStoredCart() {
    try {
        const cartJson = localStorage.getItem('tt_cart');
        return cartJson ? JSON.parse(cartJson) : [];
    } catch (error) {
        console.error('Error reading cart:', error);
        return [];
    }
}

function persistCart(cart) {
    localStorage.setItem('tt_cart', JSON.stringify(cart));
}

let cartState = readStoredCart();

function getCart() {
    return Array.isArray(cartState) ? cartState : [];
}
window.getCart = getCart;

function saveCart(cart) {
    cartState = Array.isArray(cart) ? cart : [];
    persistCart(cartState);
    window.updateCartDisplay();
    window.dispatchEvent(new Event('cartUpdated'));
    if (isLoggedIn()) {
        syncCartToServer();
    }
}
window.saveCart = saveCart;

async function syncCartToServer() {
    if (!isLoggedIn()) return;

    try {
        const token = getAuthToken();
        await fetch(`${window.API_BASE_URL}/users/cart`, {
            method: 'PUT',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({ cart: cartState })
        });
    } catch (error) {
        console.error('Failed to sync cart:', error);
    }
}

async function hydrateCartFromServer() {
    if (!isLoggedIn()) return;

    try {
        const token = getAuthToken();
        const response = await fetch(`${window.API_BASE_URL}/users/cart`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });

        if (!response.ok) return;

        const payload = await response.json();
        const serverCart = Array.isArray(payload?.cart) ? payload.cart : [];
        const localCart = Array.isArray(cartState) ? cartState : [];

        if (serverCart.length > 0) {
            cartState = serverCart;
            persistCart(cartState);
            window.updateCartDisplay();
            window.dispatchEvent(new Event('cartUpdated'));
            return;
        }

        if (localCart.length > 0) {
            await syncCartToServer();
            return;
        }

        cartState = [];
        persistCart(cartState);
        window.updateCartDisplay();
        window.dispatchEvent(new Event('cartUpdated'));
    } catch (error) {
        console.error('Failed to load cart from server:', error);
    }
}

function updateCartDisplay() {
    const cart = getCart();
    const cartCountElements = document.querySelectorAll('.cart-count');
    const totalItems = cart.reduce((sum, item) => sum + (item.quantity || 1), 0);
    cartCountElements.forEach(el => {
        el.textContent = totalItems > 9 ? '9+' : totalItems.toString();
        el.classList.toggle('hidden', totalItems === 0);
    });
}
window.updateCartDisplay = updateCartDisplay;

function updateWishlistDisplay() {
    const wishlist = getWishlistIds();
    const wishlistCountElements = document.querySelectorAll('.wishlist-count');
    const totalItems = wishlist.length;
    wishlistCountElements.forEach(el => {
        el.textContent = totalItems > 9 ? '9+' : totalItems.toString();
        el.classList.toggle('hidden', totalItems === 0);
    });
}
window.updateWishlistDisplay = updateWishlistDisplay;

function readStoredWishlist() {
    try {
        const wishlistJson = localStorage.getItem('tt_wishlist');
        return wishlistJson ? JSON.parse(wishlistJson) : [];
    } catch (error) {
        console.error('Error reading wishlist:', error);
        return [];
    }
}

function persistWishlist(items) {
    localStorage.setItem('tt_wishlist', JSON.stringify(items));
}

let wishlistState = readStoredWishlist();

function getWishlistIds() {
    return Array.isArray(wishlistState) ? wishlistState : [];
}
window.getWishlistIds = getWishlistIds;

function saveWishlistIds(items) {
    wishlistState = Array.isArray(items) ? items.map(String) : [];
    persistWishlist(wishlistState);
    updateWishlistDisplay();
    window.dispatchEvent(new Event('wishlistUpdated'));
    if (isLoggedIn()) {
        syncWishlistToServer();
    }
}
window.saveWishlistIds = saveWishlistIds;

function readStoredCompareIds() {
    try {
        const compareJson = localStorage.getItem('tt_compare');
        return compareJson ? JSON.parse(compareJson) : [];
    } catch (error) {
        console.error('Error reading compare list:', error);
        return [];
    }
}

function persistCompareIds(items) {
    localStorage.setItem('tt_compare', JSON.stringify(items));
}

let compareState = readStoredCompareIds();

function getCompareIds() {
    return Array.isArray(compareState) ? compareState : [];
}
window.getCompareIds = getCompareIds;

function saveCompareIds(items) {
    compareState = Array.isArray(items) ? items.map(String) : [];
    persistCompareIds(compareState);
    if (isLoggedIn()) {
        syncCompareToServer();
    }
    window.dispatchEvent(new Event('compareUpdated'));
}
window.saveCompareIds = saveCompareIds;

async function syncCompareToServer() {
    if (!isLoggedIn()) return;

    try {
        const token = getAuthToken();
        await fetch(`${window.API_BASE_URL}/users/compare`, {
            method: 'PUT',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({ items: compareState })
        });
    } catch (error) {
        console.error('Failed to sync compare list:', error);
    }
}

async function hydrateCompareFromServer() {
    if (!isLoggedIn()) return;

    try {
        const token = getAuthToken();
        const response = await fetch(`${window.API_BASE_URL}/users/compare`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });

        if (!response.ok) return;

        const payload = await response.json();
        const serverItems = Array.isArray(payload?.items) ? payload.items.map(String) : [];
        const localItems = Array.isArray(compareState) ? compareState.map(String) : [];

        if (serverItems.length > 0) {
            compareState = serverItems;
            persistCompareIds(compareState);
            window.dispatchEvent(new Event('compareUpdated'));
            return;
        }

        if (localItems.length > 0) {
            await syncCompareToServer();
            return;
        }

        compareState = [];
        persistCompareIds(compareState);
        window.dispatchEvent(new Event('compareUpdated'));
    } catch (error) {
        console.error('Failed to load compare list from server:', error);
    }
}

async function syncWishlistToServer() {
    if (!isLoggedIn()) return;

    try {
        const token = getAuthToken();
        await fetch(`${window.API_BASE_URL}/users/wishlist`, {
            method: 'PUT',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({ items: wishlistState })
        });
    } catch (error) {
        console.error('Failed to sync wishlist:', error);
    }
}

async function hydrateWishlistFromServer() {
    if (!isLoggedIn()) return;

    try {
        const token = getAuthToken();
        const response = await fetch(`${window.API_BASE_URL}/users/wishlist`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });

        if (!response.ok) return;

        const payload = await response.json();
        const serverItems = Array.isArray(payload?.items) ? payload.items.map(String) : [];
        const localItems = Array.isArray(wishlistState) ? wishlistState.map(String) : [];

        if (serverItems.length > 0) {
            wishlistState = serverItems;
            persistWishlist(wishlistState);
            updateWishlistDisplay();
            window.dispatchEvent(new Event('wishlistUpdated'));
            return;
        }

        if (localItems.length > 0) {
            await syncWishlistToServer();
            return;
        }

        wishlistState = [];
        persistWishlist(wishlistState);
        updateWishlistDisplay();
        window.dispatchEvent(new Event('wishlistUpdated'));
    } catch (error) {
        console.error('Failed to load wishlist from server:', error);
    }
}

function addToCart(product) {
    const cart = getCart();
    // Check if item already exists
    const existingItem = cart.find(item =>
        (product.id && item.id === product.id) || item.name === product.name
    );
    if (existingItem) {
        existingItem.quantity += 1;
    } else {
        cart.push({ ...product, quantity: 1 });
    }
    saveCart(cart);
    if (window.showMessage) window.showMessage('success', `${product.name} added to cart!`);
}
window.addToCart = addToCart;

// --- 3. Auth State Management ---

function getAuthToken() { return localStorage.getItem('tt_token'); }
window.getAuthToken = getAuthToken;
function isLoggedIn() { return !!getAuthToken(); }
window.isLoggedIn = isLoggedIn;

window.addEventListener('orderUpdated', (event) => {
    if (!isLoggedIn() || !window.showMessage) return;
    // Only tell the customer whose order it is.
    const detail = (event && event.detail) || {};
    let me = null;
    try { me = JSON.parse(localStorage.getItem('tt_user') || 'null'); } catch { }
    if (detail.userId && String(me?.id ?? me?._id ?? '') !== String(detail.userId)) return;
    const status = detail.status || null;
    const which = detail.orderCode ? `Order ${detail.orderCode}` : 'Order';
    window.showMessage('info', status ? `${which} status updated: ${status}` : `${which} status updated.`);
});

function isAuthRoute() {
    const file = (window.location.pathname.split('/').pop() || '').toLowerCase();
    return [
        'login.html',
        'signin.html',
        'register.html',
        'forgot-password.html',
        'reset-password.html'
    ].includes(file);
}

function handleLogout() {
    if (typeof window.firebaseAuthLogout === 'function') {
        window.firebaseAuthLogout();
    } else {
        localStorage.removeItem('tt_token');
        window.showMessage('info', 'Logged out successfully.');
        setTimeout(() => window.location.href = '/index.html', 1000);
    }
    localStorage.removeItem('tt_cart');
    localStorage.removeItem('tt_wishlist');
    localStorage.removeItem('tt_compare');
    cartState = [];
    wishlistState = [];
    compareState = [];
    window.updateCartDisplay();
    window.updateWishlistDisplay();
    window.dispatchEvent(new Event('compareUpdated'));
}
window.handleLogout = handleLogout;

// --- 4. Header & Footer Generation ---

// Site navigation. Items with `soon: true` point to pages that are not built yet:
// they render as a disabled "Soon" entry instead of a link. Remove the flag once the page exists.
const NAV_ITEMS = [
    { name: 'Home', href: '/index.html' },
    { name: 'Services', href: '/pages/services.html' },
    {
        name: 'Divisions', children: [
            { name: 'Quinta', desc: 'Aerospace & Space Systems', href: '/pages/quinta.html' },
            { name: 'Trend Hive', desc: 'Digital Marketing & Services', href: '/pages/trend-hive.html' },
            { name: 'Unify AI', desc: 'AI & Technology', href: '/pages/ai-technology.html' },
            { name: 'Product Development', desc: 'Hardware & custom tech', href: '/pages/product-development.html' }
        ]
    },
    { name: 'Projects', href: '/pages/projects.html' },
    {
        name: 'Products', children: [
            { name: 'All Products', desc: 'Specs, availability & enquiries', href: '/pages/products.html' },
            { name: 'Shop', desc: 'Buy online', href: '/pages/shopping.html' }
        ]
    },
    {
        name: 'Join Us', children: [
            { name: 'Internship', desc: 'Domains, process & apply', href: '/pages/internship.html' },
            { name: 'Careers', desc: 'Current openings', href: '/pages/careers.html' }
        ]
    },
    { name: 'Blog', href: '/pages/blog.html' },
    { name: 'Contact', href: '/pages/contact.html' },
    { name: 'About', href: '/pages/about.html' }
];

const pageFileOf = (href) => href.split('/').pop();

function injectNavStyles() {
    if (document.getElementById('tt-nav-styles')) return;
    const style = document.createElement('style');
    style.id = 'tt-nav-styles';
    style.textContent = `
        .tt-desktop-nav, .tt-desktop-auth { display: none; }
        @media (min-width: 1180px) {
            .tt-desktop-nav, .tt-desktop-auth { display: flex; align-items: center; }
            .tt-mobile-only { display: none !important; }
        }
        /* ---- Header bar: brand navy -> orange glass ---- */
        #site-header.tt-header {
            background:
                linear-gradient(90deg, rgba(2,29,121,0.28) 0%, rgba(6,9,20,0) 35%, rgba(6,9,20,0) 70%, rgba(251,83,3,0.14) 100%),
                rgba(6,9,20,0.62) !important;
            border: 1px solid rgba(255,255,255,0.09) !important;
            box-shadow: 0 18px 50px -20px rgba(0,0,0,0.85), inset 0 1px 0 rgba(255,255,255,0.06) !important;
            backdrop-filter: blur(22px) saturate(160%);
            -webkit-backdrop-filter: blur(22px) saturate(160%);
        }
        #site-header.tt-header::after {
            /* thin brand gradient line along the bottom edge */
            content: ''; position: absolute; left: 8%; right: 8%; bottom: -1px; height: 1px; pointer-events: none;
            background: linear-gradient(90deg, transparent, rgba(9,149,244,0.55), rgba(251,83,3,0.7), transparent);
        }
        #site-header .logo-nav { border-radius: 8px; }

        /* ---- Mobile / tablet (hamburger layout): no bar, just a floating logo (left) and menu button (right) ---- */
        @media (max-width: 1179px) {
            #site-header.tt-header,
            #site-header.tt-header.menu-open {
                background: transparent !important;
                border: none !important;
                box-shadow: none !important;
                backdrop-filter: none !important;
                -webkit-backdrop-filter: none !important;
                border-radius: 0 !important;
                top: 0.75rem !important;
                margin-top: 0 !important;
                width: 100% !important;
                max-width: 100% !important;
            }
            #site-header.tt-header::after { display: none; }
            #site-header .logo-nav { height: 44px; box-shadow: 0 6px 18px -6px rgba(0,0,0,0.7); }
            #site-header #mobile-menu-btn {
                width: 46px; height: 46px; padding: 0; border-radius: 9999px !important;
                display: inline-flex; align-items: center; justify-content: center; color: #fff;
                background: rgba(6,9,20,0.6) !important; border: 1px solid rgba(255,255,255,0.18) !important;
                backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px);
                box-shadow: 0 6px 18px -6px rgba(0,0,0,0.7) !important; outline: none;
            }
            #site-header #mobile-menu-btn:focus-visible { outline: 2px solid rgba(255,255,255,0.6); outline-offset: 2px; }
            /* The menu opens as its own glass card under the button */
            #site-header #mobile-menu {
                left: 0.75rem; right: 0.75rem; width: auto !important; top: calc(100% + 0.25rem);
                border-radius: 1.5rem; border: 1px solid rgba(255,255,255,0.1);
                box-shadow: 0 24px 60px -20px rgba(0,0,0,0.9);
            }
        }

        .tt-desktop-nav { gap: 0.125rem; position: relative; }
        .tt-nav-link { display: inline-flex; align-items: center; gap: 0.25rem; padding: 0.5rem 0.75rem; border-radius: 0.6rem;
            font-size: 0.875rem; font-weight: 500; color: rgba(255,255,255,0.68); white-space: nowrap; border: 1px solid transparent;
            background: none; cursor: pointer; transition: color .2s, background-color .2s; font-family: inherit; }
        .tt-nav-link:hover, .tt-nav-link:focus-visible { color: #fff; }
        .tt-nav-item.is-active > .tt-nav-link, .tt-nav-link.is-active { color: #fff; font-weight: 600; }

        /* Auth buttons */
        #site-header .tt-nav-cta {
            background: linear-gradient(135deg, #FB5303, #ff7a2e) !important; color: #fff !important; border: none !important;
            border-radius: 9999px !important; padding: 0.55rem 1.25rem !important; font-weight: 700 !important;
            box-shadow: 0 8px 22px -8px rgba(251,83,3,0.8) !important; backdrop-filter: none !important;
        }
        #site-header .tt-nav-cta:hover { filter: brightness(1.08); box-shadow: 0 10px 26px -6px rgba(251,83,3,0.95) !important; }

        /* ---- Mini rocket that flies to the hovered / current nav item ---- */
        .tt-nav-rocket { position: absolute; left: 0; bottom: -10px; width: 26px; height: 13px; pointer-events: none;
            transition: transform .6s cubic-bezier(.65,0,.35,1), opacity .3s; opacity: 0; will-change: transform; }
        .tt-nav-rocket.ready { opacity: 1; }
        /* Turning round: the rocket swings through a half-turn (it's symmetric top/bottom, so
           rotate(180deg) reads as "now facing left") with a little overshoot, and leans its
           nose up slightly while flying. */
        /* display:block matters: the wrapper is a <span>, and transforms are ignored on inline elements. */
        .tt-nav-rocket .tt-rocket-body { display: block; width: 100%; height: 100%; transform: rotate(0deg); transform-origin: 50% 50%;
            transition: transform .45s cubic-bezier(.34,1.56,.64,1); animation: ttRocketIdle 2.4s ease-in-out infinite; }
        .tt-nav-rocket.facing-left .tt-rocket-body { transform: rotate(180deg); }
        .tt-nav-rocket.flying .tt-rocket-body { transform: rotate(-10deg); }
        .tt-nav-rocket.flying.facing-left .tt-rocket-body { transform: rotate(190deg); }
        .tt-nav-rocket svg { display: block; width: 100%; height: 100%; overflow: visible; filter: drop-shadow(0 0 6px rgba(251,83,3,0.55)); }
        .tt-nav-rocket .tt-flame { transform-origin: 7px 6px; animation: ttFlame .18s ease-in-out infinite alternate; }
        .tt-nav-rocket.flying .tt-flame { animation-duration: .08s; transform: scaleX(1.8); }
        .tt-nav-rocket::before { content: ''; position: absolute; top: 50%; right: 70%; height: 2px; width: 0; border-radius: 2px;
            background: linear-gradient(90deg, transparent, rgba(251,83,3,0.8)); transform: translateY(-50%); transition: width .3s; }
        .tt-nav-rocket.facing-left::before { right: auto; left: 70%; background: linear-gradient(270deg, transparent, rgba(251,83,3,0.8)); }
        .tt-nav-rocket.flying::before { width: 34px; }
        @keyframes ttRocketIdle { 0%,100% { translate: 0 0; } 50% { translate: 0 -2px; } }
        @keyframes ttFlame { from { opacity: .75; scale: .85 1; } to { opacity: 1; scale: 1.15 1; } }
        @media (prefers-reduced-motion: reduce) {
            .tt-nav-rocket, .tt-nav-rocket .tt-rocket-body, .tt-nav-rocket .tt-flame { transition: none; animation: none; }
        }
        /* Override the global orange button:hover glow from style.css for nav toggles */
        #site-header button.tt-nav-link:hover, #site-header button.tt-nav-link:focus { background: rgba(255,255,255,0.06); box-shadow: none; border-color: transparent; outline: none; }
        #site-header button.tt-nav-link:focus-visible { outline: 2px solid rgba(255,255,255,0.5); outline-offset: 2px; }
        .tt-dropdown { position: relative; }
        .tt-dropdown-panel { position: absolute; top: calc(100% + 0.6rem); left: 50%; transform: translate(-50%, 6px); min-width: 16rem;
            padding: 0.5rem; border-radius: 1rem; background: rgba(8,10,15,0.96); border: 1px solid rgba(255,255,255,0.1);
            box-shadow: 0 20px 60px -15px rgba(0,0,0,0.8); opacity: 0; visibility: hidden; transition: opacity .18s, transform .18s, visibility .18s; z-index: 400; }
        .tt-dropdown-panel::before { content: ''; position: absolute; left: 0; right: 0; top: -0.7rem; height: 0.7rem; }
        .tt-dropdown:hover .tt-dropdown-panel, .tt-dropdown:focus-within .tt-dropdown-panel, .tt-dropdown.open .tt-dropdown-panel {
            opacity: 1; visibility: visible; transform: translate(-50%, 0); }
        .tt-dropdown .tt-chevron { transition: transform .2s; }
        .tt-dropdown:hover .tt-chevron, .tt-dropdown.open .tt-chevron { transform: rotate(180deg); }
        .tt-dd-item { display: block; padding: 0.6rem 0.75rem; border-radius: 0.6rem; color: #fff; text-decoration: none; }
        a.tt-dd-item:hover, a.tt-dd-item:focus-visible { background: rgba(255,255,255,0.07); }
        .tt-dd-item .tt-dd-title { display: flex; align-items: center; gap: 0.5rem; font-size: 0.875rem; font-weight: 600; }
        .tt-dd-item .tt-dd-desc { display: block; font-size: 0.75rem; color: rgba(255,255,255,0.5); margin-top: 0.15rem; }
        .tt-soon { cursor: default; opacity: 0.55; }
        .tt-soon-badge { font-size: 0.6rem; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; padding: 0.1rem 0.4rem;
            border-radius: 9999px; background: rgba(234,88,12,0.25); color: #fdba74; border: 1px solid rgba(251,146,60,0.35); }
        /* ---- Phone menu ---- */
        #mobile-menu { background: #070a14; overflow: hidden; flex-direction: column;
            max-height: calc(100vh - 6.5rem); max-height: calc(100dvh - 6.5rem); }
        @media (max-width: 1179px) { #mobile-menu[style*="block"] { display: flex !important; } }
        .tt-mm-scroll { overflow-y: auto; overscroll-behavior: contain; padding: 0.5rem 0.5rem 0.75rem; flex: 1 1 auto; min-height: 0; }
        .tt-mobile-group { padding: 0.9rem 0.75rem 0.4rem; font-size: 0.68rem; font-weight: 700; letter-spacing: 0.12em;
            text-transform: uppercase; color: rgba(255,255,255,0.4); }
        .tt-mobile-link { display: flex; align-items: center; justify-content: space-between; gap: 0.5rem; min-height: 44px;
            padding: 0.55rem 0.85rem; border-radius: 0.75rem; border: 1px solid transparent;
            color: rgba(255,255,255,0.82); font-weight: 500; font-size: 0.95rem; text-decoration: none; }
        a.tt-mobile-link:active, a.tt-mobile-link:hover { background: rgba(255,255,255,0.06); color: #fff; }
        .tt-mm-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 0.4rem; padding: 0 0.25rem; }
        .tt-mm-grid .tt-mobile-link { font-size: 0.85rem; padding: 0.55rem 0.75rem; line-height: 1.2;
            background: rgba(255,255,255,0.035); border-color: rgba(255,255,255,0.07); }
        .tt-mm-grid .tt-soon-badge { font-size: 0.55rem; padding: 0.05rem 0.35rem; }
        .tt-mm-foot { flex: 0 0 auto; display: grid; grid-template-columns: 1fr 1fr; gap: 0.6rem;
            padding: 0.85rem 0.85rem calc(0.85rem + env(safe-area-inset-bottom, 0px));
            border-top: 1px solid rgba(255,255,255,0.08); background: rgba(255,255,255,0.02); }
        .tt-mm-btn { display: inline-flex; align-items: center; justify-content: center; gap: 0.4rem; min-height: 46px;
            border-radius: 9999px; font-size: 0.9rem; font-weight: 700; text-decoration: none; cursor: pointer; font-family: inherit; }
        .tt-mm-btn-ghost { color: #fff; background: rgba(255,255,255,0.06); border: 1px solid rgba(255,255,255,0.16); }
        .tt-mm-btn-primary { color: #fff; border: none; background: linear-gradient(135deg, #FB5303, #ff7a2e);
            box-shadow: 0 8px 22px -10px rgba(251,83,3,0.9); }
        .tt-mm-btn-danger { color: #fecaca; background: rgba(220,38,38,0.14); border: 1px solid rgba(248,113,113,0.35); }
        .tt-mm-admin { grid-column: 1 / -1; display: inline-flex; align-items: center; justify-content: center; gap: 0.35rem;
            font-size: 0.8rem; color: rgba(255,255,255,0.55); text-decoration: none; padding: 0.15rem 0; }
        /* Dimmed page behind the open menu; the page can't scroll and the WhatsApp button steps aside */
        #tt-mm-backdrop { position: fixed; inset: 0; z-index: 45; background: rgba(0,0,0,0.6);
            backdrop-filter: blur(3px); -webkit-backdrop-filter: blur(3px); opacity: 0; transition: opacity .2s; }
        #tt-mm-backdrop.show { opacity: 1; }
        body.tt-menu-open { overflow: hidden; }
        body.tt-menu-open #tt-whatsapp { display: none !important; }
        .tt-footer-cookie-btn { background: none; border: 0; padding: 0; font: inherit; color: inherit; cursor: pointer; }
        /* Floating WhatsApp button (bottom-right corner) */
        #tt-whatsapp { position: fixed; right: 24px; bottom: 24px; z-index: 2147482999; width: 52px; height: 52px; border-radius: 9999px; display: flex; align-items: center; justify-content: center; background: #25D366; color: #fff; box-shadow: 0 14px 30px rgba(0,0,0,.45); transition: transform .2s ease, filter .2s ease; }
        #tt-whatsapp:hover { transform: translateY(-2px) scale(1.04); filter: brightness(1.05); }
        #tt-whatsapp:focus-visible { outline: 2px solid #fff; outline-offset: 3px; }
        #tt-whatsapp svg { width: 28px; height: 28px; }
        #tt-whatsapp .tt-wa-tip { position: absolute; right: 64px; top: 50%; transform: translateY(-50%); white-space: nowrap; padding: 6px 12px; border-radius: 9999px; background: rgba(5,8,15,.92); border: 1px solid rgba(255,255,255,.12); color: #fff; font: 600 12px/1.2 Inter, system-ui, sans-serif; opacity: 0; pointer-events: none; transition: opacity .2s; }
        #tt-whatsapp:hover .tt-wa-tip, #tt-whatsapp:focus-visible .tt-wa-tip { opacity: 1; }
        @media (max-width: 640px) { #tt-whatsapp { right: 18px; bottom: 18px; width: 50px; height: 50px; } #tt-whatsapp .tt-wa-tip { display: none; } }
        @media (min-width: 1180px) { #tt-mm-backdrop { display: none; } }
        /* 16px text stops iPhones zooming the page when the footer newsletter box is tapped */
        @media (max-width: 640px) { #tt-nl-email { font-size: 16px !important; } }

        .tt-footer-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 2rem; }
        .tt-footer-brand { grid-column: span 2; }
        @media (min-width: 768px) {
            .tt-footer-grid { grid-template-columns: 1.4fr repeat(4, minmax(0, 1fr)); }
            .tt-footer-brand { grid-column: auto; }
        }
        .tt-footer-bottom { margin-top: 2.5rem; padding-top: 1.5rem; border-top: 1px solid rgba(255,255,255,0.06); display: flex;
            flex-wrap: wrap; gap: 1rem; justify-content: space-between; align-items: center; font-size: 0.8rem; color: rgb(156,163,175); }
        .tt-footer-bottom nav { display: flex; flex-wrap: wrap; gap: 1.25rem; }
        .tt-footer-soon { color: rgb(107,114,128); display: inline-flex; align-items: center; gap: 0.4rem; }

        /* Social link chips (ttRenderSocialLinks) */
        .tt-social { display: inline-flex; align-items: center; gap: 0.5rem; color: rgba(255,255,255,0.8); transition: color .2s, background .2s, border-color .2s; }
        .tt-social svg { width: 18px; height: 18px; flex-shrink: 0; }
        .tt-social--pill { padding: 0.65rem 1.1rem; border-radius: 9999px; border: 1px solid rgba(255,255,255,0.15); background: rgba(255,255,255,0.04); font-size: 0.8rem; font-weight: 600; }
        .tt-social--icon { width: 40px; height: 40px; justify-content: center; border-radius: 12px; border: 1px solid rgba(255,255,255,0.12); background: rgba(255,255,255,0.04); }
        .tt-social--pill:hover, .tt-social--icon:hover { color: #fff; border-color: #F26522; background: rgba(242,101,34,0.15); }
        .tt-footer-social { display: flex; flex-wrap: wrap; gap: 0.6rem; margin-top: 1.25rem; }

        /* Email menu (ttInitEmailMenu): mailto links do nothing on many PCs, so offer webmail too */
        .tt-mailmenu { position: fixed; z-index: 10050; width: min(290px, calc(100vw - 24px)); padding: 0.5rem; border-radius: 16px;
            background: rgba(14,16,24,0.97); border: 1px solid rgba(255,255,255,0.12); box-shadow: 0 18px 50px rgba(0,0,0,0.55);
            backdrop-filter: blur(14px); color: #fff; font-size: 0.85rem; animation: ttMailIn .14s ease-out; }
        @keyframes ttMailIn { from { opacity: 0; transform: translateY(4px); } to { opacity: 1; transform: none; } }
        .tt-mailmenu-addr { padding: 0.55rem 0.7rem 0.6rem; font-size: 0.75rem; color: rgb(156,163,175); word-break: break-all;
            border-bottom: 1px solid rgba(255,255,255,0.08); margin-bottom: 0.3rem; }
        .tt-mailmenu-addr b { display: block; color: #fff; font-size: 0.8rem; font-weight: 700; margin-bottom: 0.15rem; }
        .tt-mailmenu a, .tt-mailmenu button { display: flex; align-items: center; gap: 0.65rem; width: 100%; padding: 0.6rem 0.7rem;
            border-radius: 10px; color: rgba(255,255,255,0.88); background: none; border: 0; font: inherit; text-align: left; cursor: pointer; }
        .tt-mailmenu a:hover, .tt-mailmenu button:hover, .tt-mailmenu a:focus-visible, .tt-mailmenu button:focus-visible {
            background: rgba(242,101,34,0.16); color: #fff; outline: none; }
        .tt-mailmenu svg { width: 17px; height: 17px; flex-shrink: 0; color: #F26522; }

        .tt-newsletter { display: grid; gap: 1.5rem; align-items: center; padding: 2rem; margin-bottom: 3rem; border-radius: 2rem;
            border: 1px solid rgba(255,255,255,0.08);
            background: linear-gradient(120deg, rgba(37,99,235,0.14), rgba(234,88,12,0.12)), rgba(10,12,18,0.6); }
        @media (min-width: 900px) { .tt-newsletter { grid-template-columns: 1fr 1.1fr; padding: 2.25rem 2.75rem; } }
        .tt-newsletter h3 { font-size: 1.35rem; font-weight: 900; color: #fff; text-transform: uppercase; letter-spacing: -0.01em; }
        .tt-newsletter p { color: rgb(156,163,175); font-size: 0.9rem; margin-top: 0.4rem; }
        .tt-newsletter form { display: flex; flex-wrap: wrap; gap: 0.75rem; }
        .tt-newsletter input[type="email"] { flex: 1 1 14rem; min-width: 0; padding: 0.9rem 1.2rem; border-radius: 1rem; color: #fff;
            background: rgba(255,255,255,0.06); border: 1px solid rgba(255,255,255,0.12); outline: none; font-size: 0.9rem;
            -webkit-user-select: text; user-select: text; }
        .tt-newsletter input[type="email"]:focus { border-color: rgba(255,255,255,0.35); background: rgba(255,255,255,0.1); }
        .tt-newsletter input[type="email"]::placeholder { color: rgba(255,255,255,0.35); }
        .tt-newsletter button[type="submit"] { padding: 0.9rem 1.6rem; border-radius: 1rem; background: #fff; color: #000; font-weight: 800;
            font-size: 0.75rem; letter-spacing: 0.15em; text-transform: uppercase; display: inline-flex; align-items: center; gap: 0.5rem; }
        .tt-newsletter button[type="submit"]:disabled { opacity: 0.6; cursor: wait; }
        .tt-newsletter .tt-nl-note { flex-basis: 100%; font-size: 0.75rem; color: rgb(107,114,128); }
    `;
    document.head.appendChild(style);
}

// Mini rocket under the desktop nav: parks under the current page's item and
// flies to whichever item is hovered, focused or clicked.
function initNavRocket(root) {
    const nav = root.querySelector('.tt-desktop-nav');
    const rocket = nav && nav.querySelector('.tt-nav-rocket');
    if (!rocket) return;
    const items = [...nav.querySelectorAll('[data-tt-nav-item]')];
    let home = nav.querySelector('[data-tt-nav-item].is-active');
    let currentX = null;
    let flyTimer = 0;

    const xFor = (el) => el.offsetLeft + el.offsetWidth / 2 - rocket.offsetWidth / 2;

    function moveTo(el, instant = false) {
        if (!el || !nav.offsetWidth) return; // hidden (mobile layout)
        const x = xFor(el);
        if (currentX !== null && Math.abs(x - currentX) > 1) {
            rocket.classList.toggle('facing-left', x < currentX);
        }
        if (instant || currentX === null) {
            rocket.style.transition = 'none';
            rocket.style.transform = `translateX(${x}px)`;
            rocket.offsetWidth; // apply without animating
            rocket.style.transition = '';
        } else if (Math.abs(x - currentX) > 1) {
            rocket.style.transform = `translateX(${x}px)`;
            rocket.classList.add('flying');
            clearTimeout(flyTimer);
            flyTimer = setTimeout(() => rocket.classList.remove('flying'), 600);
        }
        currentX = x;
        rocket.classList.add('ready');
    }

    // With no matching nav item (e.g. cart, account), the rocket only shows while hovering.
    const goHome = () => {
        if (home) moveTo(home);
        else rocket.classList.remove('ready');
    };

    items.forEach(el => {
        el.addEventListener('mouseenter', () => moveTo(el));
        el.addEventListener('focusin', () => moveTo(el));
        el.addEventListener('click', () => { home = el; moveTo(el); });
    });
    nav.addEventListener('mouseleave', goHome);
    nav.addEventListener('focusout', (e) => { if (!nav.contains(e.relatedTarget)) goHome(); });

    const reposition = () => { const target = home; if (target) moveTo(target, true); };
    if (home) moveTo(home, true);
    // The header can be re-rendered (e.g. after login); drop the old nav's resize listener.
    if (window.__ttRocketReposition) window.removeEventListener('resize', window.__ttRocketReposition);
    window.__ttRocketReposition = reposition;
    window.addEventListener('resize', reposition);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(reposition);
    window.addEventListener('load', reposition);
}

function generateHeader() {
    const currentPageFile = window.location.pathname.split('/').pop();
    renderNavHTML(isLoggedIn(), NAV_ITEMS, currentPageFile);
}

function renderNavHTML(isUserLoggedIn, navItems, currentPageFile) {
    injectNavStyles();
    const authLinks = isUserLoggedIn ?
        `<a href="/pages/account.html" class="transition-link text-white/70 hover:text-white px-3 py-2 rounded-lg transition-colors font-medium text-sm border border-transparent hover:border-white/10">
               <i data-lucide="user" class="w-5 h-5 inline-block mr-1 align-sub"></i> Account
           </a>
           <button onclick="window.handleLogout()" class="magnetic-btn transition-link px-4 py-2 bg-red-600/70 text-white font-semibold rounded-lg hover:bg-red-500 transition-all text-sm">
               Sign Out
           </button>` :
        `<a href="/pages/login.html" class="transition-link text-white/70 hover:text-white px-3 py-2 rounded-lg transition-colors font-medium text-sm">Sign In</a>
           <a href="/pages/register.html" class="tt-nav-cta transition-link px-4 py-2 text-white font-semibold text-sm">
               Register
           </a>`;

    // Phone menu: two equal buttons pinned to the bottom of the menu.
    const mobileAuthLinks = isUserLoggedIn
        ? `<a href="/pages/account.html" class="tt-mm-btn tt-mm-btn-ghost transition-link"><i data-lucide="user" class="w-4 h-4"></i> Account</a>
           <button type="button" onclick="window.handleLogout()" class="tt-mm-btn tt-mm-btn-danger"><i data-lucide="log-out" class="w-4 h-4"></i> Sign Out</button>`
        : `<a href="/pages/login.html" class="tt-mm-btn tt-mm-btn-ghost transition-link">Sign In</a>
           <a href="/pages/register.html" class="tt-mm-btn tt-mm-btn-primary transition-link">Register</a>`;

    let logoSrc = '/assets/logos/tech-turf-sm.webp';
    let brandName = 'Tech Turf';

    const getActiveTabStyle = (pageFile) => {
        if (pageFile === 'quinta.html') {
            return 'background: rgba(14, 116, 144, 0.28); border: 1px solid rgba(34, 211, 238, 0.42); color: #d9fbff;';
        }
        if (pageFile === 'trend-hive.html') {
            return 'background: rgba(242, 101, 34, 0.28); border: 1px solid rgba(251, 146, 60, 0.45); color: #fff2e8;';
        }
        if (pageFile === 'ai-technology.html') {
            return 'background: rgba(47, 111, 224, 0.3); border: 1px solid rgba(242, 140, 40, 0.45); color: #eaf2ff;';
        }
        if (pageFile === 'shopping.html') {
            return 'background: rgba(242, 101, 34, 0.22); border: 1px solid rgba(251, 146, 60, 0.4); color: #fff2e8;';
        }
        // Tech Turf / default
        return 'background: rgba(37, 99, 235, 0.28); border: 1px solid rgba(96, 165, 250, 0.45); color: #e8f1ff;';
    };

    if (currentPageFile === 'quinta.html') {
        logoSrc = '/assets/logos/quinta-sm.webp';
        brandName = 'Quinta';
    } else if (currentPageFile === 'trend-hive.html') {
        logoSrc = '/assets/logos/trend-hive-sm.webp';
        brandName = 'Trend Hive';
    } else if (currentPageFile === 'ai-technology.html') {
        logoSrc = '/assets/logos/unify-ai.svg';
        brandName = 'Unify AI';
    }

    const activePage = currentPageFile || 'index.html';
    const isActiveItem = (item) => item.href
        ? pageFileOf(item.href) === activePage
        : (item.children || []).some(c => !c.soon && pageFileOf(c.href) === activePage);
    const activeStyleFor = (item) => {
        if (!isActiveItem(item)) return '';
        const activeChild = (item.children || []).find(c => pageFileOf(c.href) === activePage);
        return getActiveTabStyle(activeChild ? pageFileOf(activeChild.href) : activePage);
    };
    const soonBadge = '<span class="tt-soon-badge">Soon</span>';

    const renderDesktopItem = (item, idx) => {
        if (item.children) {
            const panelId = `tt-dd-panel-${idx}`;
            const children = item.children.map(c => c.soon
                ? `<span class="tt-dd-item tt-soon" aria-disabled="true">
                       <span class="tt-dd-title">${c.name} ${soonBadge}</span>
                       <span class="tt-dd-desc">${c.desc || ''}</span>
                   </span>`
                : `<a href="${c.href}" class="tt-dd-item transition-link"${pageFileOf(c.href) === activePage ? ' aria-current="page"' : ''}>
                       <span class="tt-dd-title">${c.name}</span>
                       <span class="tt-dd-desc">${c.desc || ''}</span>
                   </a>`).join('');
            return `
                <div class="tt-dropdown tt-nav-item${isActiveItem(item) ? ' is-active' : ''}" data-tt-nav-item>
                    <button type="button" class="tt-nav-link tt-dd-toggle" aria-expanded="false" aria-haspopup="true" aria-controls="${panelId}">
                        ${item.name}
                        <i data-lucide="chevron-down" class="tt-chevron w-4 h-4"></i>
                    </button>
                    <div class="tt-dropdown-panel" id="${panelId}" role="menu">${children}</div>
                </div>`;
        }
        if (item.soon) {
            return `<span class="tt-nav-link tt-soon" aria-disabled="true" title="Coming soon">${item.name}</span>`;
        }
        const active = isActiveItem(item);
        return `<a href="${item.href}" class="tt-nav-link tt-nav-item transition-link${active ? ' is-active' : ''}" data-tt-nav-item${active ? ' aria-current="page"' : ''}>${item.name}</a>`;
    };

    // Small rocket (pointing right): flame, body, nose, fins, window.
    const rocketHTML = `
        <span class="tt-nav-rocket" aria-hidden="true"><span class="tt-rocket-body">
            <svg viewBox="0 0 28 14">
                <defs><linearGradient id="ttFlameGrad" x1="0" x2="1"><stop offset="0" stop-color="#FB5303" stop-opacity="0"/><stop offset=".55" stop-color="#ff8a3d"/><stop offset="1" stop-color="#ffd27a"/></linearGradient></defs>
                <path class="tt-flame" d="M7 7 L0 4.6 Q2.6 7 0 9.4 Z" fill="url(#ttFlameGrad)"/>
                <path d="M8 4.3 L5.2 0.8 H9.8 L12.2 4.3 Z M8 9.7 L5.2 13.2 H9.8 L12.2 9.7 Z" fill="#FB5303"/>
                <path d="M6 4 H18.5 Q25 4.2 27.5 7 Q25 9.8 18.5 10 H6 Q5 7 6 4 Z" fill="#eef2ff"/>
                <path d="M21.5 4.4 Q25.2 4.9 27.5 7 Q25.2 9.1 21.5 9.6 Q22.4 7 21.5 4.4 Z" fill="#FB5303"/>
                <circle cx="16" cy="7" r="1.9" fill="#0995F4" stroke="#021D79" stroke-width=".7"/>
            </svg>
        </span></span>`;

    const renderMobileLink = (item, indent) => item.soon
        ? `<span class="tt-mobile-link tt-soon ${indent ? 'tt-indent' : ''}" aria-disabled="true">${item.name} ${soonBadge}</span>`
        : `<a href="${item.href}" class="tt-mobile-link transition-link ${indent ? 'tt-indent' : ''}" style="${activeStyleFor(item)}">${item.name}</a>`;

    // Sections (Divisions, Products, Join us) show their links as a 2-column grid to keep the menu short.
    const renderMobileItem = (item) => item.children
        ? `<div class="tt-mobile-group">${item.name}</div><div class="tt-mm-grid">${item.children.map(c => renderMobileLink(c, true)).join('')}</div>`
        : renderMobileLink(item, false);

    const navHTML = `
       <nav class="fixed top-6 left-1/2 -translate-x-1/2 w-[95%] z-50 transition-all duration-500 liquid-glass tt-header" id="site-header" style="max-width: min(80rem, calc(100vw - 1rem));" aria-label="Main">
           <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
               <div class="flex justify-between items-center h-16">
                   <a href="/index.html" class="flex-shrink-0 flex items-center transition-link group">
                       <img src="${logoSrc}" alt="${brandName} Logo" class="logo-nav" loading="eager" decoding="sync" fetchpriority="high">
                   </a>

                   <div class="tt-desktop-nav">
                       ${navItems.map(renderDesktopItem).join('')}
                       ${rocketHTML}
                   </div>

                   <div class="tt-desktop-auth space-x-3" id="desktop-auth-container">
                        ${authLinks}
                   </div>

                   <div class="tt-mobile-only flex items-center gap-4">

                       <button id="mobile-menu-btn" class="inline-flex items-center justify-center p-2 rounded-md text-gray-400 hover:text-white hover:bg-gray-700 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-white">
                           <i data-lucide="menu" class="w-6 h-6"></i>
                       </button>
                   </div>
               </div>
           </div>
           
           <div class="tt-mobile-only absolute w-full shadow-2xl" id="mobile-menu" style="display: none;" aria-label="Site menu">
               <div class="tt-mm-scroll">
                   ${navItems.map(renderMobileItem).join('')}
               </div>
               <div class="tt-mm-foot" id="mobile-auth-container">
                   ${mobileAuthLinks}
               </div>
           </div>
       </nav>
       `;

    const container = document.getElementById('header-container');
    if (container) {
        // The menu is rebuilt closed, so undo any open-menu page state.
        document.body.classList.remove('tt-menu-open');
        document.getElementById('tt-mm-backdrop')?.remove();
        container.innerHTML = navHTML;
        if (window.lucide) lucide.createIcons();
        initNavRocket(container);
        window.updateCartDisplay();
        if (window.updateWishlistDisplay) window.updateWishlistDisplay();

        // Dropdowns open on hover/focus via CSS; clicking toggles them for touch screens.
        const closeDropdowns = (except) => {
            container.querySelectorAll('.tt-dropdown.open').forEach(dd => {
                if (dd === except) return;
                dd.classList.remove('open');
                dd.querySelector('.tt-dd-toggle')?.setAttribute('aria-expanded', 'false');
            });
        };
        container.querySelectorAll('.tt-dd-toggle').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const dd = btn.closest('.tt-dropdown');
                const willOpen = !dd.classList.contains('open');
                closeDropdowns(dd);
                dd.classList.toggle('open', willOpen);
                btn.setAttribute('aria-expanded', String(willOpen));
            });
        });
        if (!window.__ttNavDocListeners) {
            window.__ttNavDocListeners = true;
            document.addEventListener('click', (e) => {
                if (!e.target.closest('.tt-dropdown')) {
                    document.querySelectorAll('.tt-dropdown.open').forEach(dd => {
                        dd.classList.remove('open');
                        dd.querySelector('.tt-dd-toggle')?.setAttribute('aria-expanded', 'false');
                    });
                }
            });
            document.addEventListener('keydown', (e) => {
                if (e.key !== 'Escape') return;
                const openDd = document.querySelector('.tt-dropdown.open, .tt-dropdown:focus-within');
                document.querySelectorAll('.tt-dropdown.open').forEach(dd => {
                    dd.classList.remove('open');
                    dd.querySelector('.tt-dd-toggle')?.setAttribute('aria-expanded', 'false');
                });
                openDd?.querySelector('.tt-dd-toggle')?.focus();
            });
        }

        const mobileMenuBtn = document.getElementById('mobile-menu-btn');
        const mobileMenu = document.getElementById('mobile-menu');
        if (mobileMenuBtn && mobileMenu) {
            mobileMenuBtn.setAttribute('aria-label', 'Open menu');
            mobileMenuBtn.setAttribute('aria-controls', 'mobile-menu');
            mobileMenuBtn.setAttribute('aria-expanded', 'false');

            const setMenuOpen = (open) => {
                mobileMenu.style.display = open ? 'block' : 'none';
                // lucide swaps <i> for <svg>, so rebuild the icon instead of editing it
                mobileMenuBtn.innerHTML = `<i data-lucide="${open ? 'x' : 'menu'}" class="w-6 h-6"></i>`;
                mobileMenuBtn.setAttribute('aria-expanded', String(open));
                mobileMenuBtn.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
                document.getElementById('site-header')?.classList.toggle('menu-open', open);
                document.body.classList.toggle('tt-menu-open', open);

                // Dim the page behind the menu; tapping it closes the menu.
                let backdrop = document.getElementById('tt-mm-backdrop');
                if (open && !backdrop) {
                    backdrop = document.createElement('div');
                    backdrop.id = 'tt-mm-backdrop';
                    backdrop.addEventListener('click', () => window.ttCloseMobileMenu?.());
                    document.body.appendChild(backdrop);
                }
                if (backdrop) requestAnimationFrame(() => backdrop.classList.toggle('show', open));
                if (backdrop && !open) setTimeout(() => { if (!document.body.classList.contains('tt-menu-open')) backdrop.remove(); }, 200);
                if (open) mobileMenu.querySelector('.tt-mm-scroll')?.scrollTo(0, 0);
                if (window.lucide) lucide.createIcons();
            };
            window.ttCloseMobileMenu = () => { if (mobileMenu.style.display === 'block') setMenuOpen(false); };

            mobileMenuBtn.addEventListener('click', () => setMenuOpen(mobileMenu.style.display !== 'block'));
            // Following a link closes the menu (matters for same-page links and the back button).
            mobileMenu.addEventListener('click', (e) => { if (e.target.closest('a')) setMenuOpen(false); });

            if (!window.__ttMobileMenuListeners) {
                window.__ttMobileMenuListeners = true;
                document.addEventListener('keydown', (e) => {
                    if (e.key === 'Escape' && document.body.classList.contains('tt-menu-open')) {
                        window.ttCloseMobileMenu?.();
                        document.getElementById('mobile-menu-btn')?.focus();
                    }
                });
                window.matchMedia('(min-width: 1180px)').addEventListener('change', (mq) => { if (mq.matches) window.ttCloseMobileMenu?.(); });
            }
        }
    }
}

window.updateAuthUI = function (user) {
    const currentPageFile = window.location.pathname.split('/').pop();
    renderNavHTML(!!user, NAV_ITEMS, currentPageFile);
};

const FOOTER_COLUMNS = [
    {
        title: 'Company', titleKey: 'footer_text', links: [
            { name: 'About Us', href: '/pages/about.html' },
            { name: 'Services', href: '/pages/services.html' },
            { name: 'Projects', href: '/pages/projects.html' },
            { name: 'Blog & News', href: '/pages/blog.html' },
            { name: 'Contact', href: '/pages/contact.html' }
        ]
    },
    {
        title: 'Divisions', links: [
            { name: 'Quinta — Aerospace', href: '/pages/quinta.html' },
            { name: 'Trend Hive — Digital Marketing', href: '/pages/trend-hive.html' },
            { name: 'Unify AI — AI & Technology', href: '/pages/ai-technology.html' },
            { name: 'Product Development', href: '/pages/product-development.html' }
        ]
    },
    {
        title: 'Explore', links: [
            { name: 'Products', href: '/pages/products.html' },
            { name: 'Shop', href: '/pages/shopping.html' },
            { name: 'Website Builder', href: '/pages/custom-website-builder.html' },
            { name: 'Help Center', href: '/pages/help-center.html' },
            { name: 'Global Search', href: '/pages/search.html' }
        ]
    },
    {
        title: 'Join Us', links: [
            { name: 'Internship', href: '/pages/internship.html' },
            { name: 'Careers', href: '/pages/careers.html' }
        ]
    }
];

function generateFooter() {
    injectNavStyles();
    const renderFooterLink = (l) => l.soon
        ? `<li><span class="tt-footer-soon" aria-disabled="true">${l.name} <span class="tt-soon-badge">Soon</span></span></li>`
        : `<li><a href="${l.href}" class="text-gray-400 hover:text-orange-400 transition-link">${l.name}</a></li>`;
    const columnsHTML = FOOTER_COLUMNS.map(col => `
                   <div>
                       <h3 class="text-lg font-semibold text-white mb-4"${col.titleKey ? ` data-content-key="${col.titleKey}"` : ''}>${col.title}</h3>
                       <ul class="space-y-3 text-sm">
                           ${col.links.map(renderFooterLink).join('')}
                       </ul>
                   </div>`).join('');

    const footerHTML = `
       <footer class="relative z-10 border-t border-white/5 pt-12 pb-8 bg-[#05080f]/90">
           <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
               <section class="tt-newsletter" aria-labelledby="tt-nl-title">
                   <div>
                       <h3 id="tt-nl-title">Stay in the loop</h3>
                       <p>Tech articles, project updates, new products and internship openings. No spam, unsubscribe anytime.</p>
                   </div>
                   <form id="tt-newsletter-form" novalidate>
                       <label for="tt-nl-email" class="sr-only" style="position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);">Email address</label>
                       <input type="email" id="tt-nl-email" name="email" required autocomplete="email" placeholder="you@example.com">
                       <input type="text" name="website" tabindex="-1" autocomplete="off" aria-hidden="true" style="position:absolute;left:-9999px;opacity:0;height:0;width:0;">
                       <button type="submit">Subscribe <i data-lucide="send" class="w-4 h-4"></i></button>
                       <span class="tt-nl-note">By subscribing you agree to our <a href="/pages/privacy-policy.html" class="underline hover:text-white transition-link">Privacy Policy</a>.</span>
                   </form>
               </section>
               <div class="tt-footer-grid">
                   <div class="tt-footer-brand">
                       <a href="/index.html" class="flex items-center transition-link">
                           <img src="/assets/logos/tech-turf-sm.webp" alt="Tech Turf Logo" class="w-8 h-8 object-contain mr-2" width="32" height="32" loading="lazy" decoding="async">
                           <span class="text-xl font-bold tracking-wider text-white" data-content-key="logo_text">TECH TURF</span>
                       </a>
                       <p class="mt-4 text-gray-400 text-sm max-w-xs" data-content-key="tagline">
                           Innovate • Inspire • Ignite. Building the future, one project at a time.
                       </p>
                       <p class="text-gray-400 text-sm mt-4">Coimbatore, India</p>
                       <div class="tt-footer-social" id="tt-footer-social"></div>
                   </div>
                   ${columnsHTML}
               </div>
               <div class="tt-footer-bottom">
                   <span>© ${new Date().getFullYear()} Tech Turf. All rights reserved.</span>
                   <nav aria-label="Legal">
                       <a href="/pages/terms-of-service.html" class="hover:text-orange-400 transition-link">Terms & Conditions</a>
                       <a href="/pages/privacy-policy.html" class="hover:text-orange-400 transition-link">Privacy Policy</a>
                       <a href="/pages/cookie-policy.html" class="hover:text-orange-400 transition-link">Cookie Policy</a>
                       <a href="/pages/disclaimer.html" class="hover:text-orange-400 transition-link">Disclaimer</a>
                       <a href="/pages/refund-cancellation-policy.html" class="hover:text-orange-400 transition-link">Refunds & Cancellations</a>
                       <button type="button" class="tt-footer-cookie-btn hover:text-orange-400" onclick="window.ttOpenCookieSettings && window.ttOpenCookieSettings()">Cookie settings</button>
                   </nav>
               </div>
           </div>
       </footer>
       `;
    let container = document.getElementById('footer-container');
    if (!container) {
        container = document.createElement('div');
        container.id = 'footer-container';
        document.body.appendChild(container);
    }

    container.innerHTML = footerHTML;
    ttRenderSocialLinks(document.getElementById('tt-footer-social'), 'icon');
    if (window.lucide) lucide.createIcons();
    initFooterNewsletter();
}

// --- Social & contact links (used in the footer and on the Home page) ---
// Fill in the empty URLs with Tech Turf's real accounts. Entries with an empty
// href are hidden, except `alwaysShow` ones, which show as a non-clickable icon
// until a link is added.
const TT_SOCIAL_LINKS = [
    { id: 'instagram', label: 'Instagram', href: 'https://www.instagram.com/tech.turf_official/', alwaysShow: true },
    { id: 'youtube', label: 'YouTube', href: 'https://www.youtube.com/@TechTurfOfficial', alwaysShow: true },
    { id: 'linkedin', label: 'LinkedIn', href: 'https://www.linkedin.com/company/tech-turf-official/', alwaysShow: true },
    { id: 'x', label: 'X (Twitter)', href: '' },
    { id: 'whatsapp', label: 'WhatsApp', href: 'https://wa.me/919790683764' },
    { id: 'email', label: 'Email', href: 'mailto:techturfofficial12helpout123@gmail.com' },
    { id: 'phone', label: 'Call', href: 'tel:+919790683764' }
];
window.TT_SOCIAL_LINKS = TT_SOCIAL_LINKS;

// Simple outline icons (24x24, stroke) in the same style as Lucide, which no longer ships brand icons.
const TT_SOCIAL_ICONS = {
    instagram: '<rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none"/>',
    linkedin: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M8 10v7M8 7v.01M12 17v-4a2 2 0 0 1 4 0v4M12 10v7"/>',
    youtube: '<rect x="2.5" y="5" width="19" height="14" rx="4"/><path d="M10 9l5 3-5 3z" fill="currentColor"/>',
    x: '<path d="M4 4l16 16M20 4L4 20"/>',
    whatsapp: '<path d="M4 20l1.3-3.9A8 8 0 1 1 8 19z"/><path d="M9 9.5c0 3 2.5 5.5 5.5 5.5l1-1.5-2-1-1 .8a4 4 0 0 1-2-2l.8-1-1-2z" fill="currentColor" stroke="none"/>',
    email: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',
    phone: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/>'
};

const ttSocialBoxes = new Map(); // container -> variant, so edited links can be drawn again
function ttRenderSocialLinks(container, variant = 'icon') {
    if (!container) return;
    ttSocialBoxes.set(container, variant);
    const links = TT_SOCIAL_LINKS.filter(l => l.href || l.alwaysShow);
    container.innerHTML = links.map(l => {
        const external = /^https?:/.test(l.href);
        const svg = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${TT_SOCIAL_ICONS[l.id] || ''}</svg>`;
        if (!l.href) {
            // No account link yet: show the icon, but not as a clickable link.
            return `<span class="tt-social tt-social--${variant}" role="img" aria-label="${l.label} (coming soon)" title="${l.label}: coming soon" style="cursor:default">${svg}${variant === 'pill' ? `<span>${l.label}</span>` : ''}</span>`;
        }
        return `<a href="${l.href}" class="tt-social tt-social--${variant}" aria-label="${l.label}" title="${l.label}"${external ? ' target="_blank" rel="noopener noreferrer"' : ''}>${svg}${variant === 'pill' ? `<span>${l.label}</span>` : ''}</a>`;
    }).join('');
}
window.ttRenderSocialLinks = ttRenderSocialLinks;

// Footer newsletter signup -> POST /newsletter/subscribe (stored in newsletter_subscribers)
function initFooterNewsletter() {
    const form = document.getElementById('tt-newsletter-form');
    if (!form) return;
    const input = form.querySelector('input[type="email"]');
    const button = form.querySelector('button[type="submit"]');
    const buttonHTML = button.innerHTML;

    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (!form.reportValidity()) return;
        if (form.querySelector('[name="website"]').value) { form.reset(); return; } // honeypot

        button.disabled = true;
        button.textContent = 'Subscribing…';
        try {
            const response = await fetch(`${window.API_BASE_URL}/newsletter/subscribe`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ email: input.value.trim(), website: form.querySelector('[name="website"]').value, preferences: { newsletter: true, source: window.location.pathname } })
            });
            const data = await response.json().catch(() => ({}));
            if (!response.ok) throw new Error(data.message || 'Subscription failed. Please try again.');
            form.reset();
            window.showMessage('success', "You're subscribed! Thanks for joining the Tech Turf newsletter.");
        } catch (err) {
            window.showMessage('error', err instanceof TypeError ? 'Could not reach the server. Please try again in a moment.' : err.message);
        } finally {
            button.disabled = false;
            button.innerHTML = buttonHTML;
            if (window.lucide) lucide.createIcons();
        }
    });
}

// --- Floating WhatsApp chat button (number from TT_SOCIAL_LINKS) ---
// Email links: a plain mailto: only works when the visitor has a mail app set up, which many
// Windows PCs and phones without a configured client do not. Clicking any mailto link shows a
// small menu instead: Gmail, Outlook, the device's mail app, or copy the address.
function ttInitEmailMenu() {
    if (window.__ttEmailMenu) return;
    window.__ttEmailMenu = true;
    let menu = null, opener = null;
    const ICON = {
        gmail: '<path d="M4 6h16v12H4z"/><path d="M4 7l8 6 8-6"/>',
        outlook: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="12" r="2.6"/><path d="M14 9h4M14 12h4M14 15h4"/>',
        app: '<rect x="5" y="2.5" width="14" height="19" rx="2.5"/><path d="M10 18.5h4"/>',
        copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a1 1 0 0 1 1-1h9"/>'
    };
    const svg = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
    const esc = v => String(v).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

    const close = (focusBack) => {
        if (!menu) return;
        menu.remove(); menu = null;
        if (focusBack && opener) opener.focus();
        opener = null;
    };

    const open = (link) => {
        const raw = link.getAttribute('href');
        const [addrPart, query = ''] = raw.replace(/^mailto:/i, '').split('?');
        const to = decodeURIComponent(addrPart);
        const params = new URLSearchParams(query);
        const su = params.get('subject') || '', body = params.get('body') || '';
        const gmail = 'https://mail.google.com/mail/?view=cm&fs=1&to=' + encodeURIComponent(to)
            + (su ? '&su=' + encodeURIComponent(su) : '') + (body ? '&body=' + encodeURIComponent(body) : '');
        const outlook = 'https://outlook.live.com/mail/0/deeplink/compose?to=' + encodeURIComponent(to)
            + (su ? '&subject=' + encodeURIComponent(su) : '') + (body ? '&body=' + encodeURIComponent(body) : '');

        close();
        opener = link;
        menu = document.createElement('div');
        menu.className = 'tt-mailmenu';
        menu.setAttribute('role', 'menu');
        menu.setAttribute('aria-label', 'Email ' + to);
        menu.innerHTML = `
            <div class="tt-mailmenu-addr"><b>Email us</b>${esc(to)}</div>
            <a role="menuitem" href="${esc(gmail)}" target="_blank" rel="noopener noreferrer">${svg(ICON.gmail)}Open in Gmail</a>
            <a role="menuitem" href="${esc(outlook)}" target="_blank" rel="noopener noreferrer">${svg(ICON.outlook)}Open in Outlook</a>
            <a role="menuitem" href="${esc(raw)}" data-tt-mail-native>${svg(ICON.app)}Use my mail app</a>
            <button type="button" role="menuitem" data-tt-mail-copy>${svg(ICON.copy)}<span>Copy email address</span></button>`;
        document.body.appendChild(menu);

        // Place it next to the link, kept inside the screen.
        const r = link.getBoundingClientRect(), m = menu.getBoundingClientRect(), pad = 12;
        let top = r.bottom + 8;
        if (top + m.height > innerHeight - pad) top = Math.max(pad, r.top - m.height - 8);
        let left = Math.min(Math.max(pad, r.left), innerWidth - m.width - pad);
        menu.style.top = top + 'px';
        menu.style.left = left + 'px';

        menu.querySelector('[data-tt-mail-copy]').addEventListener('click', async (e) => {
            const label = e.currentTarget.querySelector('span');
            try {
                await navigator.clipboard.writeText(to);
            } catch {
                const t = document.createElement('textarea');
                t.value = to; t.setAttribute('readonly', ''); t.style.position = 'fixed'; t.style.opacity = '0';
                document.body.appendChild(t); t.select();
                try { document.execCommand('copy'); } catch { /* ignore */ }
                t.remove();
            }
            label.textContent = 'Copied!';
            setTimeout(() => close(false), 900);
        });
        menu.querySelectorAll('a').forEach(a => a.addEventListener('click', () => setTimeout(() => close(false), 0)));
        menu.querySelector('a').focus();
    };

    document.addEventListener('click', (e) => {
        if (menu && e.target.closest('.tt-mailmenu')) return;
        const link = e.target.closest('a[href^="mailto:" i]');
        if (link && !link.hasAttribute('data-tt-mail-native') && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
            e.preventDefault();
            if (opener === link) { close(true); return; }
            open(link);
            return;
        }
        close(false);
    }, true);
    document.addEventListener('keydown', (e) => {
        if (!menu) return;
        if (e.key === 'Escape') { e.preventDefault(); close(true); return; }
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            const items = [...menu.querySelectorAll('[role="menuitem"]')];
            const i = items.indexOf(document.activeElement);
            const next = e.key === 'ArrowDown' ? (i + 1) % items.length : (i - 1 + items.length) % items.length;
            e.preventDefault(); items[next].focus();
        }
    });
    window.addEventListener('scroll', () => close(false), { passive: true });
    window.addEventListener('resize', () => close(false));
}
window.ttInitEmailMenu = ttInitEmailMenu;

function initWhatsAppButton() {
    const wa = TT_SOCIAL_LINKS.find(l => l.id === 'whatsapp');
    if (!wa || !wa.href || document.getElementById('tt-whatsapp')) return;
    const text = encodeURIComponent('Hi Tech Turf! I have a question.');
    const a = document.createElement('a');
    a.id = 'tt-whatsapp';
    a.href = wa.href + (wa.href.includes('?') ? '&' : '?') + 'text=' + text;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.setAttribute('aria-label', 'Chat with Tech Turf on WhatsApp');
    a.innerHTML = '<svg viewBox="0 0 32 32" aria-hidden="true" fill="currentColor"><path d="M16.04 3C8.86 3 3.03 8.82 3.03 16c0 2.29.6 4.53 1.74 6.5L3 29l6.68-1.75A12.96 12.96 0 0 0 16.04 29C23.2 29 29 23.18 29 16S23.2 3 16.04 3zm0 23.62c-1.98 0-3.92-.53-5.61-1.54l-.4-.24-3.96 1.04 1.06-3.86-.26-.4A10.6 10.6 0 0 1 5.4 16c0-5.87 4.77-10.64 10.64-10.64S26.66 10.13 26.66 16 21.9 26.62 16.04 26.62zm5.83-7.96c-.32-.16-1.89-.93-2.18-1.04-.29-.1-.5-.16-.72.16-.21.32-.82 1.04-1.01 1.25-.19.21-.37.24-.69.08-.32-.16-1.35-.5-2.57-1.59-.95-.85-1.59-1.9-1.78-2.22-.19-.32-.02-.49.14-.65.14-.14.32-.37.48-.56.16-.19.21-.32.32-.53.1-.21.05-.4-.03-.56-.08-.16-.72-1.73-.98-2.37-.26-.62-.52-.54-.72-.55h-.61c-.21 0-.56.08-.85.4-.29.32-1.12 1.09-1.12 2.66s1.14 3.09 1.3 3.3c.16.21 2.25 3.43 5.44 4.81.76.33 1.35.52 1.82.67.76.24 1.46.21 2.01.13.61-.09 1.89-.77 2.15-1.52.27-.75.27-1.39.19-1.52-.08-.13-.29-.21-.61-.37z"/></svg><span class="tt-wa-tip">Chat on WhatsApp</span>';
    document.body.appendChild(a);
}

/**
 * --- 5. ADVANCED UI EFFECTS ---
 */

// NEW: Initialize Custom Cursor
function initCustomCursor() {
    const cursor = document.createElement('div');
    cursor.id = 'custom-cursor';
    document.body.appendChild(cursor);

    document.addEventListener('mousemove', (e) => {
        cursor.style.left = `${e.clientX}px`;
        cursor.style.top = `${e.clientY}px`;
        layoutMouseX = (e.clientX - windowHalfX) * 0.001;
        layoutMouseY = (e.clientY - windowHalfY) * 0.001;
    });

    const hoverElements = document.querySelectorAll('a, button, .cursor-hover');
    hoverElements.forEach(el => {
        el.addEventListener('mouseenter', () => cursor.classList.add('hovered'));
        el.addEventListener('mouseleave', () => cursor.classList.remove('hovered'));
    });
}

function handle3DTilt() {
    const tiltElements = document.querySelectorAll('.tilt-3d');
    if (tiltElements.length === 0) return;

    document.addEventListener('mousemove', (e) => {
        tiltElements.forEach(el => {
            const rect = el.getBoundingClientRect();
            const centerX = rect.left + rect.width / 2;
            const centerY = rect.top + rect.height / 2;
            const maxTilt = 5;
            const x = (e.clientX - centerX) / (rect.width / 2);
            const y = (e.clientY - centerY) / (rect.height / 2);

            const rotateX = -y * maxTilt;
            const rotateY = x * maxTilt;

            el.style.transform = `perspective(1000px) rotateX(${rotateX}deg) rotateY(${rotateY}deg)`;
        });
    });

    tiltElements.forEach(el => {
        el.addEventListener('mouseleave', () => {
            el.style.transform = 'perspective(1000px) rotateX(0deg) rotateY(0deg)';
        });
    });
}

function handleMagneticButtons() {
    const magneticButtons = document.querySelectorAll('.magnetic-btn');
    if (magneticButtons.length === 0) return;

    magneticButtons.forEach(btn => {
        btn.addEventListener('mousemove', (e) => {
            const rect = btn.getBoundingClientRect();
            const x = e.clientX - rect.left;
            const y = e.clientY - rect.top;
            const middleX = rect.width / 2;
            const middleY = rect.height / 2;
            const offsetX = ((x - middleX) / middleX) * 15;
            const offsetY = ((y - middleY) / middleY) * 15;

            btn.style.transform = `translate(${offsetX}px, ${offsetY}px)`;
        });

        btn.addEventListener('mouseleave', () => {
            btn.style.transform = `translate(0, 0)`;
        });
    });
}

function handleSpotlight() {
    const groups = document.querySelectorAll('.spotlight-group');
    groups.forEach(group => {
        group.addEventListener('mousemove', (e) => {
            const rect = group.getBoundingClientRect();
            const x = e.clientX - rect.left;
            const y = e.clientY - rect.top;
            group.style.setProperty('--mouse-x', `${x}px`);
            group.style.setProperty('--mouse-y', `${y}px`);
        });
    });
}

// --- Scroll effects ---
// Blocks with .reveal-hidden fade in once as they come into view. An IntersectionObserver
// watches them, so scrolling no longer measures every block on every scroll event (which
// forced the browser to recalculate layout mid-scroll and caused stutter).
let lastScrollTop = 0;
let revealObserver = null;
let scrollTicking = false;

function observeReveals() {
    const pending = document.querySelectorAll('.reveal-hidden:not(.reveal-active):not([data-tt-reveal])');
    if (!pending.length) return;
    if (!('IntersectionObserver' in window)) {
        pending.forEach((el) => el.classList.add('reveal-active'));
        return;
    }
    if (!revealObserver) {
        revealObserver = new IntersectionObserver((entries) => {
            entries.forEach((entry) => {
                if (entry.isIntersecting) {
                    entry.target.classList.add('reveal-active');
                    revealObserver.unobserve(entry.target);
                }
            });
        // The huge top margin counts everything above the screen as "in view", so blocks that
        // were jumped past (a jump link, End key) are revealed too, not left invisible.
        }, { rootMargin: '100000px 0px -50px 0px' });
    }
    pending.forEach((el) => {
        el.setAttribute('data-tt-reveal', '');
        revealObserver.observe(el);
    });
}

let indicatorHidden = null;
function updateScrollUi() {
    const y = window.scrollY;

    // Hide the scroll hint once the visitor has started scrolling.
    const indicator = document.querySelector('.scroll-indicator');
    if (indicator && indicatorHidden !== (y > 100)) {
        indicatorHidden = y > 100;
        indicator.style.opacity = indicatorHidden ? '0' : '0.6';
        indicator.style.transform = indicatorHidden ? 'translate(-50%, 20px)' : 'translate(-50%, 0)';
        indicator.style.pointerEvents = indicatorHidden ? 'none' : 'all';
    }

    // Header: hide on scroll down, show on scroll up (never while the mobile menu is open).
    const header = document.getElementById('site-header');
    if (header) {
        if (header.classList.contains('menu-open')) {
            header.classList.remove('header-hidden');
        } else {
            // Ignore tiny movements so the header doesn't flicker on trackpads.
            if (Math.abs(y - lastScrollTop) > 6) {
                header.classList.toggle('header-hidden', y > lastScrollTop && y > 150);
                lastScrollTop = Math.max(0, y);
            }
        }
    }

    document.querySelectorAll('.parallax-layer').forEach((element) => {
        const speed = element.dataset.speed || 0.5;
        element.style.transform = `translate3d(0, ${-(y * speed)}px, 0)`;
    });
}

// Pages call this after adding content; it also runs once per frame while scrolling.
function handleScrollReveal() {
    observeReveals();
    updateScrollUi();
}
window.handleScrollReveal = handleScrollReveal;

// At most one update per frame, however many scroll events the browser sends.
function onScrollTick() {
    if (scrollTicking) return;
    scrollTicking = true;
    requestAnimationFrame(() => {
        scrollTicking = false;
        handleScrollReveal();
    });
}

// --- Fast page changes ---
// Links navigate at once (the old 300 ms fade-out delay is gone). The next page is fetched
// in the background when the pointer rests on a link, and the change between pages is a
// short cross-fade done by the browser (@view-transition in style.css).
function isPrefetchableLink(link) {
    if (!link || !link.href || link.target === '_blank' || link.hasAttribute('download')) return false;
    let url;
    try { url = new URL(link.href, location.href); } catch { return false; }
    if (url.origin !== location.origin) return false;
    if (url.pathname === location.pathname) return false;
    if (/^\/(api|admin)\//.test(url.pathname)) return false;
    return /\.html$|\/$/.test(url.pathname);
}

function initFastNavigation() {
    if (window.__ttFastNav) return;
    window.__ttFastNav = true;

    const saveData = navigator.connection && navigator.connection.saveData;
    if (saveData) return;

    // Chrome and Edge: speculation rules. Prefetch on hover; prepare the page fully once the
    // visitor presses on the link, so it shows almost instantly when they let go.
    if (HTMLScriptElement.supports && HTMLScriptElement.supports('speculationrules')) {
        const where = {
            and: [
                { href_matches: '/*' },
                { not: { href_matches: ['/api/*', '/admin/*'] } },
                { not: { selector_matches: '[target=_blank], [download], [data-no-prefetch]' } }
            ]
        };
        const rules = document.createElement('script');
        rules.type = 'speculationrules';
        rules.textContent = JSON.stringify({
            prefetch: [{ where, eagerness: 'moderate' }],
            prerender: [{ where, eagerness: 'conservative' }]
        });
        document.head.appendChild(rules);
        return;
    }

    // Other browsers: prefetch the page when the pointer rests on a link or a finger touches it.
    const done = new Set();
    const prefetch = (event) => {
        const link = event.target.closest && event.target.closest('a[href]');
        if (!isPrefetchableLink(link)) return;
        const href = new URL(link.href, location.href).href;
        if (done.has(href)) return;
        done.add(href);
        const hint = document.createElement('link');
        hint.rel = 'prefetch';
        hint.href = href;
        document.head.appendChild(hint);
    };
    document.addEventListener('pointerover', prefetch, { passive: true });
    document.addEventListener('touchstart', prefetch, { passive: true });
}

function ensureSEO() {
    if (typeof window.applySEO === 'function') {
        window.applySEO();
        return;
    }

    if (!document.querySelector('script[data-seo="true"]')) {
        const script = document.createElement('script');
        script.src = '/src/js/features/seo.js';
        script.defer = true;
        script.dataset.seo = 'true';
        script.onload = () => {
            if (typeof window.applySEO === 'function') {
                window.applySEO();
            }
        };
        document.head.appendChild(script);
    }
}

function enableLazyLoading() {
    document.querySelectorAll('img:not([loading])').forEach((img) => {
        img.setAttribute('loading', 'lazy');
    });
}

// --- 6. 3D BACKGROUND (THREE.JS) ---
// Names start with "bg" so they cannot clash with a page script's own scene/camera (a SyntaxError).
let bgScene, bgCamera, bgRenderer;
let earthMesh, cloudMesh, starMesh;
let windowHalfX = window.innerWidth / 2;
let windowHalfY = window.innerHeight / 2;
let layoutMouseX = 0, layoutMouseY = 0;
let bgTargetX = 0, bgTargetY = 0;

function initThreeJS() {
    const container = document.getElementById('three-container');
    if (!container || !window.THREE) return;

    bgScene = new THREE.Scene();
    bgCamera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.01, 1000);
    bgCamera.position.z = 1.5; // Zoomed in to see details
    window.camera = bgCamera; // Expose for scrollytelling

    bgRenderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    bgRenderer.setPixelRatio(window.devicePixelRatio);
    bgRenderer.setSize(window.innerWidth, window.innerHeight);
    // bgRenderer.setClearColor(0x000000, 1); // Dark background
    container.appendChild(bgRenderer.domElement);

    // --- LIGHTS ---
    const ambientLight = new THREE.AmbientLight(0x333333);
    bgScene.add(ambientLight);

    const sunLight = new THREE.DirectionalLight(0xffffff, 1);
    sunLight.position.set(5, 3, 5);
    bgScene.add(sunLight);

    // --- TEXTURE LOADER ---
    const loader = new THREE.TextureLoader();
    // Using standard high-res earth textures
    // Using standard high-res earth textures from reliable sources
    const baseUrl = 'https://raw.githubusercontent.com/mrdoob/three.js/master/examples/textures/planets/';

    const mapIo = loader.load(baseUrl + 'earth_atmos_2048.jpg');
    const mapSpecular = loader.load(baseUrl + 'earth_specular_2048.jpg');
    const mapNormal = loader.load(baseUrl + 'earth_normal_2048.jpg');
    const mapClouds = loader.load(baseUrl + 'earth_clouds_1024.png');

    // --- EARTH ---
    const geometry = new THREE.SphereGeometry(0.5, 64, 64); // 0.5 radius
    const material = new THREE.MeshPhongMaterial({
        map: mapIo,
        specularMap: mapSpecular,
        normalMap: mapNormal,
        specular: new THREE.Color(0x333333),
        shininess: 5
    });
    earthMesh = new THREE.Mesh(geometry, material);
    window.earthMesh = earthMesh; // Expose for scrollytelling
    bgScene.add(earthMesh);

    // --- CLOUDS ---
    const cloudGeometry = new THREE.SphereGeometry(0.505, 64, 64);
    const cloudMaterial = new THREE.MeshPhongMaterial({
        map: mapClouds,
        transparent: true,
        opacity: 0.8,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide
    });
    cloudMesh = new THREE.Mesh(cloudGeometry, cloudMaterial);
    bgScene.add(cloudMesh);

    // --- STARS BACKGROUND ---
    const starGeo = new THREE.BufferGeometry();
    const starCount = 2000;
    const starPos = [];
    for (let i = 0; i < starCount; i++) {
        const x = (Math.random() - 0.5) * 100;
        const y = (Math.random() - 0.5) * 100;
        const z = (Math.random() - 0.5) * 100; // Far background
        starPos.push(x, y, z);
    }
    starGeo.setAttribute('position', new THREE.Float32BufferAttribute(starPos, 3));
    const starMat = new THREE.PointsMaterial({ color: 0xffffff, size: 0.05 });
    starMesh = new THREE.Points(starGeo, starMat);
    bgScene.add(starMesh);

    window.addEventListener('resize', onLayoutWindowResize, false);
    // REMOVED: Cursor-dependent mousemove listener for 3D Earth
    // document.addEventListener('mousemove', onDocumentMouseMove, false);
    animateLayout3D();
}

function onLayoutWindowResize() {
    if (!bgCamera || !bgRenderer) return;
    windowHalfX = window.innerWidth / 2;
    windowHalfY = window.innerHeight / 2;
    bgCamera.aspect = window.innerWidth / window.innerHeight;
    bgCamera.updateProjectionMatrix();
    bgRenderer.setSize(window.innerWidth, window.innerHeight);
}

function animateLayout3D() {
    requestAnimationFrame(animateLayout3D);

    // Autonomous rotation based on time, NO mouse dependency
    const time = performance.now() * 0.0005;
    
    earthMesh.rotation.y = time * 0.1;
    cloudMesh.rotation.y = time * 0.12;

    // Subtle floating tilt
    bgScene.rotation.x = Math.sin(time) * 0.05;
    bgScene.rotation.z = Math.cos(time * 0.5) * 0.05;

    bgRenderer.render(bgScene, bgCamera);
}

// --- 6b. WAVES BACKGROUND (WebGL shader, /src/js/effects/waves-shader.js) ---
function wavesPaletteForPage() {
    const file = (window.location.pathname.split('/').pop() || 'index.html').toLowerCase();
    if (file === 'quinta.html') return 'quinta';
    if (file === 'trend-hive.html') return 'trendhive';
    return document.body.getAttribute('data-waves') || 'techturf';
}

// A still CSS version of each palette (same colour stops as the shader, bottom to top). It shows
// at once on a new page, before the animated canvas has drawn its first frame.
const WAVES_PLACEHOLDER = {
    techturf: ['#C9561A', '#021D79', '#020617', '#020408'],
    unifyai: ['#C9561A', '#021D79', '#020617', '#020408'],
    trendhive: ['#C9561A', '#4A1A6E', '#0D0517', '#020408'],
    quinta: ['#0995F4', '#003A55', '#020C16', '#020408']
};

function initWavesBackground() {
    if (document.getElementById('tt-waves-bg')) return;
    const stops = WAVES_PLACEHOLDER[wavesPaletteForPage()] || WAVES_PLACEHOLDER.techturf;
    const host = document.createElement('div');
    host.id = 'tt-waves-bg';
    host.setAttribute('aria-hidden', 'true');
    // z-index -1: behind all page content, above the root background colour.
    // - height 100lvh (largest viewport): on phones the address bar slides in/out while scrolling;
    //   sizing to the large viewport keeps the canvas from being resized (and re-allocated) mid-scroll.
    // - translateZ(0) + will-change: give the canvas its own GPU layer so scrolling content and the
    //   animation don't fight over the same tiles (the cause of blocky patches on some phones).
    host.style.cssText = 'position:fixed;top:0;left:0;width:100%;height:100vh;height:100lvh;z-index:-1;' +
        'pointer-events:none;transform:translateZ(0);will-change:transform;contain:strict;' +
        `background:linear-gradient(to top, ${stops[0]} 0%, ${stops[1]} 25%, ${stops[2]} 50%, ${stops[3]} 75%);`;
    document.body.prepend(host);

    const mount = () => window.TTWavesBackground &&
        window.TTWavesBackground.mount(host, { palette: wavesPaletteForPage() });

    if (window.TTWavesBackground) { mount(); return; }
    const script = document.createElement('script');
    script.src = '/src/js/effects/waves-shader.js';
    script.onload = mount;
    document.head.appendChild(script);
}

// --- 7. CONTENT PROTECTION ---
function initContentProtection() {
    // Disable context menu (Right Click) - but allow on input fields
    document.addEventListener('contextmenu', (e) => {
        // Allow right-click on input fields for paste, etc.
        if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') {
            return;
        }
        e.preventDefault();
        showMessage('error', 'Content copying is restricted.');
    });

    // Disable specific keyboard shortcuts (but allow essential ones)
    document.addEventListener('keydown', (e) => {
        // ALWAYS allow F5, Ctrl+R (Refresh), Ctrl+Shift+R (Hard Refresh)
        if (e.key === 'F5' ||
            (e.ctrlKey && e.key === 'r') ||
            (e.ctrlKey && e.key === 'R') ||
            (e.ctrlKey && e.shiftKey && e.key === 'R')) {
            return; // Allow refresh
        }

        // Allow Ctrl+A (Select All) in input fields
        if (e.ctrlKey && (e.key === 'a' || e.key === 'A') &&
            (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) {
            return;
        }

        // Block copy, view source, save, print
        if (
            e.ctrlKey &&
            (e.key === 'c' || e.key === 'C' || e.key === 'u' || e.key === 'U' ||
                e.key === 's' || e.key === 'S' || e.key === 'p' || e.key === 'P')
        ) {
            e.preventDefault();
            showMessage('error', 'Keyboard shortcuts are restricted.');
            return;
        }

        // Optionally block F12 and DevTools (commented out to not annoy developers)
        // if (e.key === 'F12' || (e.ctrlKey && e.shiftKey && e.key === 'I')) {
        //     e.preventDefault();
        // }
    });

    // Disable Dragging of images/content
    document.addEventListener('dragstart', (e) => {
        if (e.target.tagName === 'IMG' || e.target.tagName === 'A') {
            e.preventDefault();
        }
    });
}

// --- INIT ---
document.addEventListener('DOMContentLoaded', () => {
    const authRoute = isAuthRoute();

    buildSiteChrome();

    updateCartDisplay();
    updateWishlistDisplay();
    hydrateCartFromServer();
    hydrateWishlistFromServer();
    hydrateCompareFromServer();

    // Initialize scroll reveal on all pages
    handleScrollReveal();
    window.addEventListener('scroll', onScrollTick, { passive: true });

    // Animated brand "waves" background on every public page. It replaces the old
    // Three.js Earth, whose container is hidden by CSS (#three-container display:none)
    // but which still downloaded textures and rendered every frame.
    if (!authRoute && document.body.getAttribute('data-waves') !== 'off') {
        initWavesBackground();
    }

    initFastNavigation();
    initContentProtection(); // Enable content protection
    if (!authRoute) {
        initWhatsAppButton();
        ttInitEmailMenu();
    }
    ensureSEO();
    enableLazyLoading();

    if (window.lucide) lucide.createIcons();
});

// --- 8. TEXT, IMAGES AND LINKS EDITED BY STAFF ---
// Staff change page text in the Workspace (Website Manager > Page text). The pages keep their
// original text; the changes come from GET /api/page-text/<page> as { kind, from, to } and are
// swapped in here, also in cards that a page's own script adds later. The last known changes are
// kept in localStorage, so a returning visitor sees the new text from the first frame.
// Values are only ever set as plain text or as checked addresses, never as HTML.
(function ttPageText() {
    const file = (location.pathname.split('/').pop() || 'index').replace(/\.html$/, '');
    const page = file === 'about' ? 'site' : file; // About Us has its own editor; it still gets the header and footer
    const cacheKey = (name) => `tt_page_text:${name}`;
    const SKIP = 'script,style,noscript,template,textarea,svg,title,[contenteditable]';
    const CHROME = '#header-container,#footer-container';
    const isSafe = (v) => /^(https?:\/\/|\/(?!\/)|#|mailto:|tel:)/i.test(v);
    const collapse = (v) => v.replace(/\s+/g, ' ').trim();
    const withOrigin = (v) => (v.startsWith('/uploads/') ? new URL(window.API_BASE_URL, location.href).origin + v : v);

    let edits = { page: new Map(), site: new Map() }; // 'kind|from' -> to
    let observer = null;
    const shownText = new WeakMap();  // text node -> { orig, shown }
    const shownAttr = new WeakMap();  // element   -> { orig, shown } (src of an image, href of a link)

    // Contact links: `used` is every address a link has had on this page, newest last.
    const social = new Map(TT_SOCIAL_LINKS.map((l) => [l.id, { link: l, orig: l.href, used: [l.href].filter(Boolean) }]));
    const asText = (href) => {
        if (/^mailto:/i.test(href)) return href.slice(7).split('?')[0];
        if (/^tel:/i.test(href)) return href.slice(4).replace(/^(\+91)(\d{5})(\d{5})$/, '$1 $2 $3');
        return '';
    };
    const swapContactText = (text) => {
        for (const { link, used } of social.values()) {
            const now = asText(link.href);
            if (!now) continue;
            for (const old of used) {
                const before = asText(old);
                if (before && before !== now && text.includes(before)) text = text.split(before).join(now);
            }
        }
        return text;
    };
    const swapContactLink = (href) => {
        for (const { link, used } of social.values()) {
            if (!link.href) continue;
            for (const old of used) {
                if (old === link.href) continue;
                if (href === old) return link.href;
                if (href.startsWith(`${old}?`)) return link.href + (link.href.includes('?') ? '&' : '?') + href.slice(old.length + 1);
            }
        }
        return href;
    };

    const editFor = (kind, from, el) => (el.closest(CHROME) ? edits.site : edits.page).get(`${kind}|${from}`);

    function fixText(node) {
        const parent = node.parentElement;
        if (!parent || !node.data.trim() || parent.closest(SKIP)) return;
        const known = shownText.get(node);
        const orig = known && known.shown === node.data ? known.orig : node.data;
        const to = editFor('text', collapse(orig), parent);
        const next = to === undefined ? swapContactText(orig) : orig.match(/^\s*/)[0] + to + orig.match(/\s*$/)[0];
        if (next === node.data) return;
        shownText.set(node, { orig, shown: next });
        node.data = next;
    }

    function fixAddress(el) {
        const name = el.tagName === 'IMG' ? 'src' : 'href';
        const now = el.getAttribute(name);
        if (!now) return;
        const known = shownAttr.get(el);
        const orig = known && known.shown === now ? known.orig : now;
        const to = editFor(name === 'src' ? 'image' : 'link', orig, el);
        const next = to !== undefined && isSafe(to) ? withOrigin(to) : (name === 'href' ? swapContactLink(orig) : orig);
        if (next === now) return;
        shownAttr.set(el, { orig, shown: next });
        el.setAttribute(name, next);
    }

    function scan(node) {
        if (node.nodeType === 3) { fixText(node); return; }
        if (node.nodeType !== 1 || node.matches('script,style')) return;
        if (node.matches('img,a')) fixAddress(node);
        node.querySelectorAll('img,a').forEach(fixAddress);
        const texts = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
        const list = [];
        while (texts.nextNode()) list.push(texts.currentNode);
        list.forEach(fixText);
    }

    function applySocial() {
        let changed = false;
        for (const [id, entry] of social) {
            const to = edits.site.get(`social|${id}`);
            const next = to === undefined || (to && !isSafe(to)) ? entry.orig : to;
            if (next === entry.link.href) continue;
            entry.link.href = next;
            entry.used = entry.used.filter((v) => v !== next).concat(next || []);
            changed = true;
        }
        if (!changed) return;
        ttSocialBoxes.forEach((variant, box) => { if (box.isConnected) ttRenderSocialLinks(box, variant); });
        if (document.readyState === 'complete' || document.getElementById('tt-whatsapp')) {
            document.getElementById('tt-whatsapp')?.remove();
            if (!isAuthRoute()) initWhatsAppButton();
        }
    }

    function apply(next) {
        const asMap = (items) => new Map((Array.isArray(items) ? items : []).map((e) => [`${e.kind}|${e.from}`, String(e.to)]));
        edits = { page: asMap(next.page), site: asMap(next.site) };
        applySocial();
        // Pages without changes (most of them) don't need watching at all.
        if (!observer && !edits.page.size && !edits.site.size) return;
        scan(document.documentElement);
        if (observer) return;
        observer = new MutationObserver((list) => {
            for (const m of list) {
                if (m.type === 'characterData') fixText(m.target);
                else if (m.type === 'attributes') { if (m.target.matches('img,a')) fixAddress(m.target); }
                else m.addedNodes.forEach(scan);
            }
        });
        observer.observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['src', 'href'] });
    }

    const readCache = (name) => { try { return JSON.parse(localStorage.getItem(cacheKey(name))) || []; } catch { return []; } };
    const writeCache = (name, items) => {
        try {
            if (items.length) localStorage.setItem(cacheKey(name), JSON.stringify(items));
            else localStorage.removeItem(cacheKey(name));
        } catch { /* storage is full or blocked: the text just arrives a moment later */ }
    };

    const cached = { page: page === 'site' ? [] : readCache(page), site: readCache('site') };
    apply(cached);
    fetch(`${window.API_BASE_URL}/page-text/${encodeURIComponent(page)}`)
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
            if (!data || !Array.isArray(data.page) || !Array.isArray(data.site)) return;
            const fresh = { page: page === 'site' ? [] : data.page, site: data.site };
            if (JSON.stringify(fresh) === JSON.stringify(cached)) return;
            if (page !== 'site') writeCache(page, fresh.page);
            writeCache('site', fresh.site);
            apply(fresh);
        })
        .catch(() => { /* the server can't be reached: keep what is on the page */ });
})();

// Build the header and footer as soon as this (deferred) script runs rather than waiting for
// DOMContentLoaded, so they are part of the page's very first frame. Together with
// blocking="render" on the script tag, a new page never appears without its header.
// Kept at the end of the file so everything the header uses is already defined.
let ttSiteChromeBuilt = false;
function buildSiteChrome() {
    if (ttSiteChromeBuilt || isAuthRoute()) return;
    ttSiteChromeBuilt = true;
    generateHeader();
    generateFooter();
}
if (document.readyState !== 'loading') buildSiteChrome();
