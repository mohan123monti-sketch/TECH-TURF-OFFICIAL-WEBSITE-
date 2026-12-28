/**
 * API test for the whole backend.
 *
 *   npm run script:test:api        (from backend/)
 *
 * Copies the site to a temporary folder and starts it there with an empty database, no email
 * account and its own keys, so the real database, uploads, pages and inbox are never touched.
 * Writes backend/api-test-report.md and exits with code 1 when a check fails.
 */
import { spawn } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import net from 'net';
import os from 'os';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';

const BACKEND = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const ROOT = path.resolve(BACKEND, '..');
const REPORT = path.join(BACKEND, 'api-test-report.md');

// ---------- Temporary copy of the site ----------
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'tt-api-test-'));
const copyBackend = path.join(work, 'backend');
const modulesLink = path.join(copyBackend, 'node_modules');

function makeCopy() {
    const skip = new Set(['node_modules', '.env', 'backups', 'uploads', '.git']);
    const filter = (src) => !skip.has(path.basename(src)) && !/\.(sqlite|sqlite-\w+|mp4)$/i.test(src);
    fs.cpSync(BACKEND, copyBackend, { recursive: true, filter });
    fs.cpSync(path.join(ROOT, 'frontend'), path.join(work, 'frontend'), { recursive: true, filter });
    fs.symlinkSync(path.join(BACKEND, 'node_modules'), modulesLink, 'junction');
}

function removeCopy() {
    try { fs.rmdirSync(modulesLink); } catch { try { fs.unlinkSync(modulesLink); } catch { /* already gone */ } }
    if (fs.existsSync(modulesLink)) return console.warn(`Left the temporary folder in place: ${work}`);
    fs.rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}

// ---------- Servers ----------
const ADMIN = { email: 'api-test-admin@example.test', password: `Aa1-${crypto.randomBytes(12).toString('hex')}` };
const PASSWORD = `Bb2-${crypto.randomBytes(8).toString('hex')}`;
const WORKSPACE_KEY = crypto.randomBytes(32).toString('hex');
const servers = [];

const freePort = () => new Promise((resolve) => {
    const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); });
});

async function startServer(name, extra = {}) {
    const port = await freePort();
    const env = {
        ...process.env,
        PORT: String(port), NODE_ENV: 'development', VERCEL: '', NOW_BUILD: '', SERVE_FRONTEND: '',
        DATABASE_URL: `./database/${name}.sqlite`, JWT_SECRET: crypto.randomBytes(48).toString('hex'),
        ADMIN_EMAIL: ADMIN.email, ADMIN_PASSWORD: ADMIN.password, WORKSPACE_API_KEY: WORKSPACE_KEY,
        EMAIL_USER: '', EMAIL_PASS: '', SMTP_HOST: '', GOOGLE_CLIENT_ID: '', CORS_ORIGIN: 'https://shop.example.test',
        ALLOW_SYSTEM_COMMANDS: 'false', BACKUP_DIR: path.join(work, 'backups'),
        TRUST_PROXY: 'true', // lets each request come from its own address, so rate limits don't get in the way
        pm_id: undefined, // set when this test itself runs under PM2
        ...extra
    };
    const child = spawn(process.execPath, ['server.js'], { cwd: copyBackend, env, stdio: ['ignore', 'pipe', 'pipe'] });
    const server = { base: `http://127.0.0.1:${port}`, log: '', child, exited: null };
    child.stdout.on('data', (d) => { server.log += d; });
    child.stderr.on('data', (d) => { server.log += d; });
    child.on('exit', (code) => { server.exited = code ?? -1; });
    servers.push(server);
    for (let i = 0; i < 150 && server.exited === null; i++) {
        try { if ((await fetch(`${server.base}/health`)).ok) return server; } catch { /* not up yet */ }
        await new Promise((r) => setTimeout(r, 100));
    }
    return server;
}

// ---------- Requests ----------
let main;
let ipCounter = 0;
const nextIp = () => { ipCounter += 1; return `10.${(ipCounter >> 16) & 255}.${(ipCounter >> 8) & 255}.${ipCounter & 255}`; };
const calls = [];

async function call(method, url, { token, body, headers = {}, server = main, ip, raw, form } = {}) {
    const h = { 'x-forwarded-for': ip || nextIp(), ...headers };
    if (token) h.authorization = `Bearer ${token}`;
    let payload;
    if (form) payload = form;
    else if (raw !== undefined) { payload = raw; h['content-type'] = 'application/json'; }
    else if (body !== undefined) { payload = JSON.stringify(body); h['content-type'] = 'application/json'; }
    const started = performance.now();
    let res;
    try {
        res = await fetch(server.base + url, { method, headers: h, body: payload, redirect: 'manual', signal: AbortSignal.timeout(20000) });
    } catch (error) {
        return { status: 0, data: null, text: String(error.cause?.message || error.message), headers: new Headers(), ms: 0 };
    }
    const buffer = Buffer.from(await res.arrayBuffer());
    const ms = performance.now() - started;
    const text = buffer.toString('utf8');
    let data = null;
    try { data = JSON.parse(text); } catch { /* not JSON */ }
    if (server === main) calls.push({ method, path: url.split('?')[0], status: res.status, ms, matrix: headers['x-matrix'] === '1' });
    return { status: res.status, data, text, buffer, headers: res.headers, ms };
}

