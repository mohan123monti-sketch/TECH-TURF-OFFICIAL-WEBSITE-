// Website content that admins edit from the panel: projects, internship programmes, job openings.
// One definition per section drives the API checks, the admin form and the first-run seed.
import fs from 'fs';
import path from 'path';
import vm from 'vm';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '../../frontend/src/js/data');

// Field types understood by the admin form (frontend/admin/site-collection.js):
//   text, textarea, url, image, images (list of image paths), list (one item per line),
//   select (needs options), checkbox, icon (Lucide icon name)
export const COLLECTIONS = {
    projects: {
        label: 'Projects',
        singular: 'Project',
        permission: 'content',
        seedFile: 'projects-data.js',
        seedGlobal: 'TT_PROJECTS',
        statusLabels: { published: 'Shown on site', hidden: 'Hidden' },
        listColumns: ['status', 'division', 'year'],
        fields: [
            { key: 'title', label: 'Project name', type: 'text', required: true, max: 120 },
            { key: 'status', label: 'Stage', type: 'select', required: true, options: [['completed', 'Completed'], ['ongoing', 'Ongoing'], ['rnd', 'R&D']] },
            { key: 'division', label: 'Division', type: 'select', options: [['Web & Software', 'Web & Software'], ['Unify AI', 'Unify AI (AI & Technology)'], ['Product Development', 'Product Development'], ['Quinta (Aerospace)', 'Quinta (Aerospace)'], ['Trend Hive', 'Trend Hive (Marketing)']] },
            { key: 'year', label: 'Year', type: 'text', max: 40, placeholder: '2025 – 2026' },
            { key: 'summary', label: 'Short summary (card)', type: 'textarea', rows: 2, required: true, max: 400 },
            { key: 'description', label: 'Full description', type: 'textarea', rows: 7, max: 8000, help: 'Leave an empty line between paragraphs.' },
            { key: 'highlights', label: 'Highlights', type: 'list', max: 30, help: 'One per line.' },
            { key: 'technologies', label: 'Technologies used', type: 'list', max: 30, help: 'One per line.' },
            { key: 'images', label: 'Images', type: 'images', max: 12, help: 'The first image is the cover.' },
            { key: 'video', label: 'Video', type: 'url', max: 500, placeholder: 'YouTube link or /assets/videos/file.mp4' },
            { key: 'link', label: 'Link (live site, demo, more info)', type: 'url', max: 500 },
            { key: 'featured', label: 'Feature on the Home page', type: 'checkbox' }
        ]
    },
    internships: {
        label: 'Internships',
        singular: 'Internship programme',
        permission: 'content',
        seedFile: 'internships-data.js',
        seedGlobal: 'TT_INTERNSHIPS',
        statusLabels: { published: 'Accepting applications', hidden: 'Closed' },
        listColumns: ['text'],
        fields: [
            { key: 'title', label: 'Programme / domain', type: 'text', required: true, max: 80 },
            { key: 'text', label: 'One-line description', type: 'textarea', rows: 2, required: true, max: 300 },
            { key: 'icon', label: 'Icon', type: 'icon', max: 40, placeholder: 'globe', help: 'A Lucide icon name, e.g. globe, cpu, rocket. Shown when there is no image.' },
            { key: 'image', label: 'Card image', type: 'image', max: 500 }
        ]
    },
    careers: {
        label: 'Careers',
        singular: 'Job opening',
        permission: 'content',
        seedFile: 'careers-data.js',
        seedGlobal: 'TT_CAREERS',
        statusLabels: { published: 'Open', hidden: 'Closed' },
        listColumns: ['team', 'type', 'location'],
        fields: [
            { key: 'title', label: 'Job title', type: 'text', required: true, max: 120 },
            { key: 'team', label: 'Team', type: 'text', max: 60, placeholder: 'Web, AI, Quinta, Trend Hive…' },
            { key: 'type', label: 'Job type', type: 'select', options: [['Full-time', 'Full-time'], ['Part-time', 'Part-time'], ['Contract', 'Contract'], ['Freelance', 'Freelance']] },
            { key: 'location', label: 'Location', type: 'text', max: 80, placeholder: 'Coimbatore / Remote' },
            { key: 'experience', label: 'Experience', type: 'text', max: 60, placeholder: '1–3 years' },
            { key: 'summary', label: 'Summary', type: 'textarea', rows: 3, required: true, max: 1000 },
            { key: 'requirements', label: 'Requirements', type: 'list', max: 30, help: 'One per line.' }
        ]
    }
};

export const STATUSES = ['published', 'hidden'];

export const slugify = (value) => String(value || '')
    .toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);

