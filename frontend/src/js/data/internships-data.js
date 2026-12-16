/**
 * Tech Turf internship programmes (the "domains" on /pages/internship.html).
 *
 * The live list is managed in the admin panel (Admin → Internships) and served by
 * GET /api/site/internships. This file is the starting content: it is copied into
 * the database the first time the backend runs, and the page falls back to it when
 * the backend cannot be reached.
 *
 *   id     unique, lowercase, no spaces (used in links: internship.html?domain=web-development)
 *   title  programme name
 *   icon   a Lucide icon name (https://lucide.dev/icons)
 *   text   one sentence for the card
 *   image  optional picture for the card
 */
window.TT_INTERNSHIPS = [
    { id: 'web-development', icon: 'globe', title: 'Web Development', text: 'Frontend, backend and full-stack web apps.', image: '/assets/images/samples/web-development.svg' },
    { id: 'ai-ml', icon: 'brain-circuit', title: 'AI / Machine Learning', text: 'Models, chatbots, computer vision and data.', image: '/assets/images/samples/ai-neural.svg' },
    { id: 'embedded-iot', icon: 'cpu', title: 'Embedded & IoT', text: 'Microcontrollers, sensors and connected devices.', image: '/assets/images/samples/hardware-chip.svg' },
    { id: 'aerospace', icon: 'rocket', title: 'Aerospace', text: 'Drones, flight systems and research with Quinta.', image: '/assets/images/samples/aerospace-rocket.svg' },
    { id: 'app-development', icon: 'smartphone', title: 'App Development', text: 'Android, iOS and cross-platform apps.', image: '/assets/images/samples/mobile-apps.svg' },
    { id: 'ui-ux-design', icon: 'palette', title: 'UI/UX & Graphic Design', text: 'Interfaces, branding and visual design.', image: '/assets/images/samples/branding-design.svg' },
    { id: 'digital-marketing', icon: 'trending-up', title: 'Digital Marketing', text: 'Social media, SEO and campaigns with Trend Hive.', image: '/assets/images/samples/digital-marketing.svg' },
    { id: 'content-creation', icon: 'video', title: 'Content Creation', text: 'Writing, video and creative content.', image: '/assets/images/samples/content-creation.svg' }
];