// ---------- Checks ----------
const results = [];
let group = '';
const section = (name) => { group = name; console.log(`\n${name}`); };
const short = (r) => {
    const msg = r?.data?.message || r?.data?.error;
    return `${r.status}${msg ? ` "${String(msg).slice(0, 110)}"` : ''}`;
};
/** issue: { level: 'High' | 'Medium' | 'Low', title, effect } describes the problem when the check fails. */
function check(name, ok, actual = '', issue = null) {
    results.push({ group, name, ok: !!ok, actual: String(actual), issue });
    console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : `  ->  ${actual}`}`);
    return !!ok;
}
async function expect(name, wanted, request, issue = null, test = null) {
    const r = await request;
    const list = [].concat(wanted);
    let ok = list.includes(r.status);
    let note = short(r), wrongContent = false;
    if (ok && test) {
        let outcome;
        try { outcome = test(r.data, r); } catch (error) { outcome = `unexpected answer (${error.message})`; }
        if (outcome !== true) { ok = false; wrongContent = true; note = typeof outcome === 'string' ? outcome : `${r.status}, but the answer is not right`; }
    }
    check(name, ok, ok || wrongContent ? note : `expected ${list.join(' or ')}, got ${note}`, issue);
    return r;
}

// ---------- Route list, read from the code ----------
function readRoutes() {
    const code = fs.readFileSync(path.join(BACKEND, 'server.js'), 'utf8');
    const files = Object.fromEntries([...code.matchAll(/import (\w+) from '\.\/routes\/([\w-]+\.js)'/g)].map((m) => [m[1], m[2]]));
    const routes = [];
    for (const m of code.matchAll(/^app\.use\('(\/api[^']*)',(.*)\);/gm)) {
        const name = Object.keys(files).find((n) => new RegExp(`\\b${n}\\b`).test(m[2]));
        if (!name) continue;
        const src = fs.readFileSync(path.join(BACKEND, 'routes', files[name]), 'utf8');
        for (const r of src.matchAll(/^router\.(get|post|put|patch|delete)\('([^']+)'/gm)) {
            const full = (m[1] + (r[2] === '/' ? '' : r[2])).replace(/\/$/, '');
            routes.push({ method: r[1].toUpperCase(), path: full, id: `${files[name]} ${r[1]} ${r[2]}` });
        }
    }
    const seen = new Set();
    for (const route of routes) {
        const key = `${route.method} ${route.path.replace(/:\w+/g, ':x')}`;
        route.shadowed = seen.has(key); // an earlier route with the same address always answers first
        seen.add(key);
        route.re = new RegExp(`^${route.path.replace(/:\w+/g, '[^/]+')}/?$`);
    }
    return routes;
}
const routes = readRoutes();
const routeFor = (method, url) => routes.find((r) => r.method === method && r.re.test(url));

const PUBLIC = new Set([
    'POST /api/auth/register', 'POST /api/auth/login', 'GET /api/auth/google/config', 'POST /api/auth/google',
    'POST /api/auth/otp/verify-2step', 'POST /api/auth/forgot-password', 'POST /api/auth/reset-password', 'GET /api/auth/team',
    'GET /api/site/:collection', 'GET /api/page-text/:page', 'GET /api/content/:pageId',
    'GET /api/products', 'GET /api/products/:id', 'POST /api/promos/validate', 'GET /api/announcements',
    'GET /api/blog', 'GET /api/blog/:id', 'GET /api/launches', 'POST /api/forms/submit', 'GET /api/search',
    'GET /api/search/suggestions', 'POST /api/newsletter/subscribe', 'GET /api/translations/:lang',
    'GET /api/reviews/product/:productId', 'PUT /api/reviews/:id/helpful', 'POST /api/admin/analytics/events'
]);
const CUSTOMER = new Set([
    'POST /api/auth/backup-codes', 'GET /api/auth/me', 'GET /api/auth/profile', 'PUT /api/auth/profile',
    'GET /api/auth/addresses', 'POST /api/auth/addresses', 'GET /api/auth/cart', 'PUT /api/auth/cart',
    'GET /api/auth/wishlist', 'PUT /api/auth/wishlist', 'GET /api/auth/compare', 'PUT /api/auth/compare',
    'GET /api/orders/myorders', 'GET /api/orders/:id', 'POST /api/orders', 'GET /api/tickets', 'POST /api/tickets', 'POST /api/reviews'
]);
const accessKey = (r) => `${r.method} ${r.path.replace(/^\/api\/users(?=\/|$)/, '/api/auth')}`;

// ---------- The tests ----------
const today = new Date().toISOString().slice(0, 10);
const indiaDay = (n = 0) => new Date(Date.now() + 5.5 * 3600000 + n * 86400000).toISOString().slice(0, 10);
const daysFromNow = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const fileForm = (field, name, type, data = PNG) => { const f = new FormData(); f.append(field, new Blob([data], { type }), name); return f; };
const ADDRESS = { address: '1 Test Street', city: 'Coimbatore', state: 'Tamil Nadu', postalCode: '641402', phone: '9876543210' };
const login = (email, password, opts = {}) => call('POST', '/api/auth/login', { body: { email, password }, ...opts });

const CRASH = (what) => ({ level: 'Low', title: 'Bad input is answered with a server error (500) instead of a clear message', effect: what });
const GHOST = (what) => ({ level: 'Low', title: 'Changing or deleting something that does not exist reports success', effect: what });

async function run() {
    // These three don't depend on the main server or each other, so they start alongside it.
    const extra = {
        weak: startServer('weak', { NODE_ENV: 'production', JWT_SECRET: 'secret' }),
        prod: startServer('prod', { NODE_ENV: 'production', TRUST_PROXY: 'false' }),
        pm2: startServer('pm2', { ALLOW_SYSTEM_COMMANDS: 'true', pm_id: '0' }) // believes PM2 started it
    };
    main = await startServer('main');
    if (main.exited !== null) throw new Error(`The test server did not start:\n${main.log}`);

    // ----- Basics -----
    section('Server basics');
    await expect('Health check answers', 200, call('GET', '/health'), null, (d) => d.success === true);
    await expect('Unknown API address gives 404', 404, call('GET', '/api/does-not-exist'));
    await expect('Broken JSON is refused', 400, call('POST', '/api/auth/login', { raw: '{"email": ' }));
    await expect('Body over 1 MB is refused', 413, call('POST', '/api/auth/login', { body: { email: 'x'.repeat(1100000) } }));
    await expect('Security headers are sent', 200, call('GET', '/api/products'), null,
        (d, r) => r.headers.get('x-content-type-options') === 'nosniff' && r.headers.get('x-frame-options') === 'DENY' && !r.headers.get('x-powered-by'));
    await expect('Allowed website may call the API', 200, call('GET', '/api/products', { headers: { origin: 'https://shop.example.test' } }), null,
        (d, r) => r.headers.get('access-control-allow-origin') === 'https://shop.example.test');
    await expect('Unknown website is blocked (CORS)', 403, call('GET', '/api/products', { headers: { origin: 'https://evil.example' } }));
    await expect('Live updates (socket.io) connect', 200, call('GET', '/socket.io/?EIO=4&transport=polling'));

    // ----- Sign-up and sign-in -----
    section('Accounts and sign-in');
    const admin = (await expect('Super-admin signs in', 200, login(ADMIN.email, ADMIN.password), null, (d) => !!d.token && d.role === 'superadmin')).data?.token;
    if (!admin) throw new Error('Cannot continue without an admin sign-in.');
    const register = (name, email, password = PASSWORD, extra = {}) => call('POST', '/api/auth/register', { body: { name, email, password, ...extra } });
    const cust = (await expect('Customer registers', 201, register('Asha Test', 'asha@example.test'), null, (d) => !!d.token && d.role === 'user')).data;
    const other = (await register('Ravi Test', 'ravi@example.test')).data;
    const customer = cust?.token;
    await expect('Same email twice is refused', 400, register('Asha', 'ASHA@example.test'));
    await expect('Weak password is refused', 400, register('Weak', 'weak@example.test', 'password1'));
    await expect('Invalid email is refused', 400, register('Bad', 'not-an-email'));
    await expect('Sign-up cannot choose the admin role', 201, register('Sneaky', 'sneaky@example.test', PASSWORD, { role: 'superadmin' }), null, (d) => d.role === 'user');
    await expect('Wrong password is refused', 401, login('asha@example.test', 'wrong-password-1'));
    await expect('Unknown email gets the same answer as a wrong password', 401, login('nobody@example.test', 'wrong-password-1'), null,
        (d) => d.message === 'Login failed: incorrect email or password.');
    await expect('SQL injection in the sign-in form fails', 401, login("' OR 1=1 --", "' OR 1=1 --"));
    await expect('Sign-in ignores capital letters in the email', 200, login('Asha@Example.test', PASSWORD), {
        level: 'Medium', title: 'Sign-in fails when the email is typed with different capital letters',
        effect: 'A customer who registered as asha@example.test and types Asha@example.test (phones often capitalise the first letter) is told the password is wrong. Sign-up and password reset already ignore capitals.' });
    await expect('Sign-in with a non-text email is refused cleanly', [400, 401], call('POST', '/api/auth/login', { body: { email: { a: 1 }, password: 'x' } }),
        CRASH('Sign-in with an email that is not text.'));
    await expect('Google settings are readable', 200, call('GET', '/api/auth/google/config'));
    await expect('Google sign-in says it is not set up', 503, call('POST', '/api/auth/google', { body: { token: 'x' } }));
    await expect('Public team list hides emails', 200, call('GET', '/api/auth/team'), null, (d) => Array.isArray(d) && d.every((u) => !u.email && !u.password));

    const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
    const sign = (secret) => { const h = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ id: 1, role: 'superadmin', exp: 4102444800 })}`; return `${h}.${crypto.createHmac('sha256', secret).update(h).digest('base64url')}`; };
    await expect('Forged token (guessed secret) is refused', 401, call('GET', '/api/auth/me', { token: sign('secret') }));
    await expect('Unsigned token (alg none) is refused', 401, call('GET', '/api/auth/me', { token: `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ id: 1, role: 'superadmin' })}.` }));

    await expect('Forgot password: unknown email gives nothing away', 200, call('POST', '/api/auth/forgot-password', { body: { email: 'nobody@example.test' } }));
    await expect('Forgot password: known email', 200, call('POST', '/api/auth/forgot-password', { body: { email: 'ravi@example.test' } }));
    const code = (main.log.match(/code for ravi@example\.test: (\d{6})/) || [])[1];
    await expect('Wrong reset code is refused', 400, call('POST', '/api/auth/reset-password', { body: { email: 'ravi@example.test', otp: code === '111111' ? '222222' : '111111', newPassword: `${PASSWORD}x` } }));
    await expect('Right reset code changes the password', 200, call('POST', '/api/auth/reset-password', { body: { email: 'ravi@example.test', otp: code, newPassword: `${PASSWORD}x` } }));
    await expect('New password works', 200, login('ravi@example.test', `${PASSWORD}x`));
    await expect('Reset code works only once', 400, call('POST', '/api/auth/reset-password', { body: { email: 'ravi@example.test', otp: code, newPassword: `${PASSWORD}y` } }));
    await register('Lock Test', 'lock@example.test');
    for (let i = 0; i < 5; i++) await login('lock@example.test', 'wrong-password-1');
    await expect('Account locks after 5 wrong passwords', 429, login('lock@example.test', PASSWORD));
    await expect('2-step: a code without the password step is refused', 401, call('POST', '/api/auth/otp/verify-2step', { body: { email: 'asha@example.test', otp: '000000' } }));
    await expect('2-step: a normal sign-in token does not count as the password step', 401, call('POST', '/api/auth/otp/verify-2step', { body: { twoStepToken: customer, otp: '000000' } }));
    const codes = (await expect('New backup codes are created', 200, call('POST', '/api/auth/backup-codes', { token: customer }), null, (d) => d.backupCodes.length === 8)).data?.backupCodes || [];
    await expect('A backup code alone (no password) does not sign in', [400, 401, 403], call('POST', '/api/auth/otp/verify-2step', { body: { email: 'asha@example.test', backupCode: codes[0] } }), {
        level: 'Low', title: 'The second sign-in step works without the first one',
        effect: 'POST /api/auth/otp/verify-2step gives a full sign-in to anyone with an email address and one backup code (or emailed code). It never checks that the password step came first, even on accounts with 2-step off, so the "second factor" is really a replacement for the password. The risk is small today: 2-step cannot be switched on anywhere yet, and codes are random. Fix it before offering 2-step.' });

    // ----- Staff accounts -----
    const makeStaff = async (role) => {
        const email = `${role.replace('_', '-')}@example.test`;
        const r = await call('POST', '/api/admin/users/enhanced', { token: admin, body: { name: role, email, password: PASSWORD, role } });
        return { id: r.data?.id, token: (await login(email, PASSWORD)).data?.token };
    };
    const staff = {};
    for (const role of ['admin', 'content_manager', 'product_manager', 'support_agent']) staff[role] = await makeStaff(role);
    check('Staff accounts of every role can be created and sign in', Object.values(staff).every((s) => s.token));

    // ----- Who may call what -----
    section('Access control (every protected endpoint)');
    const leaksNoToken = [], leaksCustomer = [];
    let protectedCount = 0;
    for (const r of routes.filter((x) => !x.shadowed && !PUBLIC.has(accessKey(x)))) {
        protectedCount += 1;
        const url = r.path.replace(':collection', 'projects').replace(':page', 'index').replace(':tableName', 'users').replace(/:\w+/g, '999999');
        const body = r.method === 'GET' ? undefined : {};
        const headers = { 'x-matrix': '1' };
        const a = await call(r.method, url, { body, headers });
        if (a.status !== 401) leaksNoToken.push(`${r.method} ${r.path} (${a.status})`);
        if (CUSTOMER.has(accessKey(r))) continue;
        const b = await call(r.method, url, { body, headers, token: customer });
        if (b.status !== 403) leaksCustomer.push(`${r.method} ${r.path} (${b.status})`);
    }
    const open = (list) => ({ level: 'High', title: 'Endpoints open to people who should not have access', effect: list.join(', ') });
    check(`All ${protectedCount} protected endpoints refuse visitors who are not signed in`, !leaksNoToken.length, leaksNoToken.join(', '), open(leaksNoToken));
    check('All staff and admin endpoints refuse ordinary customers', !leaksCustomer.length, leaksCustomer.join(', '), open(leaksCustomer));
    const roleRules = [
        ['content_manager', { '/api/editor/pages': 200, '/api/media': 200, '/api/orders': 403, '/api/promos': 403, '/api/newsletter/subscribers': 403, '/api/users': 403, '/api/employees': 403 }],
        ['product_manager', { '/api/orders': 200, '/api/promos': 200, '/api/media': 200, '/api/editor/pages': 403, '/api/newsletter/subscribers': 403, '/api/users': 403, '/api/clients': 403 }],
        ['support_agent', { '/api/newsletter/subscribers': 200, '/api/tickets': 200, '/api/orders': 403, '/api/media': 403, '/api/editor/pages': 403, '/api/users': 403, '/api/transactions': 403 }]
    ];
    for (const [role, rules] of roleRules) {
        const wrong = [];
        for (const [url, want] of Object.entries(rules)) { const r = await call('GET', url, { token: staff[role].token }); if (r.status !== want) wrong.push(`${url} ${r.status}`); }
        check(`Role "${role}" reaches only its own areas`, !wrong.length, wrong.join(', '));
    }

    // ----- Workspace link -----
    section('Workspace link');
    const ws = { 'x-workspace-key': WORKSPACE_KEY, 'x-workspace-user': 'team@example.test', 'x-workspace-name': 'Team%20Member' };
    await expect('Right key can list orders', 200, call('GET', '/api/orders', { headers: ws }));
    await expect('Right key can edit content', 201, call('POST', '/api/launches', { headers: ws, body: { missionName: 'Workspace launch' } }));
    await expect('Wrong key is refused', 401, call('GET', '/api/orders', { headers: { 'x-workspace-key': 'wrong' } }));
    await expect('Key cannot reach user accounts', 403, call('GET', '/api/users', { headers: ws }));
    await expect('Key cannot reach system tools', 403, call('GET', '/api/system/stats', { headers: ws }));
    await expect('Key cannot reach backups', 403, call('GET', '/api/admin/system-settings/backups', { headers: ws }));
    await expect('Changes through the link are logged', 200, call('GET', '/api/admin/access-logs?action=workspace', { token: admin }), null, (d) => d.some((l) => l.resource.includes('team@example.test')));

    // ----- Profile -----
    section('Customer profile');
    await expect('Read own account', 200, call('GET', '/api/auth/me', { token: customer }), null, (d) => d.email === 'asha@example.test' && !('password' in d));
    await expect('Update profile and address', 200, call('PUT', '/api/users/profile', { token: customer, body: { fullName: 'Asha T', phone: '9876543210', addressLine1: '1 Test Street', city: 'Coimbatore', state: 'TN', pincode: '641402' } }), null, (d) => d.fullName === 'Asha T' && d.address.city === 'Coimbatore');
    await expect('Read profile', 200, call('GET', '/api/users/profile', { token: customer }), null, (d) => d.phone === '9876543210');
    await expect('Password change needs the current password', 400, call('PUT', '/api/users/profile', { token: customer, body: { fullName: 'Asha T', password: `${PASSWORD}z`, confirmPassword: `${PASSWORD}z`, currentPassword: 'wrong' } }));
    await expect('Save an address', 201, call('POST', '/api/users/addresses', { token: customer, body: { ...ADDRESS, isDefault: true } }));
    await expect('Incomplete address is refused', 400, call('POST', '/api/users/addresses', { token: customer, body: { address: 'x' } }));
    await expect('List addresses', 200, call('GET', '/api/users/addresses', { token: customer }), null, (d) => d.addresses.length === 2);
    for (const [name, key] of [['cart', 'cart'], ['wishlist', 'items'], ['compare', 'items']]) {
        await call('PUT', `/api/users/${name}`, { token: customer, body: { [key]: [{ id: 1, qty: 2 }] } });
        await expect(`Saved ${name} comes back`, 200, call('GET', `/api/users/${name}`, { token: customer }), null, (d) => d[key].length === 1 && d[key][0].qty === 2);
    }
    await expect('One customer does not see another\'s cart', 200, call('GET', '/api/users/cart', { token: other.token }), null, (d) => d.cart.length === 0);

    // ----- Products -----
    section('Products and search');
    const pm = staff.product_manager.token;
    const newProduct = async (over = {}) => (await call('POST', '/api/products', { token: pm, body: { name: 'Test Drone', description: 'A drone', price: 1000, stock: 10, category: 'Drones', ...over } })).data;
    const product = (await expect('Create a product', 201, call('POST', '/api/products', { token: pm, body: { name: 'Test Drone', description: 'A drone', price: 1000, stock: 10, category: 'Drones' } }), null, (d) => d.id && d.price === 1000)).data;
    await expect('List products', 200, call('GET', '/api/products'), null, (d) => d.some((p) => p.id === product.id));
    await expect('Read one product', 200, call('GET', `/api/products/${product.id}`));
    await expect('Unknown product gives 404', 404, call('GET', '/api/products/999999'));
    await expect('Update a product', 200, call('PUT', `/api/products/${product.id}`, { token: pm, body: { name: 'Test Drone', description: 'Better', price: 1000, stock: 10, category: 'Drones' } }), null, (d) => d.description === 'Better' && d.status === 'active');
    await expect('Product without a name or price is refused', 400, call('POST', '/api/products', { token: pm, body: { description: 'x' } }), CRASH('Creating a product without a name or price.'));
    await expect('Negative price is refused', 400, call('POST', '/api/products', { token: pm, body: { name: 'Negative', price: -500, stock: 1 } }), {
        level: 'Medium', title: 'Product price and stock are not checked', effect: 'The server accepts any price. A negative price lowers the total of everything else in the same order, and a price that is not a number counts as 0 at checkout. The admin form does not block a negative price either.' });
    await expect('Price that is not a number is refused', 400, call('POST', '/api/products', { token: pm, body: { name: 'Text price', price: 'abc', stock: 1 } }), {
        level: 'Medium', title: 'Product price and stock are not checked', effect: '' });
    await expect('Updating an unknown product gives 404', 404, call('PUT', '/api/products/999999', { token: pm, body: { name: 'x', price: 1 } }), CRASH('Updating a product that no longer exists.'));
    const hidden = await newProduct({ name: 'Hidden Secret Item' });
    await call('PUT', `/api/products/${hidden.id}`, { token: pm, body: { name: 'Hidden Secret Item', price: 5, stock: 5, category: 'Drones', status: 'inactive' } });
    const HIDDEN = { level: 'Medium', title: 'Hidden (inactive) products are still public', effect: 'The API still sends inactive products to visitors. The shop pages hide them in the browser and they cannot be ordered, but anyone who opens /api/products can read unreleased or withdrawn items and their prices.' };
    await expect('Visitors do not get hidden products in the list', 200, call('GET', '/api/products'), HIDDEN, (d) => (d.some((p) => p.id === hidden.id) ? 'the inactive product is in the public list' : true));
    await expect('Visitors do not get hidden products in search', 200, call('GET', '/api/search?q=Hidden'), HIDDEN, (d) => (d.products.length ? 'the inactive product is in the search results' : true));
    const seesHidden = (d) => d.some((p) => p.id === hidden.id);
    await expect('Customers do not get hidden products', 200, call('GET', '/api/products', { token: customer }), HIDDEN, (d) => !seesHidden(d));
    await expect('Visitors cannot open a hidden product', 404, call('GET', `/api/products/${hidden.id}`), HIDDEN);
    await expect('Product staff still see hidden products', 200, call('GET', '/api/products', { token: pm }), null, seesHidden);
    await expect('The Workspace still sees hidden products', 200, call('GET', '/api/products', { headers: ws }), null, seesHidden);
    await expect('Search filters and sorts', 200, call('GET', '/api/search?q=drone&minPrice=500&inStock=true&sort=price_asc'), null, (d) => d.products.length >= 1 && d.pagination.page === 1);
    const BRANCH = { level: 'Medium', title: 'The branch chosen for a product is not saved', effect: 'The Products page sends the branch (sub-brand), but the API drops it, so every product shows as Tech Turf.' };
    const quinta = (await expect('The branch chosen for a product is saved', 201, call('POST', '/api/products', { token: pm, body: { name: 'Quinta Lamp', price: 700, stock: 3, category: 'Home', branch: 'Quinta' } }), BRANCH, (d) => d.branch === 'Quinta')).data;
    await expect('An update without a branch keeps it', 200, call('PUT', `/api/products/${quinta.id}`, { headers: ws, body: { name: 'Quinta Lamp', price: 750, stock: 3, category: 'Home' } }), BRANCH, (d) => d.branch === 'Quinta' && d.price === 750);
    await expect('The branch can be changed', 200, call('PUT', `/api/products/${quinta.id}`, { token: pm, body: { branch: 'Trend Hive' } }), BRANCH, (d) => d.branch === 'Trend Hive' && d.name === 'Quinta Lamp');
    await expect('An unknown branch is refused', 400, call('PUT', `/api/products/${quinta.id}`, { token: pm, body: { branch: 'Nope' } }));
    await expect('Search by branch finds its products', 200, call('GET', '/api/search?branch=Trend%20Hive'), BRANCH, (d) => d.products.length === 1 && d.products[0].id === quinta.id);
    await expect('Products without a branch count as Tech Turf', 200, call('GET', '/api/search?branch=Tech%20Turf'), BRANCH, (d) => d.products.some((p) => p.id === product.id) && !d.products.some((p) => p.id === quinta.id));
    await call('DELETE', `/api/products/${quinta.id}`, { token: pm });
    await expect('Search is safe against SQL injection', 200, call('GET', `/api/search?q=${encodeURIComponent("x' OR '1'='1")}`), null, (d) => d.products.length === 0);
    await expect('Search suggestions', 200, call('GET', '/api/search/suggestions?q=dro'), null, (d) => d.suggestions.length >= 1);

    // ----- Promo codes -----
    section('Promo codes');
    const newPromo = (over) => call('POST', '/api/promos', { token: pm, body: { code: 'SAVE10', type: 'percentage', value: 10, minOrder: 500, expiryDate: daysFromNow(30), ...over } });
    const promo = (await expect('Create a promo code', 201, newPromo({}))).data;
    await expect('List promo codes', 200, call('GET', '/api/promos', { token: pm }), null, (d) => d.length === 1);
    const validate = (c, orderTotal) => call('POST', '/api/promos/validate', { body: { code: c, orderTotal } });
    await expect('Percentage code works in any letter case', 200, validate('save10', 1000), null, (d) => d.discount === 100);
    await expect('Minimum order is enforced', 400, validate('SAVE10', 100));
    await expect('Unknown code is refused', 404, validate('NOPE', 1000));
    await newPromo({ code: 'OLD', expiryDate: daysFromNow(-2) });
    await expect('Expired code is refused', 400, validate('OLD', 1000));
    await newPromo({ code: 'LASTDAY', expiryDate: indiaDay() });
    await newPromo({ code: 'YESTERDAY', expiryDate: indiaDay(-1) });
    await expect('Code stops the day after its expiry date', 400, validate('YESTERDAY', 1000));
    await expect('Code still works on its expiry date', 200, validate('LASTDAY', 1000), {
        level: 'Medium', title: 'Promo codes stop working a day early',
        effect: 'A code with an expiry date of today is already "expired": the date is read as midnight at the start of that day (05:30 in India). A sale advertised as "until 31 December" really ends early on the morning of the 31st.' });
    await newPromo({ code: 'BIGFIX', type: 'fixed', value: 99999, minOrder: 0 });
    await expect('Fixed discount never exceeds the order', 200, validate('BIGFIX', 300), null, (d) => d.discount === 300);
    await expect('Duplicate code is refused clearly', [400, 409], newPromo({}), CRASH('Creating a promo code that already exists shows "SQLITE_CONSTRAINT…".'));
    await expect('Code without a name is refused', 400, newPromo({ code: undefined }), CRASH('Creating a promo code without a code.'));
    await expect('Same code in other letter case is refused', 409, newPromo({ code: 'save10' }));
    await expect('Discount over 100% is refused', 400, newPromo({ code: 'TOOMUCH', value: 150 }));
    await expect('Switch a code off', 200, call('PUT', `/api/promos/${promo.id}`, { token: pm, body: { type: 'percentage', value: 10, minOrder: 500, expiryDate: daysFromNow(30), isActive: false } }), null, (d) => d.isActive === 0);
    await expect('Switched-off code is refused', 404, validate('SAVE10', 1000));
    await call('PUT', `/api/promos/${promo.id}`, { token: pm, body: { type: 'percentage', value: 10, minOrder: 500, expiryDate: daysFromNow(30), isActive: true } });

    // ----- Orders -----
    section('Orders');
    const order = (token, items, over = {}) => call('POST', '/api/orders', { token, body: { items, shippingAddress: ADDRESS, paymentMethod: 'COD', ...over } });
    const placed = (await expect('Place an order; the server works out the price', 201,
        order(customer, [{ product: product.id, qty: 2, price: 1 }], { totalPrice: 1, promoCode: 'SAVE10' }), null,
        (d) => (d.itemsPrice === 2000 && d.taxPrice === 360 && d.discountAmount === 200 && d.totalPrice === 2160 && /^TT-ORD-\d{4}$/.test(d.orderCode)) || `total ${d.totalPrice}`)).data;
    const STOCK = { level: 'High', title: 'Placing an order does not reduce stock',
        effect: 'Stock stays the same however many are ordered, so the shop keeps selling items that are already gone. Someone has to lower the number by hand after every order.' };
    await expect('Stock goes down after an order', 200, call('GET', `/api/products/${product.id}`), STOCK, (d) => (d.stock === 8 ? true : `stock was 10, 2 were ordered, stock is still ${d.stock}`));
    const last = await newProduct({ name: 'Last One', stock: 1, price: 50 });
    await order(customer, [{ product: last.id, qty: 1 }]);
    await expect('The last item cannot be sold twice', 400, order(other.token, [{ product: last.id, qty: 1 }]), STOCK);
    const rare = await newProduct({ name: 'Rare', stock: 1, price: 50 });
    const race = await Promise.all([customer, other.token, customer, other.token].map((t) => order(t, [{ product: rare.id, qty: 1 }])));
    check('Four orders at the same moment sell the last item once', race.filter((r) => r.status === 201).length === 1, race.map((r) => r.status).join(', '), STOCK);
    const stockOf = async (id) => (await call('GET', `/api/products/${id}`, { token: pm })).data?.stock;
    const stockIs = async (name, wanted) => { const s = await stockOf(product.id); check(name, s === wanted, `expected ${wanted}, got ${s}`, STOCK); };
    await expect('More than the stock is refused', 400, order(customer, [{ product: product.id, qty: 50 }]));
    await expect('Hidden product cannot be ordered', 400, order(customer, [{ product: hidden.id, qty: 1 }]));
    await expect('Quantity 0 is refused', 400, order(customer, [{ product: product.id, qty: 0 }]));
    await expect('Negative quantity is refused', 400, order(customer, [{ product: product.id, qty: -3 }]));
    await expect('Empty order is refused', 400, order(customer, []));
    await expect('Order without an address is refused', 400, order(customer, [{ product: product.id, qty: 1 }], { shippingAddress: {} }));
    await expect('Only cash on delivery is accepted', 400, order(customer, [{ product: product.id, qty: 1 }], { paymentMethod: 'CARD' }));
    await expect('Invalid promo code stops the order', 404, order(customer, [{ product: product.id, qty: 1 }], { promoCode: 'NOPE' }));
    await expect('Customer sees own orders', 200, call('GET', '/api/orders/myorders', { token: customer }), null, (d) => d.length >= 2 && !('stockHeld' in d[0]));
    await expect('Find an order by its TT-ORD number', 200, call('GET', `/api/orders/${placed.orderCode}`, { token: customer }), null, (d) => d.id === placed.id);
    await expect('Customer cannot open someone else\'s order', 403, call('GET', `/api/orders/${placed.id}`, { token: other.token }));
    await expect('Staff list all orders', 200, call('GET', '/api/orders', { token: pm }), null, (d) => d.length >= 2 && !!d[0].userEmail);
    await expect('Change order status', 200, call('PUT', `/api/orders/${placed.id}/status`, { token: pm, body: { status: 'Shipped' } }), null, (d) => d.status === 'Shipped');
    await expect('Unknown order status is refused', 400, call('PUT', `/api/orders/${placed.id}/status`, { token: pm, body: { status: 'Banana' } }));
    const toCancel = (await order(customer, [{ product: product.id, qty: 1 }])).data;
    await stockIs('An order of 1 takes 1 from stock', 7);
    await expect('Cancel an order with a reason', 200, call('POST', `/api/orders/${toCancel.id}/cancel`, { token: pm, body: { reason: 'Test' } }), null, (d) => d.status === 'Cancelled' && d.cancelReason === 'Test');
    await stockIs('Cancelling an order puts its items back in stock', 8);
    await expect('Cancelled order cannot be reopened', 400, call('PUT', `/api/orders/${toCancel.id}/status`, { token: pm, body: { status: 'Pending' } }));

    section('Orders: enhanced admin endpoints');
    const enhanced = (id, body) => call('PUT', `/api/admin/orders/enhanced/${id}/status`, { token: pm, body });
    const RULES = { level: 'Low', title: 'The enhanced order endpoints skip the order rules',
        effect: 'PUT /api/admin/orders/enhanced/:id/status and the bulk update accept any text as a status and can reopen a cancelled order. The normal order endpoint blocks both, so the same order can end up in a state the site does not understand. The current admin Orders page uses the normal endpoint, so this only matters if something starts using these.' };
    await expect('List orders with filters', 200, call('GET', '/api/admin/orders/enhanced?status=Shipped', { token: pm }), null, (d) => d.length === 1 && d[0].totalItems === 2);
    await expect('Update payment and tracking', 200, enhanced(placed.id, { payment_status: 'paid', tracking_number: 'TRK1' }), null, (d) => d.payment_status === 'paid');
    await expect('Order history is kept', 200, call('GET', `/api/admin/orders/${placed.id}/history`, { token: pm }), null, (d) => d.length === 1);
    await expect('Unknown status is refused', 400, enhanced(placed.id, { status: 'Banana' }), RULES);
    await expect('Cancelled order cannot be reopened', 400, enhanced(toCancel.id, { status: 'Pending' }), RULES);
    await enhanced(placed.id, { status: 'Shipped' });
    const minus = await newProduct({ name: 'Minus', price: -900, stock: 5 });
    if (minus?.id) await expect('A negative price cannot lower the total of an order', 400, order(customer, [{ product: product.id, qty: 1 }, { product: minus.id, qty: 1 }]), {
        level: 'Medium', title: 'Product price and stock are not checked', effect: '' }).then((r) => { if (r.status === 201) results.at(-1).actual = `a ₹1,000 item plus a ₹-900 item was ordered for ₹${r.data.totalPrice}`; });
    const editItems = (await order(customer, [{ product: product.id, qty: 1 }])).data;
    await expect('Changing items keeps the 18% tax in the total', 200, call('PUT', `/api/admin/orders/enhanced/${editItems.id}/items`, { token: pm, body: { items: [{ product: String(product.id), name: 'Test Drone', qty: 2, price: 1000 }], reason: 'Test' } }), {
        level: 'Medium', title: 'Editing the items of an order drops the GST and the discount',
        effect: 'PUT /api/admin/orders/enhanced/:id/items sets the total to price × quantity only. 2 × ₹1,000 should become ₹2,360 with 18% tax but is saved as ₹2,000, while the order still shows the old tax and subtotal. No admin page uses this endpoint yet; fix it before one does.' },
        (d) => (d.totalPrice === 2360 ? true : `expected total 2360, got ${d.totalPrice} (itemsPrice ${d.itemsPrice}, taxPrice ${d.taxPrice} left unchanged)`));
    await stockIs('Changing 1 item to 2 takes one more from stock', 6);
    await expect('Changing items to more than the stock is refused', 400, call('PUT', `/api/admin/orders/enhanced/${editItems.id}/items`, { token: pm, body: { items: [{ product: String(product.id), qty: 500 }] } }));
    await stockIs('A refused change leaves stock alone', 6);
    await expect('Changing items without a list is refused', 400, call('PUT', `/api/admin/orders/enhanced/${editItems.id}/items`, { token: pm, body: {} }), CRASH('Editing order items without sending a list.'));
    await expect('Bulk status update', 200, call('POST', '/api/admin/orders/bulk-update-status', { token: pm, body: { orderIds: [editItems.id, 999999], status: 'Processing' } }), null, (d) => d.results[0].success && !d.results[1].success);
    await expect('Bulk update without a list is refused', 400, call('POST', '/api/admin/orders/bulk-update-status', { token: pm, body: {} }), CRASH('Bulk order update without a list.'));
    await expect('Export orders as CSV', 200, call('GET', '/api/admin/orders/export?format=csv', { token: pm }), null, (d, r) => r.headers.get('content-type').includes('text/csv') && r.text.startsWith('Order ID'));
    await expect('Order figures', 200, call('GET', '/api/admin/orders/analytics', { token: pm }), null, (d) => d.summary.total_orders >= 3);
    await expect('Delete an order', 200, call('DELETE', `/api/orders/${toCancel.id}`, { token: pm }));
    await stockIs('Deleting a cancelled order does not return stock twice', 6);
    await expect('Deleting an unknown order gives 404', 404, call('DELETE', '/api/orders/999999', { token: pm }), GHOST('Orders (delete).'));

    // ----- Reviews -----
    section('Reviews');
    const review = (token, body) => call('POST', '/api/reviews', { token, body });
    const rev = (await expect('Buyer\'s review is marked as a verified purchase', 201, review(customer, { productId: product.id, rating: 5, comment: 'Good' }), {
        level: 'Low', title: '"Verified Purchase" never appears on reviews',
        effect: 'The check looks for "id":<number> in the order, but orders store the product as "product":"<number>". No review by a real buyer is ever marked as verified, so the "Verified Purchase" badge can never show. No page loads the reviews script at the moment.' },
        (d) => (d.verified === true ? true : 'verified is false for a customer who bought the product'))).data;
    await expect('Review by someone who did not buy is not verified', 201, review(other.token, { productId: product.id, rating: 3 }), null, (d) => d.verified === false);
    await expect('A second review of the same product by the same person is refused', [400, 409], review(customer, { productId: product.id, rating: 5 }), {
        level: 'Low', title: 'One customer can review the same product many times', effect: 'Each review counts in the average, so one account can push a rating up or down (up to 10 an hour).' });
    await expect('Rating 6 is refused', 400, review(customer, { productId: product.id, rating: 6 }));
    await expect('Review without a rating is refused', 400, review(customer, { productId: product.id }), CRASH('Sending a review without a rating.'));
    await expect('Review of an unknown product gives 404', 404, review(customer, { productId: 999999, rating: 4 }));
    await expect('List reviews with the average', 200, call('GET', `/api/reviews/product/${product.id}`), null, (d) => d.reviews.length >= 2 && d.avgRating > 0);
    await expect('Mark a review helpful', 200, call('PUT', `/api/reviews/${rev.id}/helpful`), null, (d) => d.helpful === 1);
    await expect('Helpful vote on an unknown review gives 404', 404, call('PUT', '/api/reviews/999999/helpful'));

    // ----- Website content -----
    section('Blog, launches, announcements');
    const cm = staff.content_manager.token;
    const draft = (await expect('Create a draft post', 201, call('POST', '/api/blog', { token: cm, body: { title: 'Draft', content: 'Text', tags: ['a', 'b'] } }), null, (d) => d.status === 'draft' && d.tags.length === 2)).data;
    await expect('Visitors cannot open a draft', 404, call('GET', `/api/blog/${draft.id}`));
    await expect('Visitors cannot list drafts with ?all=1', 200, call('GET', '/api/blog?all=1'), null, (d) => d.length === 0);
    await expect('Editors can list drafts', 200, call('GET', '/api/blog?all=1', { token: cm }), null, (d) => d.length === 1);
    await expect('Publish a post', 200, call('PUT', `/api/blog/${draft.id}`, { token: cm, body: { status: 'published' } }), null, (d) => d.title === 'Draft' && d.status === 'published');
    await expect('Visitors see the published post', 200, call('GET', `/api/blog/${draft.id}`));
    await expect('Post without content is refused', 400, call('POST', '/api/blog', { token: cm, body: { title: 'x' } }));
    await expect('Updating an unknown post gives 404', 404, call('PUT', '/api/blog/999999', { token: cm, body: { title: 'x' } }), GHOST('Blog posts (update).'));
    await expect('Delete a post', 200, call('DELETE', `/api/blog/${draft.id}`, { token: cm }));
    const launch = (await expect('Create a launch', 201, call('POST', '/api/launches', { token: cm, body: { missionName: 'Mission 1', launchDate: daysFromNow(10) } }))).data;
    await expect('List launches', 200, call('GET', '/api/launches'), null, (d) => d.length === 2);
    await expect('Update a launch', 200, call('PUT', `/api/launches/${launch.id}`, { token: cm, body: { ...launch, status: 'launched' } }), null, (d) => d.status === 'launched');
    await expect('Updating an unknown launch gives 404', 404, call('PUT', '/api/launches/999999', { token: cm, body: { missionName: 'x' } }), GHOST('Launches (update).'));
    await expect('Delete a launch', 200, call('DELETE', `/api/launches/${launch.id}`, { token: cm }));
    const ann = (await expect('Create an announcement', 201, call('POST', '/api/announcements', { token: cm, body: { title: 'Hello', content: 'Text', status: 'active' } }))).data;
    await call('POST', '/api/announcements', { token: cm, body: { title: 'Later', content: 'Text', status: 'active', startDate: daysFromNow(5) } });
    await expect('Visitors get only current announcements', 200, call('GET', '/api/announcements'), null, (d) => d.length === 1 && d[0].title === 'Hello');
    await expect('Editors get all announcements', 200, call('GET', '/api/announcements', { token: cm }), null, (d) => d.length === 2);
    await expect('Update an announcement', 200, call('PUT', `/api/announcements/${ann.id}`, { token: cm, body: { title: 'Hello 2', content: 'Text' } }), null, (d) => d.title === 'Hello 2');
    await expect('Announcement without a title is refused', 400, call('POST', '/api/announcements', { token: cm, body: {} }), CRASH('Creating an announcement without a title.'));
    await expect('Updating an unknown announcement gives 404', 404, call('PUT', '/api/announcements/999999', { token: cm, body: { title: 'x', content: 'y' } }), GHOST('Announcements (update).'));
    await expect('Delete an announcement', 200, call('DELETE', `/api/announcements/${ann.id}`, { token: cm }));

    section('Projects, internships, careers, page text');
    for (const c of ['projects', 'internships', 'careers']) await expect(`Public list: ${c}`, 200, call('GET', `/api/site/${c}`), null, (d) => Array.isArray(d));
    await expect('Unknown section gives 404', 404, call('GET', '/api/site/nope'));
    const entry = (await expect('Create an internship entry', 201, call('POST', '/api/site/internships', { token: cm, body: { data: { title: 'QA Testing', text: 'Test things' } } }))).data;
    await expect('Entry without required fields is refused', 400, call('POST', '/api/site/internships', { token: cm, body: { data: {} } }));
    await expect('Unsafe link is refused', 400, call('POST', '/api/site/projects', { token: cm, body: { data: { title: 'x', status: 'ongoing', summary: 's', link: 'javascript:alert(1)' } } }));
    await expect('Admin list with form fields', 200, call('GET', '/api/site/internships/manage', { token: cm }), null, (d) => d.fields.length && d.entries.some((e) => e.id === entry.id));
    await expect('Hide an entry', 200, call('PUT', `/api/site/internships/${entry.id}`, { token: cm, body: { status: 'hidden' } }), null, (d) => d.status === 'hidden');
    await expect('Hidden entry is not public', 200, call('GET', '/api/site/internships'), null, (d) => !d.some((e) => e.title === 'QA Testing'));
    await expect('Save the order of entries', 200, call('PUT', '/api/site/internships/order', { token: cm, body: { ids: [entry.id] } }));
    await expect('Delete an entry', 200, call('DELETE', `/api/site/internships/${entry.id}`, { token: cm }));
    await expect('List editable pages', 200, call('GET', '/api/page-text', { token: cm }), null, (d) => d.pages.length > 5);
    await expect('Read a page\'s texts', 200, call('GET', '/api/page-text/index/edit', { token: cm }), null, (d) => d.items.length > 0);
    await expect('Save a text change', 200, call('PUT', '/api/page-text/index', { token: cm, body: { items: [{ kind: 'text', from: 'Old', to: 'New' }] } }), null, (d) => d.count === 1);
    await expect('Visitors get the text change', 200, call('GET', '/api/page-text/index'), null, (d) => d.page[0].to === 'New');
    await expect('Unsafe link in page text is refused', 400, call('PUT', '/api/page-text/index', { token: cm, body: { items: [{ kind: 'link', from: '/a', to: 'javascript:alert(1)' }] } }));
    await expect('Unknown page gives 404', 404, call('GET', '/api/page-text/nope'));
    await expect('About Us form', 200, call('GET', '/api/content/about/schema', { token: cm }), null, (d) => !!d.defaults);
    await expect('Save About Us', 200, call('PUT', '/api/content/about', { token: cm, body: { sections: { hero: { title: 'Hi' } } } }));
    await expect('Read About Us', 200, call('GET', '/api/content/about'), null, (d) => d.sections.hero.title === 'Hi');
    await expect('Content that is not an object is refused', 400, call('PUT', '/api/content/about', { token: cm, body: { sections: [] } }));

    section('Page editor and uploads');
    await expect('List page files', 200, call('GET', '/api/editor/pages', { token: cm }), null, (d) => d.total > 5);
    const about = (await expect('Open a page file', 200, call('GET', '/api/editor/page?path=pages/about.html', { token: cm }))).data;
    await expect('Save a page file', 200, call('PUT', '/api/editor/page?path=pages/about.html', { token: cm, body: { content: about.content } }));
    await expect('Files outside the site cannot be opened', 400, call('GET', '/api/editor/page?path=../backend/server.js', { token: cm }));
    await expect('Files outside the site cannot be overwritten', 400, call('PUT', '/api/editor/page?path=../backend/server.js', { token: cm, body: { content: 'x' } }));
    const media = (await expect('Upload an image', 201, call('POST', '/api/media/upload', { token: cm, form: fileForm('file', 'photo.png', 'image/png') }))).data;
    await expect('Uploaded image opens', 200, call('GET', media.url), null, (d, r) => r.buffer.equals(PNG) && /sandbox/.test(r.headers.get('content-security-policy')));
    await expect('HTML upload is refused', 400, call('POST', '/api/media/upload', { token: cm, form: fileForm('file', 'x.html', 'text/html') }));
    await expect('HTML disguised as an image is refused', 400, call('POST', '/api/media/upload', { token: cm, form: fileForm('file', 'x.html', 'image/png') }));
    await expect('Upload without a file is refused', 400, call('POST', '/api/media/upload', { token: cm, body: {} }), CRASH('Uploading without choosing a file.'));
    await expect('Upload several images', 201, call('POST', '/api/upload/multi', { token: cm, form: fileForm('files', 'a.png', 'image/png') }), null, (d) => d.imageUrls.length === 1);
    await expect('List media', 200, call('GET', '/api/media', { token: cm }), null, (d) => d.length === 1);
    await expect('Delete media', 200, call('DELETE', `/api/media/${media.id}`, { token: cm }));
    await expect('Deleted image is gone', 404, call('GET', media.url));

    // ----- Forms and support -----
    section('Forms, tickets, newsletter');
    const sa = staff.support_agent.token;
    const formBody = { formType: 'internship', firstName: 'Meena', lastName: 'K', email: 'meena@example.test', phone: '9876543210', message: 'Hello', fields: [{ label: 'Domain', value: 'Web Development' }], _elapsed: 9000 };
    const app = (await expect('Submit an application form', 201, call('POST', '/api/forms/submit', { body: formBody }), null, (d) => d.ticket.form_type === 'internship')).data?.ticket;
    await expect('Form without an email is refused', 400, call('POST', '/api/forms/submit', { body: { message: 'x' } }));
    await expect('Spam is dropped silently', 201, call('POST', '/api/forms/submit', { body: { ...formBody, website: 'http://spam' } }), null, (d) => !d.ticket);
    await expect('Customer opens a ticket', 201, call('POST', '/api/tickets', { token: customer, body: { subject: 'Help', message: 'Please', userEmail: 'someone@else.test' } }), null, (d) => d.userEmail === 'asha@example.test');
    await expect('Customer sees only own tickets', 200, call('GET', '/api/tickets', { token: customer }), null, (d) => d.length === 1 && d[0].subject === 'Help');
    await expect('Support sees all tickets', 200, call('GET', '/api/tickets', { token: sa }), null, (d) => d.length === 2);
    await expect('Support updates a ticket', 200, call('PUT', `/api/tickets/${app.id}`, { token: sa, body: { status: 'In Progress', notes: 'Called' } }), null, (d) => d.status === 'In Progress' && d.notes === 'Called');
    await expect('Updating an unknown ticket gives 404', 404, call('PUT', '/api/tickets/999999', { token: sa, body: { status: 'Closed' } }), GHOST('Tickets (update).'));
    await expect('Offer letter preview is a PDF', 200, call('GET', `/api/tickets/${app.id}/offer-letter?startDate=2027-01-10`, { token: sa }), null, (d, r) => r.buffer.subarray(0, 4).toString() === '%PDF');
    await expect('Approving says email is not set up', 503, call('POST', `/api/tickets/${app.id}/approve-internship`, { token: sa, body: {} }));
    await expect('Delete a ticket', 200, call('DELETE', `/api/tickets/${app.id}`, { token: sa }));
    await expect('Subscribe to the newsletter', 201, call('POST', '/api/newsletter/subscribe', { body: { email: 'News@Example.test' } }));
    await call('POST', '/api/newsletter/subscribe', { body: { email: 'news@example.test' } });
    await expect('Invalid newsletter email is refused', 400, call('POST', '/api/newsletter/subscribe', { body: { email: 'x' } }));
    const subs = (await expect('Same email is stored once', 200, call('GET', '/api/newsletter/subscribers', { token: sa }), null, (d) => d.length === 1)).data;
    await expect('Remove a subscriber', 200, call('DELETE', `/api/newsletter/subscribers/${subs[0].id}`, { token: sa }));
    await expect('Translations: English', 200, call('GET', '/api/translations/en'), null, (d) => !!d.translations);

    // ----- Admin: users -----
    section('Admin: users and groups');
    const ad = staff.admin.token;
    await expect('List users without passwords', 200, call('GET', '/api/users', { token: admin }), null, (d) => d.length >= 7 && !d.some((u) => 'password' in u));
    await expect('List users with details, without secrets', 200, call('GET', '/api/admin/users/enhanced', { token: admin }), null, (d) => !d.some((u) => 'password' in u || 'backup_codes' in u));
    await expect('Plain admin cannot create an admin', 403, call('POST', '/api/admin/users/enhanced', { token: ad, body: { name: 'x', email: 'x1@example.test', password: PASSWORD, role: 'admin' } }));
    await expect('Plain admin cannot make someone super-admin', 403, call('PUT', `/api/users/${other.id}/role`, { token: ad, body: { role: 'superadmin' } }));
    await expect('Nobody can change their own role', 403, call('PUT', '/api/users/1/role', { token: admin, body: { role: 'user' } }));
    await expect('Change a role', 200, call('PUT', `/api/admin/users/${other.id}/role`, { token: admin, body: { role: 'support_agent' } }), null, (d) => d.role === 'support_agent');
    await expect('Role change works immediately', 200, call('GET', '/api/newsletter/subscribers', { token: other.token }));
    await expect('Change the role back', 200, call('PUT', `/api/users/${other.id}/role`, { token: admin, body: { role: 'user' } }));
    await expect('Suspend a user', 200, call('PUT', `/api/admin/users/${other.id}/status`, { token: admin, body: { account_status: 'suspended' } }));
    await expect('Suspended user is locked out at once', 403, call('GET', '/api/auth/me', { token: other.token }));
    await expect('Reactivate the user', 200, call('PUT', `/api/admin/users/${other.id}/status`, { token: admin, body: { account_status: 'active' } }));
    await expect('Edit a user', 200, call('PUT', `/api/admin/users/enhanced/${other.id}`, { token: admin, body: { name: 'Ravi T', email: 'ravi@example.test', department: 'Sales' } }), null, (d) => d.department === 'Sales');
    await expect('Editing a user without a name is refused', 400, call('PUT', `/api/admin/users/enhanced/${other.id}`, { token: admin, body: { department: 'Sales' } }), CRASH('Editing a user without sending the name and email.'));
    await expect('Bulk update users', 200, call('POST', '/api/admin/users/bulk-update', { token: admin, body: { updates: [{ id: other.id, field: 'department', value: 'Ops' }, { id: other.id, field: 'password', value: 'x' }] } }), null, (d) => d.results[0].success && !d.results[1].success);
    const grp = (await expect('Create a user group', 201, call('POST', '/api/admin/user-groups', { token: admin, body: { name: 'Team A', permissions: ['x'] } }))).data;
    await expect('List user groups', 200, call('GET', '/api/admin/user-groups', { token: admin }), null, (d) => d.length === 1);
    await expect('Update a user group', 200, call('PUT', `/api/admin/user-groups/${grp.id}`, { token: admin, body: { name: 'Team B' } }), null, (d) => d.name === 'Team B');
    await expect('Delete a user group', 200, call('DELETE', `/api/admin/user-groups/${grp.id}`, { token: admin }));
    await expect('User figures', 200, call('GET', '/api/admin/users/analytics', { token: admin }), null, (d) => d.summary.total_users >= 7);
    const gone = (await register('Gone', 'gone@example.test')).data;
    await order(gone.token, [{ product: product.id, qty: 1 }]);
    await expect('Delete a customer who has orders', 200, call('DELETE', `/api/users/${gone.id}`, { token: admin }));
    await call('PUT', `/api/admin/users/enhanced/${other.id}`, { token: ad, body: { name: 'Ravi T', email: 'ravi@example.test' } }); // leaves a log line by this admin
    await expect('Delete an admin who has used the panel', 200, call('DELETE', `/api/users/${staff.admin.id}`, { token: admin }), {
        level: 'Medium', title: 'Staff who have used the admin panel cannot be deleted',
        effect: 'Once an admin has changed any user or order, deleting that account fails with "FOREIGN KEY constraint failed", because the activity log still points to it. Suspending the account does work in the meantime.' });

    await expect('The activity log still names the deleted admin', 200, call('GET', '/api/admin/access-logs', { token: admin }), null, (d) => d.some((l) => String(l.resource).includes('admin@example.test (deleted account)')));

    section('Admin: branches and enhanced products');
    const branch = (await expect('Create a branch', 201, call('POST', '/api/admin/branches', { token: admin, body: { name: 'Main' } }))).data;
    await expect('List branches', 200, call('GET', '/api/admin/branches', { token: admin }), null, (d) => d.length === 1);
    await expect('Read a branch', 200, call('GET', `/api/admin/branches/${branch.id}`, { token: admin }));
    await expect('Update a branch', 200, call('PUT', `/api/admin/branches/${branch.id}`, { token: admin, body: { name: 'Main 2', status: 'active' } }), null, (d) => d.name === 'Main 2');
    await expect('Branch without a name is refused', 400, call('POST', '/api/admin/branches', { token: admin, body: {} }), CRASH('Creating a branch without a name.'));
    await expect('Set branch stock', 200, call('PUT', '/api/admin/branches/inventory', { token: admin, body: { branch_id: branch.id, product_id: product.id, stock: 2, low_stock_threshold: 5 } }), null, (d) => d.stock === 2);
    await expect('Read branch stock', 200, call('GET', '/api/admin/branches/inventory', { token: admin }), null, (d) => d.length === 1);
    await expect('Low-stock alerts', 200, call('GET', '/api/admin/branches/low-stock-alerts', { token: admin }), null, (d) => d.length === 1);
    const ep = (await expect('Create a detailed product', 201, call('POST', '/api/admin/products/enhanced', { token: pm, body: { name: 'Detailed', price: 20, stock: 3, sku: 'SKU1', branch_id: branch.id } }))).data;
    await expect('List detailed products', 200, call('GET', '/api/admin/products/enhanced?search=Detailed', { token: pm }), null, (d) => d.products.length === 1 && d.pagination.total === 1);
    await expect('Update a detailed product', 200, call('PUT', `/api/admin/products/enhanced/${ep.id}`, { token: pm, body: { name: 'Detailed 2', price: 25, stock: 3, sku: 'SKU1' } }), null, (d) => d.price === 25);
    await expect('Duplicate SKU is refused clearly', [400, 409], call('POST', '/api/admin/products/enhanced', { token: pm, body: { name: 'Dup', price: 1, sku: 'SKU1' } }), CRASH('Creating a product with an SKU already in use.'));
    await expect('Bulk update products', 200, call('POST', '/api/admin/products/bulk-update', { token: pm, body: { updates: [{ id: ep.id, field: 'stock', value: 9 }, { id: ep.id, field: 'name', value: 'x' }] } }), null, (d) => d.results[0].success && !d.results[1].success);
    const EXPORT = { level: 'Medium', title: 'The product export does not work', effect: 'The Export button on the Enhanced Products page gets no usable file.' };
    const tricky = (await call('POST', '/api/admin/products/enhanced', { token: pm, body: { name: '=1+1', description: 'Says "hi", twice', price: 5, stock: 1, sku: 'SKU9', category: 'Export' } })).data;
    await expect('Export products as a CSV file', 200, call('GET', '/api/admin/products/export', { token: pm }), EXPORT,
        (d, r) => /text\/csv/.test(r.headers.get('content-type')) && /products-export-.*\.csv/.test(r.headers.get('content-disposition')) && r.text.includes('ID,Name,SKU') && r.text.includes('Test Drone') && r.text.includes('Hidden Secret Item'));
    await expect('Export follows the page\'s filters and is safe to open in Excel', 200, call('GET', '/api/admin/products/export?category=Export', { token: pm }), EXPORT,
        (d, r) => { const lines = r.text.trim().split('\r\n'); return lines.length === 2 && lines[1].includes(`,'=1+1,SKU9,`) && lines[1].includes('"Says ""hi"", twice"'); });
    await call('DELETE', `/api/products/${tricky.id}`, { token: pm });
    await expect('Product figures', 200, call('GET', '/api/admin/products/analytics', { token: pm }), null, (d) => d.summary.total_products >= 3);
    await expect('Bulk delete products', 200, call('DELETE', '/api/admin/products/bulk-delete', { token: pm, body: { productIds: [ep.id] } }));
    await expect('Bulk-deleted products are gone', 404, call('GET', `/api/products/${ep.id}`, { token: pm }));
    await expect('Delete a product', 200, call('DELETE', `/api/products/${hidden.id}`, { token: pm }));
    await expect('Delete a branch', 200, call('DELETE', `/api/admin/branches/${branch.id}`, { token: admin }));

    section('Admin: figures and logs');
    await expect('Dashboard overview', 200, call('GET', '/api/admin/overview', { token: admin }), null, (d) => d.users.total >= 6);
    for (const url of ['/api/stats/dashboard', '/api/admin/dashboard', '/api/admin/stats/dashboard', '/api/admin/analytics/dashboard', '/api/admin/analytics/sales?group_by=month', '/api/admin/analytics/inventory',
        '/api/admin/analytics/user-activity', '/api/admin/analytics/financial', '/api/admin/analytics/events', '/api/admin/access-logs']) await expect(`GET ${url}`, 200, call('GET', url, { token: admin }));
    for (const url of ['/api/stats/top-products', '/api/admin/top-products', '/api/admin/stats/top-products']) await expect(`GET ${url}`, 200, call('GET', url, { token: admin }), null, (d) => d.products.length > 0);
    await expect('Track a page view', 201, call('POST', '/api/admin/analytics/events', { body: { event_type: 'page_view', session_id: 's1' } }));
    await expect('Malformed event is refused', 400, call('POST', '/api/admin/analytics/events', { body: { event_type: '<script>' } }));

    section('Admin: system settings and tools');
    const SETTINGS = { level: 'Medium', title: 'System Settings are never saved',
        effect: 'PUT /api/admin/system-settings always fails: it writes to columns that do not exist in the database. The admin page then says "Settings saved locally" and keeps them in that one browser only. Options such as "Require 2FA" and "Allowed IPs" have no effect.' };
    await expect('Save system settings', 200, call('PUT', '/api/admin/system-settings', { token: admin, body: { email: { password: 'mail-secret-1' }, backup: { retention: 2 }, api: { jwtSecret: 'jwt-secret-1' }, security: { sessionHours: 2 } } }), SETTINGS);
    await expect('Saved settings come back', 200, call('GET', '/api/admin/system-settings', { token: admin }), SETTINGS, (d) => (d.backup.retention === 2 && d.security.sessionHours === 2 ? true : 'the saved values are not returned'));
    await expect('Settings never contain a password or key', 200, call('GET', '/api/admin/system-settings', { token: admin }), null, (d, r) => !/mail-secret-1|jwt-secret-1/.test(r.text) && !r.text.includes(WORKSPACE_KEY));
    const save = (security, opts = {}) => call('PUT', '/api/admin/system-settings', { token: admin, body: { security }, ...opts });
    await expect('A wrong setting is refused', 400, call('PUT', '/api/admin/system-settings', { token: admin, body: { backup: { retention: 0 } } }));
    const claims = (t) => JSON.parse(Buffer.from(t.split('.')[1], 'base64url').toString());
    await expect('The sign-in time for admins is used', 200, login(ADMIN.email, ADMIN.password), SETTINGS, (d) => { const c = claims(d.token); return c.exp - c.iat === 7200; });

    await save({ passwordPolicy: 'strong' });
    await expect('Strong passwords: one without a symbol is refused', 400, register('Policy', 'policy@example.test', 'Plainword77'), SETTINGS);
    await save({ passwordPolicy: 'standard' });
    await expect('Standard passwords: the same one is accepted', 201, register('Policy', 'policy@example.test', 'Plainword77'));

    const HOME = '10.200.0.1';
    await expect('Allowed addresses without your own are refused', 400, save({ allowedIPs: HOME }), SETTINGS);
    await expect('Something that is not an address is refused', 400, save({ allowedIPs: 'office' }));
    await expect('Limit admins to one address', 200, save({ allowedIPs: HOME }, { ip: HOME }), SETTINGS);
    await expect('Admins are refused from another address', 403, call('GET', '/api/users', { token: admin }), SETTINGS);
    await expect('Admins cannot sign in from another address', 403, login(ADMIN.email, ADMIN.password), SETTINGS);
    await expect('Admins work from the allowed address', 200, call('GET', '/api/users', { token: admin, ip: HOME }));
    await expect('Customers are not limited by it', 200, call('GET', '/api/auth/me', { token: customer }));
    await expect('Allow every address again', 200, save({ allowedIPs: '' }, { ip: HOME }));

    const verify2 = (body) => call('POST', '/api/auth/otp/verify-2step', { body });
    const backupCodes = (await call('POST', '/api/auth/backup-codes', { token: admin })).data.backupCodes;
    await expect('Require 2-step sign-in for admins', 200, save({ require2FA: true }), SETTINGS);
    const first = (await expect('An admin\'s password alone no longer signs in', 200, login(ADMIN.email.toUpperCase(), ADMIN.password), SETTINGS, (d) => d.twoFactorRequired === true && !d.token && !!d.twoStepToken)).data;
    const mailed = main.log.match(new RegExp(`code for ${ADMIN.email.replace(/\./g, '\\.')}: (\\d{6})`))?.[1];
    await expect('The first-step token is not a sign-in', 401, call('GET', '/api/auth/me', { token: first.twoStepToken }));
    await expect('2-step: wrong code is refused', 400, verify2({ twoStepToken: first.twoStepToken, otp: mailed === '000000' ? '000001' : '000000' }));
    await expect('2-step: password and emailed code sign in', 200, verify2({ twoStepToken: first.twoStepToken, otp: mailed }), null, (d) => !!d.token && d.role === 'superadmin');
    await expect('2-step: the emailed code works only once', 400, verify2({ twoStepToken: first.twoStepToken, otp: mailed }));
    await expect('2-step: wrong backup code is refused', 400, verify2({ twoStepToken: first.twoStepToken, backupCode: 'zzzzzzzz' }));
    await expect('2-step: a backup code signs in', 200, verify2({ twoStepToken: first.twoStepToken, backupCode: backupCodes[0] }), null, (d) => !!d.token);
    await expect('2-step: a backup code works only once', 400, verify2({ twoStepToken: first.twoStepToken, backupCode: backupCodes[0] }));
    await expect('Customers still sign in with their password only', 200, login('asha@example.test', PASSWORD), null, (d) => !!d.token);
    await save({ require2FA: false });
    await expect('Test-email button says when email is not set up', 400, call('POST', '/api/admin/system-settings/test-email', { token: admin, body: { smtpServer: 'no-such-server.invalid', smtpPort: '587', username: 'x', password: 'x', fromEmail: 'x@example.test' } }), {
        level: 'Low', title: 'Some admin tools report made-up results',
        effect: 'The email test says "successful" for a mail server that does not exist. Reading the code shows the same for others: restart and clear-cache do nothing, the log export returns four fixed lines, and the storage and memory percentages in the system health answer are random numbers.' });
    const backup = (await expect('Create a backup', 200, call('POST', '/api/admin/system-settings/create-backup', { token: admin }))).data;
    await expect('List backups', 200, call('GET', '/api/admin/system-settings/backups', { token: admin }), null, (d) => d.backups.length === 1);
    for (let i = 0; i < 2; i++) await call('POST', '/api/admin/system-settings/create-backup', { token: admin });
    const kept = (await expect('Only the chosen number of backups is kept', 200, call('GET', '/api/admin/system-settings/backups', { token: admin }), SETTINGS, (d) => d.backups.length === 2)).data.backups;
    await expect('Download a backup', 200, call('GET', `/api/admin/system-settings/backups/${kept[0].filename}`, { token: admin }), null, (d, r) => r.buffer.subarray(0, 15).toString() === 'SQLite format 3');
    await expect('Backup download cannot reach other files', 404, call('GET', '/api/admin/system-settings/backups/..%2F..%2Fserver.js', { token: admin }));
    for (const [m, u] of [['POST', 'clear-cache']]) await expect(`${m} /api/admin/system-settings/${u} answers`, 200, call(m, `/api/admin/system-settings/${u}`, { token: admin }));
    await expect('Log export has the real activity', 200, call('GET', '/api/admin/system-settings/export-logs', { token: admin }), null, (d, r) => r.text.includes('update_settings') && r.text.includes(ADMIN.email));
    await expect('Health figures are measured', 200, call('GET', '/api/admin/system-settings/health', { token: admin }), null, (d) => Math.abs(d.memory.usage - (1 - os.freemem() / os.totalmem()) * 100) < 10 && d.storage.usage > 0 && d.storage.usage <= 100);
    await expect('Restart is refused when nothing would start the server again', 409, call('POST', '/api/admin/system-settings/restart-system', { token: admin }));
    await checkBackupSchedule();
    const BUTTONS = { level: 'High', title: 'The buttons on the System Settings page do not work, including Create Backup',
        effect: 'frontend/admin/system-settings.js calls /api/admin/create-backup, /test-email, /restart-system and /export-logs. The API has them under /api/admin/system-settings/…, so every button gets "Not Found". Anyone relying on the Create Backup button has no backup. The backup itself works at the right address and with npm run script:db:backup.' };
    const settingsPage = fs.readFileSync(path.join(ROOT, 'frontend', 'admin', 'system-settings.js'), 'utf8');
    for (const [name, m, u] of [['Create Backup', 'POST', 'create-backup'], ['Test Email', 'POST', 'test-email'], ['Restart System', 'POST', 'restart-system'], ['Export Logs', 'GET', 'export-logs']]) {
        const base = settingsPage.match(/apiBase\}(\/admin\/[\w-]+)\$\{path\}/)?.[1];
        const url = base && settingsPage.includes(`('/${u}'`) ? `${base}/${u}` : null;
        check(`System Settings page: the "${name}" button calls an address that exists`, url && routeFor(m, `/api${url}`) && (await call(m, `/api${url}`, { token: admin, body: m === 'POST' ? {} : undefined })).status !== 404, `/api${url} gives 404 Not Found`, BUTTONS);
    }
    // Every address the admin scripts call, compared with the route list. "${...}" stands for an id.
    const deadLinks = [];
    const adminDir = path.join(ROOT, 'frontend', 'admin');
    for (const file of fs.readdirSync(adminDir).filter((f) => f.endsWith('.js'))) {
        for (const m of fs.readFileSync(path.join(adminDir, file), 'utf8').matchAll(/\$\{(?:window\.)?(?:apiBase|API_BASE_URL)\}(\/[^`]*)`(?:\s*,\s*\{\s*method:\s*'(\w+)')?/g)) {
            const address = m[1].split('?')[0];
            if (/[^/]\$\{/.test(address)) continue; // built from parts, such as system-settings.js above
            const url = `/api${address.replace(/\$\{[^}]*\}/g, '1')}`;
            if (!routes.some((r) => r.re.test(url) && (!m[2] || r.method === m[2]))) deadLinks.push(`${file}: ${m[2] || ''} ${address}`);
        }
    }
    check('Admin pages only call addresses that exist', !deadLinks.length, deadLinks.join(', '), { level: 'High', title: 'Admin pages call addresses the API does not have', effect: deadLinks.join(', ') });
    const SETUP = { level: 'Low', title: 'The admin setup tools fail', effect: '"Initialize database" looks for its file in the wrong folder when the site is started with npm start, and "Create sample data" uses columns that do not exist. Neither is needed for the live site.' };
    await expect('Initialize database', 200, call('POST', '/api/admin/integration/init-database', { token: admin }), SETUP);
    await expect('Create sample data', 200, call('POST', '/api/admin/integration/create-sample-data', { token: admin }), SETUP);
    await expect('Test a table', 200, call('GET', '/api/admin/integration/test-table/products', { token: admin }), null, (d) => d.exists === true);
    await expect('Test a table that does not exist', 404, call('GET', '/api/admin/integration/test-table/nope', { token: admin }));
    const ad2 = (await makeStaff('admin')).token; // the first plain admin was deleted above
    const guess = async (start) => (await call('GET', `/api/admin/integration/test-table/${encodeURIComponent(`users WHERE role='superadmin' AND password LIKE '${start}%'`)}`, { token: ad2 })).data?.recordCount;
    const [right, wrong] = [await guess('$2'), await guess('zz')];
    check('Test-table does not run SQL typed into the address', !(right === 1 && wrong === 0), 'a plain admin could check a guess about the super-admin\'s stored password hash', {
        level: 'Medium', title: 'SQL injection in the "test table" admin tool',
        effect: 'GET /api/admin/integration/test-table/:tableName puts the address text straight into a database query. Only admins can call it, but a plain admin can use it to work out data they are not allowed to see, such as the super-admin\'s password hash, one character at a time.' });
    for (const u of ['dashboard-data', 'system-status', 'system-logs']) await expect(`GET /api/admin/integration/${u}`, 200, call('GET', `/api/admin/integration/${u}`, { token: admin }));
    for (const u of ['admin-panel-urls', 'metrics', 'events', 'stats', 'realtime-stats', 'service-health', 'preset-commands', 'pm2-list', 'logs']) await expect(`GET /api/system/${u}`, 200, call('GET', `/api/system/${u}`, { token: admin }));
    const SLOW = { level: 'Medium', title: 'The live server figures take seconds to answer', effect: 'The Ops Center page asks for them every 5 seconds, so slow answers pile up while it is open.' };
    const figures = () => call('GET', '/api/system/realtime-stats', { token: admin });
    await expect('Live server figures answer within 1.5 seconds', 200, figures(), SLOW, (d, r) => (r.ms < 1500 ? true : `took ${(r.ms / 1000).toFixed(1)} s`));
    await expect('Live server figures are measured', 200, figures(), null, (d) => d.cpuUsage >= 0 && d.cpuUsage <= 100 && Math.abs(d.ram.totalGB - os.totalmem() / 2 ** 30) < 0.1 && d.ram.usagePercent > 0);
    await expect('Add a metric', 201, call('POST', '/api/system/metrics', { token: admin, body: { name: 'cpu', value: 1 } }));
    await expect('Add a system event', 201, call('POST', '/api/system/events', { token: admin, body: { type: 'info', title: 'Test' } }));
    await expect('Update an admin panel link', 200, call('POST', '/api/system/admin-panel-urls', { token: admin, body: { key: 'test', url: 'http://localhost' } }));
    await expect('Unknown server command is refused', 400, call('POST', '/api/system/run-command', { token: admin, body: { commandId: 'nope' } }));
    await expect('Unknown legacy command is refused', 400, call('POST', '/api/system/command', { token: admin, body: { action: 'nope' } }));

    // ----- Internal tools -----
    section('Internal tools: CRM');
    const T = { token: admin };
    const client = (await expect('Create a client', 201, call('POST', '/api/clients', { ...T, body: { fullName: 'Client A', phone: '1', email: 'c@example.test' } }))).data;
    await expect('Client without a name is refused', 400, call('POST', '/api/clients', { ...T, body: {} }), CRASH('Creating a client without a name.'));
    await expect('List clients', 200, call('GET', '/api/clients', T), null, (d) => d.length === 1);
    await expect('Read a client', 200, call('GET', `/api/clients/${client.id}`, T));
    await expect('Update a client', 200, call('PUT', `/api/clients/${client.id}`, { ...T, body: { fullName: 'Client B', phone: '1', email: 'c@example.test' } }));
    const project = (await expect('Create a project', 201, call('POST', '/api/projects', { ...T, body: { client_id: client.id, name: 'Project A' } }))).data;
    await expect('List projects', 200, call('GET', '/api/projects', T), null, (d) => d.length === 1);
    await expect('Update a project', 200, call('PUT', `/api/projects/${project.id}`, { ...T, body: { client_id: client.id, name: 'Project B', status: 'active' } }));
    const task = (await expect('Create a task', 201, call('POST', '/api/tasks', { ...T, body: { project_id: project.id, user_id: 1, title: 'Task A' } }))).data;
    await expect('List tasks', 200, call('GET', '/api/tasks', T), null, (d) => d.length === 1);
    await expect('Tasks of one person', 200, call('GET', '/api/tasks/user/1', T), null, (d) => d.length === 1);
    await expect('Update a task', 200, call('PUT', `/api/tasks/${task.id}`, { ...T, body: { project_id: project.id, title: 'Task B', status: 'done' } }));
    await expect('Record income', 201, call('POST', '/api/transactions', { ...T, body: { project_id: project.id, amount: 500, type: 'income' } }));
    await expect('List transactions', 200, call('GET', '/api/transactions', T), null, (d) => d.length === 1);
    await expect('Income is added to the project', 200, call('GET', `/api/projects/${project.id}`, T), null, (d) => d.revenue === 500);
    const emp = (await expect('Create an employee', 201, call('POST', '/api/employees', { ...T, body: { name: 'Emp', email: 'emp@example.test', skills: ['js'] } }))).data;
    await expect('Duplicate employee email is refused', 409, call('POST', '/api/employees', { ...T, body: { name: 'Emp', email: 'emp@example.test' } }));
    await expect('List employees', 200, call('GET', '/api/employees', T), null, (d) => d[0].skills[0] === 'js');
    await expect('Read an employee', 200, call('GET', `/api/employees/${emp.id}`, T));
    await expect('Update an employee', 200, call('PUT', `/api/employees/${emp.id}`, { ...T, body: { name: 'Emp 2', skills: [], social_links: {} } }));
    await expect('Mark attendance', 201, call('POST', '/api/attendance', { ...T, body: { employee_id: emp.id, date: today, status: 'present' } }));
    await expect('Marking the same day again updates it', 200, call('POST', '/api/attendance', { ...T, body: { employee_id: emp.id, date: today, status: 'half-day' } }));
    await expect('List attendance', 200, call('GET', '/api/attendance', T), null, (d) => d.length === 1);
    await expect('Attendance of one employee', 200, call('GET', `/api/attendance/employee/${emp.id}`, T), null, (d) => d.length === 1);
    await expect('Delete a task', 200, call('DELETE', `/api/tasks/${task.id}`, T));
    await expect('Delete a project', 200, call('DELETE', `/api/projects/${project.id}`, T));
    await expect('Delete a client', 200, call('DELETE', `/api/clients/${client.id}`, T));
    await expect('Delete an employee', 200, call('DELETE', `/api/employees/${emp.id}`, T));

    section('Internal tools: brand and calendar');
    await expect('Persona needs a brand first', 404, call('POST', '/api/personas', { ...T, body: { name: 'P' } }));
    await expect('Save a brand', 200, call('POST', '/api/brandpilot/brand', { ...T, body: { name: 'Brand', keywords: ['a'], bannedWords: [] } }));
    const brand = (await expect('Read the brand', 200, call('GET', '/api/brandpilot/brand', T), null, (d) => d.keywords[0] === 'a')).data;
    await expect('Save brand settings', 200, call('POST', '/api/brandpilot/settings', { ...T, body: { enableN8n: true } }));
    await expect('Read brand settings', 200, call('GET', '/api/brandpilot/settings', T), null, (d) => d.enableN8n === 1);
    await expect('Create a persona', 201, call('POST', '/api/brandpilot/personas', { ...T, body: { name: 'P', traits: ['x'] } }));
    await expect('Create a persona (second address)', 201, call('POST', '/api/personas', { ...T, body: { name: 'P2', traits: ['x'] } }));
    for (const u of ['/api/brandpilot/personas', '/api/personas']) await expect(`GET ${u}`, 200, call('GET', u, T), null, (d) => d.length === 2);
    await expect('Create a campaign', 201, call('POST', '/api/campaigns', { ...T, body: { brand_id: brand.id, name: 'C' } }));
    await expect('List campaigns', 200, call('GET', '/api/campaigns', T), null, (d) => d.length === 1);
    const cal = {
        tasks: { title: 'T' }, goals: { type: 'year', description: 'G' }, health: { date: today, sleepHours: 7, mood: 4, energy: 4 },
        reflections: { date: today, text: 'R', wins: ['w'], blockers: [] }, planner: { startTime: '09:00', endTime: '10:00', activity: 'A', day: 'Mon' }, notes: { title: 'N', content: 'C', tags: ['t'] }
    };
    for (const [name, body] of Object.entries(cal)) {
        const made = (await expect(`Calendar ${name}: create`, 201, call('POST', `/api/calendar/${name}`, { ...T, body }))).data;
        await expect(`Calendar ${name}: list`, 200, call('GET', `/api/calendar/${name}`, T), null, (d) => d.length === 1);
        if (['goals', 'health', 'reflections', 'notes'].includes(name)) await expect(`Calendar ${name}: update`, 200, call('PUT', `/api/calendar/${name}/${made?.id}`, { ...T, body }));
        if (['tasks', 'planner', 'notes'].includes(name)) await expect(`Calendar ${name}: delete`, 200, call('DELETE', `/api/calendar/${name}/${made?.id}`, T));
    }
    await expect('Calendar projects: list', 200, call('GET', '/api/calendar/projects', T));
    const cp = (await expect('Calendar projects: create', 201, call('POST', '/api/calendar/projects', { ...T, body: { name: 'CP' } }), {
        level: 'Low', title: 'Projects cannot be created from the calendar', effect: 'POST /api/calendar/projects always fails, because every project needs a client and this form does not send one. Creating projects through /api/projects works.' })).data;
    await expect('Calendar projects: update', 200, call('PUT', `/api/calendar/projects/${cp?.id}`, { ...T, body: { name: 'CP 2' } }));

    const ghosts = {
        'DELETE /api/launches': 0, 'DELETE /api/announcements': 0, 'DELETE /api/blog': 0, 'DELETE /api/media': 0, 'DELETE /api/tickets': 0,
        'PUT /api/admin/branches': { name: 'x' }, 'DELETE /api/admin/branches': 0, 'PUT /api/admin/user-groups': { name: 'x' }, 'DELETE /api/admin/user-groups': 0,
        'PUT /api/promos': { value: 5 }, 'DELETE /api/promos': 0, 'DELETE /api/products': 0, 'PUT /api/admin/products/enhanced': { name: 'x', price: 1 },
        'PUT /api/clients': { fullName: 'x', phone: '1', email: 'x@example.test' }, 'DELETE /api/clients': 0,
        'PUT /api/projects': { client_id: 1, name: 'x' }, 'DELETE /api/projects': 0, 'PUT /api/tasks': { title: 'x' }, 'DELETE /api/tasks': 0,
        'PUT /api/employees': { name: 'x', skills: [], social_links: {} }, 'DELETE /api/employees': 0,
        'PUT /api/calendar/goals': cal.goals, 'PUT /api/calendar/health': cal.health, 'PUT /api/calendar/reflections': cal.reflections, 'PUT /api/calendar/notes': cal.notes,
        'PUT /api/calendar/projects': { name: 'x' }, 'DELETE /api/calendar/tasks': 0, 'DELETE /api/calendar/planner': 0, 'DELETE /api/calendar/notes': 0
    };
    const wrongGhosts = [];
    for (const [key, body] of Object.entries(ghosts)) {
        const [method, url] = key.split(' ');
        const r = await call(method, `${url}/999999`, { ...T, body: body || undefined });
        if (r.status !== 404 || !r.data?.message) wrongGhosts.push(`${key} ${short(r)}`);
    }
    check(`${Object.keys(ghosts).length} more updates and deletes answer 404 for an unknown id`, !wrongGhosts.length, wrongGhosts.join(', '), GHOST(wrongGhosts.join(', ')));
    await expect('Delete a promo code', 200, call('DELETE', `/api/promos/${promo.id}`, { token: pm }));

    // ----- Limits and production mode -----
    section('Production mode and rate limits');
    const weak = await extra.weak;
    check('Refuses to start with a weak JWT secret', weak.exited !== null, 'the server started');
    const prod = await extra.prod;
    if (!check('Starts in production mode', prod.exited === null, prod.log.slice(-300))) return;
    const P = { server: prod };
    const prodAdmin = (await login(ADMIN.email, ADMIN.password, P)).data?.token;
    await expect('Server commands are off', 403, call('POST', '/api/system/run-command', { ...P, token: prodAdmin, body: { commandId: 'nope' } }));
    await expect('Error details are hidden from visitors', 500, call('GET', '/api/admin/products/enhanced?limit=abc', { ...P, token: prodAdmin }), null, (d) => !/sqlite/i.test(JSON.stringify(d)));
    await expect('HTTPS-only header is sent', 200, call('GET', '/api/products', P), null, (d, r) => !!r.headers.get('strict-transport-security'));
    await call('POST', '/api/admin/branches', { ...P, token: prodAdmin, body: { name: 'B' } });
    await expect('A refused change still says why', [400, 409], call('POST', '/api/admin/branches', { ...P, token: prodAdmin, body: { name: 'C', manager_id: 999999 } }), null, (d) => !!d.message && !/sqlite|constraint/i.test(d.message));
    await expect('Restart is refused when server commands are off', 403, call('POST', '/api/admin/system-settings/restart-system', { ...P, token: prodAdmin }));
    await expect('Sample data cannot be added to the live site', 403, call('POST', '/api/admin/integration/create-sample-data', { ...P, token: prodAdmin }));
    await expect('2-step cannot be required while email is not set up', 400, call('PUT', '/api/admin/system-settings', { ...P, token: prodAdmin, body: { security: { require2FA: true } } }));
    const pm2 = await extra.pm2;
    const M = { server: pm2 };
    await expect('Restart button answers under PM2', 200, call('POST', '/api/admin/system-settings/restart-system', { ...M, token: (await login(ADMIN.email, ADMIN.password, M)).data?.token }));
    for (let i = 0; i < 50 && pm2.exited === null; i++) await new Promise((r) => setTimeout(r, 100));
    check('The server then stops, so that PM2 starts it again', pm2.exited === 0, `exit code ${pm2.exited}`);
    let limited = 0;
    for (let i = 0; i < 25 && !limited; i++) if ((await login('nobody@example.test', 'x', P)).status === 429) limited = i + 1;
    check('Repeated sign-in attempts are blocked, even with a faked address', limited > 0, 'never blocked');
    limited = 0;
    for (let i = 0; i < 15 && !limited; i++) if ((await call('POST', '/api/newsletter/subscribe', { ...P, body: { email: `n${i}@example.test` } })).status === 429) limited = i + 1;
    check('Form flooding is blocked', limited > 0, 'never blocked');

    section('Stability');
    if (process.platform === 'win32') { // read in the background since the first request for the figures
        let cacheMB = null;
        for (let i = 0; i < 40 && cacheMB === null; i++) {
            cacheMB = (await call('GET', '/api/system/realtime-stats', { token: admin })).data?.ram?.cacheMB ?? null;
            if (cacheMB === null) await new Promise((r) => setTimeout(r, 250));
        }
        check('The memory cache figure follows once Windows has read it', cacheMB > 0, 'still empty after 20 seconds');
    }
    check('The server never crashed or logged an uncaught error', main.exited === null && !/unhandled rejection|uncaught/i.test(main.log), main.log.match(/.*(unhandled rejection|uncaught).*/i)?.[0] || 'server stopped');
}

// Runs the automatic-backup rule itself, with made-up settings and times, because the server only checks once an hour.
async function checkBackupSchedule() {
    const load = (file) => import(pathToFileURL(path.join(copyBackend, file)).href);
    const { loadSiteSettings } = await load('config/site-settings.js');
    const { backupIfDue } = await load('services/backupSchedule.js');
    const saved = process.env.BACKUP_DIR;
    process.env.BACKUP_DIR = path.join(work, 'schedule');
    try {
        const db = (backup) => ({ get: async (sql, [key]) => (key === 'settings.backup' ? { value: JSON.stringify(backup) } : null), run: async (sql, [file]) => fs.writeFileSync(file, 'x') });
        const HOUR = 3600000;
        const run = async (backup, hours) => { const d = db(backup); await loadSiteSettings(d); return !!(await backupIfDue(d, Date.now() + hours * HOUR)); };
        const daily = { autoBackup: true, frequency: 'daily' }, weekly = { autoBackup: true, frequency: 'weekly' };
        const got = [await run({ autoBackup: false }, 0), await run(daily, 0), await run(daily, 5), await run(weekly, 30), await run(daily, 24)];
        check('Automatic backups run when due, and only then', got.join() === 'false,true,false,false,true', got.join(', '));
    } finally {
        if (saved === undefined) delete process.env.BACKUP_DIR; else process.env.BACKUP_DIR = saved;
    }
}

// ---------- Report ----------
function writeReport(started) {
    const failed = results.filter((r) => !r.ok);
    const real = routes.filter((r) => !r.shadowed);
    const hit = new Set(calls.filter((c) => !c.matrix).map((c) => routeFor(c.method, c.path)).filter(Boolean));
    const ids = [...new Set(real.map((r) => r.id))];
    const hitIds = new Set([...hit].map((r) => r.id));
    const missed = ids.filter((id) => !hitIds.has(id));
    const times = calls.filter((c) => !c.matrix).map((c) => c.ms).sort((a, b) => a - b);
    const at = (p) => Math.round(times[Math.min(times.length - 1, Math.floor(times.length * p))] || 0);
    const slow = [...calls].sort((a, b) => b.ms - a.ms).slice(0, 3).map((c) => `\`${c.method} ${c.path}\` (${(c.ms / 1000).toFixed(1)} s)`);

    const issues = new Map();
    for (const f of failed) {
        const i = f.issue || { level: 'Unsorted', title: f.name, effect: '' };
        const known = issues.get(i.title) || { ...i, effects: [], checks: [] };
        if (i.effect && !known.effects.includes(i.effect)) known.effects.push(i.effect);
        known.checks.push(f);
        issues.set(i.title, known);
    }
    const order = ['High', 'Medium', 'Low', 'Unsorted'];
    const sorted = [...issues.values()].sort((a, b) => order.indexOf(a.level) - order.indexOf(b.level));
    const cell = (s) => String(s).replace(/\|/g, '\\|').replace(/\n/g, ' ');
    const groups = [...new Set(results.map((r) => r.group))];

    const out = [];
    out.push('# API test report', '');
    out.push(`Run on ${started.toISOString().slice(0, 16).replace('T', ' ')} UTC with \`npm run script:test:api\`, on a temporary copy of the site with an empty database. The real database, uploads and email were not used.`, '');
    out.push('## Result', '');
    out.push(`**${results.length - failed.length} of ${results.length} checks passed; ${failed.length} failed.** The failures come from ${sorted.length} separate problems.`, '');
    out.push(`- Endpoints exercised: ${ids.length - missed.length} of ${ids.length}${missed.length ? ` (not covered: ${missed.map((m) => `\`${m}\``).join(', ')})` : ''}`);
    out.push(`- Response time: half of the requests answered within ${at(0.5)} ms, 95% within ${at(0.95)} ms. Slowest: ${slow.join(', ')}`, '');
    out.push('| Area | Passed | Failed |', '|---|---:|---:|');
    for (const g of groups) { const l = results.filter((r) => r.group === g); out.push(`| ${g} | ${l.filter((r) => r.ok).length} | ${l.filter((r) => !r.ok).length || ''} |`); }
    out.push('', '## Problems found', '');
    if (!sorted.length) out.push('None.', '');
    sorted.forEach((i, n) => {
        out.push(`### ${n + 1}. ${i.title} (${i.level})`, '');
        if (i.effects.length > 2) out.push(...i.effects.map((e) => `- ${e}`), '');
        else for (const e of i.effects) out.push(e, '');
        out.push('| Failed check | Result |', '|---|---|', ...i.checks.map((c) => `| ${cell(c.name)} | ${cell(c.actual)} |`), '');
    });
    out.push('## Not tested', '');
    out.push('- Sending real email (codes and offer letters) and a real Google sign-in: the test copy has no accounts for them.');
    out.push('- Signing in to a real mail server with the Test Email button.');
    out.push('- The preset server commands themselves (restart, free a port): they would act on this computer. Only their protection was tested.');
    out.push('- The hosted site, the existing data in the real database, and how the API holds up with many visitors at once.', '');
    out.push('## All checks', '');
    for (const g of groups) {
        out.push(`### ${g}`, '', '| | Check | Result |', '|---|---|---|');
        for (const r of results.filter((x) => x.group === g)) out.push(`| ${r.ok ? 'Pass' : '**Fail**'} | ${cell(r.name)} | ${cell(r.actual)} |`);
        out.push('');
    }
    fs.writeFileSync(REPORT, out.join('\n'));
    console.log(`\n${results.length - failed.length} of ${results.length} checks passed, ${failed.length} failed (${sorted.length} problems).`);
    console.log(`Endpoints exercised: ${ids.length - missed.length} of ${ids.length}${missed.length ? `; missed: ${missed.join(', ')}` : ''}`);
    console.log(`Report: ${REPORT} (${Math.round((Date.now() - started) / 1000)} s)`);
    return failed.length;
}

const started = new Date();
let exitCode = 1;
try {
    makeCopy();
    await run();
    exitCode = writeReport(started) ? 1 : 0;
} catch (error) {
    console.error('\nThe test stopped early, so no report was written:', error);
    if (main?.log) console.error(main.log.slice(-1500));
} finally {
    for (const s of servers) if (s.exited === null) { s.child.kill(); await new Promise((r) => { s.child.once('exit', r); }); }
    removeCopy();
}
process.exit(exitCode);
