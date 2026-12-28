
import { hasPermission } from '../config/roles.js';

/** Whether visitors may see it: Active, and between its dates (an empty date is no limit, an unreadable one hides it). */
export const isPublicAnnouncement = (a, now = new Date()) =>
    String(a.status).toLowerCase() === 'active'
    && (!a.startDate || new Date(a.startDate) <= now)
    && (!a.endDate || new Date(a.endDate) >= now);

/** Staff who edit content get every announcement, everyone else only the public ones. */
export const getAllAnnouncements = async (req, res) => {
    try {
        const announcements = await req.db.all('SELECT * FROM announcements ORDER BY created_at DESC');
        const isEditor = hasPermission(req.user?.role, 'content');
        res.json(isEditor ? announcements : announcements.filter(a => isPublicAnnouncement(a)));
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

export const createAnnouncement = async (req, res) => {
    const { title, content, type, status, priority, notifyUsers, startDate, endDate, pages } = req.body;
    if (!String(title ?? '').trim() || !String(content ?? '').trim()) return res.status(400).json({ message: 'Title and content are required' });
    try {
        const result = await req.db.run(
            'INSERT INTO announcements (title, content, type, status, priority, notifyUsers, startDate, endDate, pages) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [title, content, type, status || 'active', priority || 'medium', notifyUsers ? 1 : 0, startDate, endDate, pages]
        );
        const newAnnouncement = await req.db.get('SELECT * FROM announcements WHERE id = ?', [result.lastID]);

        if (notifyUsers && isPublicAnnouncement(newAnnouncement)) { // goes to every open page, visitors included
            req.app.get('io')?.emit('announcement:new', newAnnouncement);
        }

        res.status(201).json(newAnnouncement);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

export const updateAnnouncement = async (req, res) => {
    const { notifyUsers } = req.body;
    try {
        const existing = await req.db.get('SELECT * FROM announcements WHERE id = ?', [req.params.id]);
        if (!existing) return res.status(404).json({ message: 'Announcement not found' });
        const { title, content, type, startDate, endDate, pages, ...rest } = { ...existing, ...req.body }; // a field left out keeps its value
        if (!String(title ?? '').trim() || !String(content ?? '').trim()) return res.status(400).json({ message: 'Title and content are required' });
        await req.db.run(
            'UPDATE announcements SET title=?, content=?, type=?, status=?, priority=?, notifyUsers=?, startDate=?, endDate=?, pages=? WHERE id=?',
            [
                title,
                content,
                type,
                rest.status ?? existing.status ?? 'active',
                rest.priority ?? existing.priority ?? 'medium',
                notifyUsers ?? existing.notifyUsers ?? 1,
                startDate,
                endDate,
                pages,
                req.params.id
            ]
        );
        const updated = await req.db.get('SELECT * FROM announcements WHERE id = ?', [req.params.id]);

        if (notifyUsers && updated && isPublicAnnouncement(updated)) {
            req.app.get('io')?.emit('announcement:updated', updated);
        }

        res.json(updated);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

export const deleteAnnouncement = async (req, res) => {
    try {
        const existing = await req.db.get('SELECT * FROM announcements WHERE id = ?', [req.params.id]);
        if (!existing) return res.status(404).json({ message: 'Announcement not found' });
        await req.db.run('DELETE FROM announcements WHERE id = ?', [existing.id]);

        req.app.get('io')?.emit('announcement:deleted', { id: String(existing.id) });

        res.json({ message: 'Announcement deleted' });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};
