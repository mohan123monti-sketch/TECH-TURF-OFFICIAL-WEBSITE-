/**
 * Tech Turf job openings (/pages/careers.html).
 *
 * The live list is managed in the admin panel (Admin → Careers) and served by
 * GET /api/site/careers. This file is the starting content: it is copied into the
 * database the first time the backend runs, and the page falls back to it when the
 * backend cannot be reached. While the list is empty the page invites a general application.
 *
 * Example entry:
 * { id: 'frontend-developer', title: 'Frontend Developer', team: 'Web', type: 'Full-time',
 *   location: 'Coimbatore', experience: '1–3 years',
 *   summary: 'Build fast, responsive interfaces for our websites and products.',
 *   requirements: ['HTML, CSS, JavaScript', 'React or similar', 'Eye for design'] }
 */
window.TT_CAREERS = [];
