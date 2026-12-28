// Text, images and links on the website's pages that staff can change without touching the code.
//
// The pages stay as they are in frontend/. An edit is stored as { kind, from, to }: `from` is what the
// code says, `to` is what visitors should see. frontend/src/js/core/layout.js swaps them in on the page.
// Because the original always stays in the code, removing an edit brings the original back.
//
//   kind 'text'    a piece of text                       'link'    where a link goes
//   kind 'image'   an image's address                    'social'  a contact link; `from` is its id in TT_SOCIAL_LINKS
import fs from 'fs';
import path from 'path';
import vm from 'vm';
import { fileURLToPath } from 'url';
import { parse, parseFragment } from 'parse5';
import { isSafeLink } from './site-collections.js';

const FRONTEND = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../frontend');
const LAYOUT_FILE = path.join(FRONTEND, 'src/js/core/layout.js');

export const SITE = 'site'; // the header, footer and contact links shared by every page
const NOT_EDITABLE = new Set(['404', '500', 'about']); // error pages don't load layout.js; About Us has its own editor
const KINDS = ['text', 'image', 'link', 'social'];
const MAX_ITEMS = 400;
const MAX_TEXT = 5000;

const collapse = (text) => String(text ?? '').replace(/\s+/g, ' ').trim();
// Some pages start with an invisible mark (BOM). Left in, the parser would take their tab title for page text.
const read = (file) => fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');

// ---------- Which pages ----------
const fileOf = (page) => (page === 'index' ? path.join(FRONTEND, 'index.html') : path.join(FRONTEND, 'pages', `${page}.html`));

export function listPages() {
    const names = fs.readdirSync(path.join(FRONTEND, 'pages'))
        .filter((name) => name.endsWith('.html')).map((name) => name.slice(0, -5))
        .filter((name) => !NOT_EDITABLE.has(name)).sort();
    const titleOf = (page) => {
        const title = collapse((read(fileOf(page)).match(/<title>([^<]*)<\/title>/i) || [])[1]).replace(/&amp;/g, '&');
        return title.split(/\s[|–-]\s/).find((part) => part && part !== 'Tech Turf') || page;
    };
    return [
        { page: SITE, title: 'Header, footer & contact links', path: '/' },
        { page: 'index', title: 'Home', path: '/index.html' },
        ...names.map((page) => ({ page, title: titleOf(page), path: `/pages/${page}.html` }))
    ];
}

export const isPage = (page) => page === SITE || page === 'index' ||
    (/^[a-z0-9-]{1,60}$/.test(page) && !NOT_EDITABLE.has(page) && fs.existsSync(fileOf(page)));

// ---------- Finding what can be edited ----------
const SKIP_TAGS = new Set(['script', 'style', 'noscript', 'template', 'svg', 'textarea', 'iframe', 'canvas']);
const SKIP_IDS = new Set(['header-container', 'footer-container']);
const TAG_LABELS = {
    h1: 'Main heading', h2: 'Heading', h3: 'Heading', h4: 'Heading', p: 'Paragraph', a: 'Link text',
    button: 'Button', label: 'Form label', li: 'List item', option: 'Choice', summary: 'Question', th: 'Table heading', td: 'Table text'
};
const HOLE = '\uE000'; // stands in for ${...} in a script's HTML; such text changes by itself, so it is not offered

