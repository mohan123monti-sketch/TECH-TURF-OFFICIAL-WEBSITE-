/**
 * Tech Turf public project showcase.
 *
 * This list feeds the Projects page (/pages/projects.html) and the
 * "Featured Projects" section on the Home page (the first 3 with `featured: true`).
 *
 * To add a project, copy an entry and edit it:
 *   id           unique, lowercase, no spaces (used in links: projects.html#rockbreaker)
 *   title        project name
 *   status       'completed' | 'ongoing' | 'rnd'
 *   division     e.g. 'Quinta (Aerospace)', 'Unify AI', 'Product Development', 'Trend Hive', 'Web & Software'
 *   year         e.g. '2025' or '2025 – 2026' (optional)
 *   summary      one or two sentences for the card
 *   description  longer text for the details view (use \n\n for a new paragraph)
 *   highlights   short bullet points (optional)
 *   technologies list of tools / technologies used
 *   images       list of image paths; the first is the cover. Put photos in /assets/images/projects/
 *   video        optional: a YouTube link (https://www.youtube.com/watch?v=... or https://youtu.be/...)
 *                or a video file path such as /assets/videos/rockbreaker-test.mp4
 *   link         optional: live site / demo / more info
 *   featured     true to show on the Home page
 */
window.TT_PROJECTS = [
    {
        id: 'rockbreaker',
        title: 'Rockbreaker v0.1',
        status: 'rnd',
        division: 'Quinta (Aerospace)',
        year: '2025 – 2026',
        summary: 'A fully autonomous research rocket targeting 350+ metres altitude, built around custom avionics and specialised flight sensors.',
        description: 'Rockbreaker v0.1 is Quinta\'s first research rocket. It is designed to fly autonomously to more than 350 metres while recording detailed flight data from a set of onboard sensors.\n\nThe project covers the full cycle of experimental rocketry: airframe design, avionics, sensor fusion, data logging and post-flight analysis, and it gives our aerospace interns hands-on experience with a real flight system.',
        highlights: ['350 m+ target altitude', 'Arduino avionics node', 'Multi-layer sensor fusion', '32 GB autonomous flight logging', 'Real-time diagnostics'],
        technologies: ['Arduino', 'Embedded C/C++', 'Sensor fusion', 'Flight data logging', 'CAD & 3D printing'],
        images: ['/assets/images/samples/aerospace-rocket.svg', '/assets/images/samples/research-atom.svg'],
        video: '',
        link: '/pages/quinta.html#rockbreaker',
        featured: true
    },
    {
        id: 'tech-turf-website',
        title: 'Tech Turf Website & Platform',
        status: 'ongoing',
        division: 'Web & Software',
        year: '2025 – 2026',
        summary: 'Our own website, online shop and admin platform, covering services, divisions, careers, internships and e-commerce.',
        description: 'The site you are on is built and run by our team. Alongside the public pages, it includes an online shop, customer accounts, order tracking and an admin dashboard for managing products, content and enquiries.\n\nIt is also where we try out new ideas, such as the 3D backgrounds, before using them in client work.',
        highlights: ['Responsive on mobile, tablet and desktop', 'Shop with cart, checkout and order tracking', 'Admin dashboard and content management'],
        technologies: ['HTML', 'Tailwind CSS', 'JavaScript', 'Three.js', 'Node.js', 'Express', 'SQLite', 'Vercel'],
        images: ['/assets/images/samples/web-development.svg', '/assets/images/samples/software-development.svg'],
        video: '',
        link: '/index.html',
        featured: true
    }
];

window.TT_PROJECT_STATUSES = {
    completed: { label: 'Completed', icon: 'check-circle-2', color: '#22c55e' },
    ongoing: { label: 'Ongoing', icon: 'loader', color: '#F26522' },
    rnd: { label: 'R&D', icon: 'flask-conical', color: '#60a5fa' }
};
