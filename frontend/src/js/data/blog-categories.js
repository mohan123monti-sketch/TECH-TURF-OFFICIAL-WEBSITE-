/**
 * Blog / Updates sections.
 *
 * Each section groups one or more post categories chosen in the admin panel
 * (Admin → Content → Blog post → Category). Keep `categories` in step with the
 * <option value="..."> list in /admin/content.html.
 *
 * Posts in "Quinta Gallery" / "Trend Hive Gallery" are photo posts for the
 * division pages and are not listed on the Blog.
 */
window.TT_BLOG_SECTIONS = [
    { key: 'tech',          label: 'Tech Articles',    icon: 'cpu',           img: 'tech-network',     categories: ['Technology', 'Tech Article'] },
    { key: 'aerospace',     label: 'Aerospace',        icon: 'rocket',        img: 'aerospace-rocket', categories: ['Quinta', 'Aerospace'] },
    { key: 'company',       label: 'Company Updates',  icon: 'building-2',    img: 'team-collaboration', categories: ['Update', 'Company Update', 'General'] },
    { key: 'projects',      label: 'Project Updates',  icon: 'folder-kanban', img: 'research-atom',    categories: ['Project Update'] },
    { key: 'announcements', label: 'Announcements',    icon: 'megaphone',     img: 'content-creation', categories: ['Announcement'] },
    { key: 'marketing',     label: 'Digital Marketing', icon: 'trending-up',  img: 'digital-marketing', categories: ['Trend Hive'] }
];

window.TT_BLOG_HIDDEN_CATEGORIES = ['Quinta Gallery', 'Trend Hive Gallery'];

/** Section for a post's category (falls back to Company Updates). */
window.ttBlogSectionFor = function (category) {
    const c = String(category || '').trim().toLowerCase();
    return window.TT_BLOG_SECTIONS.find(s => s.categories.some(x => x.toLowerCase() === c))
        || window.TT_BLOG_SECTIONS.find(s => s.key === 'company');
};