const attr = (node, name) => node.attrs?.find((a) => a.name === name)?.value;
const isEditableLink = (href) => !!href && !href.includes(HOLE) && !/^(#|javascript:)/i.test(href);

// Collects items without repeats: the same text twice on a page is one item, and changes in both places.
function collector() {
    const items = new Map();
    return {
        add(kind, from, group, label) {
            if (kind === 'text' ? !/[\p{L}\p{N}]/u.test(from) || from.includes(HOLE) || from.length > MAX_TEXT : !from || from.includes(HOLE)) return;
            const key = `${kind}|${from}`;
            const known = items.get(key);
            if (known) known.count += 1;
            else items.set(key, { kind, from, group, label, count: 1 });
        },
        list: () => [...items.values()]
    };
}

const textOf = (node) => (node.nodeName === '#text' ? node.value : (node.childNodes || []).map(textOf).join(' '));

function findHeading(node) {
    for (const child of node.childNodes || []) {
        if (SKIP_TAGS.has(child.nodeName)) continue;
        if (/^h[1-3]$/.test(child.nodeName)) { const text = collapse(textOf(child)); if (text) return text; }
        const inner = findHeading(child);
        if (inner) return inner;
    }
    return '';
}

function walkHtml(node, out, group, label = 'Text') {
    for (const child of node.childNodes || []) {
        const tag = child.nodeName;
        if (tag === '#text') { out.add('text', collapse(child.value), group, label); continue; }
        if (SKIP_TAGS.has(tag) || SKIP_IDS.has(attr(child, 'id'))) continue;
        const section = ['section', 'form', 'dialog'].includes(tag) || attr(child, 'role') === 'dialog';
        const here = (section && findHeading(child)) || group;
        if (tag === 'img') out.add('image', attr(child, 'src'), here, collapse(attr(child, 'alt')) || 'Image');
        if (tag === 'a' && isEditableLink(attr(child, 'href'))) out.add('link', attr(child, 'href'), here, collapse(textOf(child)) || 'Link');
        walkHtml(child, out, here, TAG_LABELS[tag] || label);
    }
}

// Pages also build cards from lists written in their scripts: const SERVICES = [{ title: '…', text: '…' }].
// Returns each such list as real values (or its source text when it refers to other code).
function listsInScript(code) {
    const lists = [];
    const start = /\bconst\s+([A-Za-z_$][\w$]*)\s*=\s*(?=[[{])/g;
    for (let m = start.exec(code); m; m = start.exec(code)) {
        const from = start.lastIndex;
        let depth = 0, quote = '', end = -1;
        for (let i = from; i < code.length; i++) {
            const c = code[i];
            if (quote) { if (c === '\\') i++; else if (c === quote) quote = ''; continue; }
            if (c === '/' && code[i + 1] === '/') { const nl = code.indexOf('\n', i); if (nl < 0) break; i = nl; continue; }
            if (c === '"' || c === "'" || c === '`') quote = c;
            else if ('[{('.includes(c)) depth++;
            else if (']})'.includes(c) && --depth === 0) { end = i + 1; break; }
        }
        if (end < 0) continue;
        const source = code.slice(from, end);
        let value;
        try { value = vm.runInNewContext(`(${source})`, Object.create(null), { timeout: 200 }); } catch { value = undefined; }
        lists.push({ name: m[1], source, value });
    }
    return lists;
}

const NOT_TEXT = new Set(['id', 'icon', 'key', 'value', 'color', 'src', 'type', 'titlekey', 'map_coords', 'slug', 'class', 'cls']);
const NOT_TEXT_LIST = /(colou?r|icon)s?(map)?$/i; // statusColors, iconMap: names for the code, never shown as text
const sampleImage = (name) => (name.startsWith('/') ? name : `/assets/images/samples/${name}.svg`);

function addListValues(value, out, group, key = '', title = '') {
    if (typeof value === 'string') {
        const k = key.toLowerCase();
        if (/images?$/.test(k) || k === 'img' || k === 'logo') out.add('image', value && sampleImage(value), group, title ? `${title} image` : 'Card image');
        else if (k === 'href' || k.endsWith('link')) { if (isEditableLink(value) && isSafeLink(value)) out.add('link', value, group, title || 'Link'); }
        else if (!NOT_TEXT.has(k)) out.add('text', collapse(value), group, title && k !== 'title' && k !== 'name' ? `${title}: ${k}` : 'Card title');
    } else if (Array.isArray(value)) {
        value.forEach((v) => addListValues(v, out, group, key === 'IMAGES' ? key : (typeof v === 'string' ? 'item' : ''), title));
    } else if (value && typeof value === 'object') {
        const name = collapse(value.title || value.name || value.label || '') || title;
        for (const [k, v] of Object.entries(value)) addListValues(v, out, group, /^images?$/i.test(key) ? key : k, name);
    }
}

function addScriptLists(code, out, groupOf, only = null) {
    for (const { name, source, value } of listsInScript(code)) {
        if (only ? !only.includes(name) : NOT_TEXT_LIST.test(name)) continue;
        const group = groupOf(name);
        if (value !== undefined) {
            addListValues(value, out, group, /IMAGES$/.test(name) ? 'images' : '');
        } else {
            // Mixed with other code: pick out the plain strings only.
            for (const m of source.matchAll(/\b(title|text|note|label|desc)\s*:\s*'((?:[^'\\\n]|\\.)*)'/g)) {
                out.add('text', collapse(m[2].replace(/\\(.)/g, '$1')), group, m[1] === 'title' ? 'Card title' : 'Card text');
            }
        }
    }
}

const niceName = (name) => {
    const words = name.replace(/^(HOME|TH|Q)_/, '').replace(/_/g, ' ').toLowerCase();
    return `Cards: ${words}`;
};

function pageItems(page) {
    const doc = parse(read(fileOf(page)));
    const body = doc.childNodes.find((n) => n.nodeName === 'html').childNodes.find((n) => n.nodeName === 'body');
    const out = collector();
    walkHtml(body, out, 'Top of the page');
    const scripts = [];
    (function find(node) {
        for (const child of node.childNodes || []) {
            if (child.nodeName === 'script' && !attr(child, 'src') && !/json/.test(attr(child, 'type') || '')) scripts.push(textOf(child));
            else find(child);
        }
    })(body);
    scripts.forEach((code) => addScriptLists(code, out, niceName));
    return out.list();
}

export const socialLinks = () => listsInScript(read(LAYOUT_FILE)).find((l) => l.name === 'TT_SOCIAL_LINKS')?.value || [];

function siteItems() {
    const code = read(LAYOUT_FILE);
    const out = collector();
    addScriptLists(code, out, (name) => (name === 'NAV_ITEMS' ? 'Header menu' : 'Footer links'), ['NAV_ITEMS', 'FOOTER_COLUMNS']);
    const footer = (code.match(/const footerHTML = `([\s\S]*?)`;/) || [])[1] || '';
    walkHtml(parseFragment(footer.replace(/\$\{[^}]*\}/g, HOLE)), out, 'Footer');
    const social = socialLinks().map((l) => ({ kind: 'social', from: l.id, group: 'Contact links', label: l.label, original: l.href || '', count: 1 }));
    return [...social, ...out.list()];
}