export const isSafeLink = (v) => /^(https?:\/\/|\/(?!\/)|#|mailto:|tel:)/i.test(v);

// Returns { data } with only known, cleaned fields, or { error }.
export function cleanEntry(collection, input) {
    const def = COLLECTIONS[collection];
    const data = {};
    for (const f of def.fields) {
        let v = input?.[f.key];
        if (f.type === 'checkbox') { data[f.key] = v === true || v === 'true' || v === 1 || v === 'on'; continue; }
        if (f.type === 'list' || f.type === 'images') {
            const items = (Array.isArray(v) ? v : String(v || '').split('\n'))
                .map(x => String(x).trim()).filter(Boolean);
            if (items.length > f.max) return { error: `${f.label}: at most ${f.max} items.` };
            if (items.some(x => x.length > 500)) return { error: `${f.label}: one of the items is too long.` };
            if (f.type === 'images' && items.some(x => !isSafeLink(x))) return { error: `${f.label}: use a full https:// link or a site path starting with /.` };
            data[f.key] = items;
            continue;
        }
        v = String(v ?? '').trim();
        if (f.required && !v) return { error: `${f.label} is required.` };
        if (f.max && v.length > f.max) return { error: `${f.label} is too long (max ${f.max} characters).` };
        if (v && f.type === 'select' && !f.options.some(([value]) => value === v)) return { error: `${f.label}: pick one of the listed options.` };
        if (v && (f.type === 'url' || f.type === 'image') && !isSafeLink(v)) return { error: `${f.label}: use a full https:// link or a site path starting with /.` };
        if (v && f.type === 'icon' && !/^[a-z0-9-]+$/.test(v)) return { error: `${f.label}: use a Lucide icon name such as "globe".` };
        data[f.key] = v;
    }
    return { data };
}

// Public shape: the stored fields plus `id` (the slug the site uses in links).
export const toPublic = (row) => ({ ...safeParse(row.data), id: row.slug });
export const toAdmin = (row) => ({
    id: row.id, slug: row.slug, status: row.status, sort_order: row.sort_order,
    created_at: row.created_at, updated_at: row.updated_at, data: safeParse(row.data)
});
function safeParse(text) { try { return JSON.parse(text) || {}; } catch { return {}; } }

export async function uniqueSlug(db, collection, wanted, exceptId = null) {
    const base = slugify(wanted) || collection.slice(0, -1);
    let slug = base, n = 2;
    // eslint-disable-next-line no-await-in-loop
    while (await db.get('SELECT id FROM site_entries WHERE collection = ? AND slug = ? AND id IS NOT ?', [collection, slug, exceptId])) {
        slug = `${base}-${n++}`;
    }
    return slug;
}

// What one of the website's data files (frontend/src/js/data) puts on `window`.
export function readDataFile(file) {
    const code = fs.readFileSync(path.join(DATA_DIR, file), 'utf8');
    const sandbox = { window: {} };
    vm.runInNewContext(code, sandbox, { timeout: 1000 });
    return sandbox.window;
}

// The starting content, from the site's own data file (window.TT_… = [...]).
function readSeed(def) {
    try {
        const list = readDataFile(def.seedFile)[def.seedGlobal];
        return Array.isArray(list) ? list : [];
    } catch (error) {
        console.warn(`[site] Could not read starting content from ${def.seedFile}: ${error.message}`);
        return [];
    }
}

// Copy the starting content into the database once per section. A marker in
// system_settings stops it coming back after an admin deletes every entry.
let seeding = null;
export function ensureSiteSeed(db) {
    if (!seeding) seeding = seedAll(db).catch((error) => { seeding = null; throw error; });
    return seeding;
}
async function seedAll(db) {
    for (const [name, def] of Object.entries(COLLECTIONS)) {
        const key = `site_seeded_${name}`;
        // eslint-disable-next-line no-await-in-loop
        if (await db.get('SELECT 1 FROM system_settings WHERE key = ?', [key])) continue;
        const items = readSeed(def);
        for (const [i, item] of items.entries()) {
            const { data, error } = cleanEntry(name, item);
            if (error) { console.warn(`[site] Skipped a starting ${def.singular.toLowerCase()}: ${error}`); continue; }
            // eslint-disable-next-line no-await-in-loop
            const slug = await uniqueSlug(db, name, item.id || data.title);
            // eslint-disable-next-line no-await-in-loop
            await db.run('INSERT INTO site_entries (collection, slug, data, status, sort_order) VALUES (?, ?, ?, ?, ?)',
                [name, slug, JSON.stringify(data), 'published', i]);
        }
        // eslint-disable-next-line no-await-in-loop
        await db.run("INSERT OR IGNORE INTO system_settings (key, value, description, category) VALUES (?, ?, ?, 'system')",
            [key, new Date().toISOString(), `Starting ${def.label.toLowerCase()} copied from ${def.seedFile}`]);
    }
}