const cache = new Map(); // file modification times -> items, so opening the editor doesn't re-read unchanged pages
/** Forgets what was read from the page files. Returns how many pages that was. */
export function clearPageCache() {
    const pages = cache.size;
    cache.clear();
    return pages;
}
export function findItems(page) {
    const file = page === SITE ? LAYOUT_FILE : fileOf(page);
    const stamp = fs.statSync(file).mtimeMs;
    const hit = cache.get(page);
    if (hit?.stamp === stamp) return hit.items;
    const items = page === SITE ? siteItems() : pageItems(page);
    cache.set(page, { stamp, items });
    return items;
}

// ---------- Saved edits (page_content table, one row per page) ----------
const rowId = (page) => `text-${page}`;

export async function loadEdits(db, page) {
    const row = await db.get('SELECT content, updated_at FROM page_content WHERE page_id = ?', [rowId(page)]);
    let items = [];
    try { items = JSON.parse(row?.content || '{}').items || []; } catch { items = []; }
    return { items, updatedAt: row?.updated_at || null };
}

export async function editCounts(db) {
    const rows = await db.all("SELECT page_id, content, updated_at FROM page_content WHERE page_id LIKE 'text-%'");
    return Object.fromEntries(rows.map((row) => {
        let count = 0;
        try { count = JSON.parse(row.content).items.length; } catch { count = 0; }
        return [row.page_id, { count, updatedAt: row.updated_at }];
    }));
}
export const countFor = (counts, page) => counts[rowId(page)] || { count: 0, updatedAt: null };

/** Returns { items } ready to store, or { error }. */
export function cleanEdits(page, input) {
    if (!Array.isArray(input)) return { error: 'Send the changes as a list.' };
    if (input.length > MAX_ITEMS) return { error: `A page can have at most ${MAX_ITEMS} changes.` };
    const items = new Map();
    for (const raw of input) {
        const kind = raw?.kind;
        if (!KINDS.includes(kind) || typeof raw.from !== 'string' || typeof raw.to !== 'string') return { error: 'One of the changes is incomplete.' };
        const from = collapse(raw.from), to = collapse(raw.to);
        if (!from) return { error: 'One of the changes has no original.' };
        if (from.length > MAX_TEXT || to.length > MAX_TEXT) return { error: `Text can be at most ${MAX_TEXT} characters.` };
        if (kind === 'social') {
            if (page !== SITE || !socialLinks().some((l) => l.id === from)) return { error: 'Unknown contact link.' };
            if (to && !isSafeLink(to)) return { error: `${from}: start with https://, mailto: or tel:` };
        } else if (kind !== 'text') {
            if (!to || !isSafeLink(to)) return { error: `${kind === 'image' ? 'Images' : 'Links'} need a full https:// address or a site path starting with /.` };
        }
        if (kind !== 'social' && from === to) continue;
        items.set(`${kind}|${from}`, { kind, from, to });
    }
    return { items: [...items.values()] };
}

export async function saveEdits(db, page, items) {
    const id = rowId(page);
    if (!items.length) await db.run('DELETE FROM page_content WHERE page_id = ?', [id]);
    else {
        await db.run(`INSERT INTO page_content (page_id, content) VALUES (?, ?)
            ON CONFLICT(page_id) DO UPDATE SET content = excluded.content, updated_at = CURRENT_TIMESTAMP`, [id, JSON.stringify({ items })]);
    }
    return loadEdits(db, page);
}
