/*
 * Internship offer letter settings. Edit the wording here; the PDF layout is in
 * services/offerLetterService.js, and its images (header logo, watermark, signature)
 * are in backend/assets/offer-letter/.
 *
 * Each domain matches the "Preferred domain" a candidate picks on /pages/internship.html.
 * `match` is a list of words: the first domain whose word appears in the chosen domain
 * (case-insensitive) is used. A domain that matches none (for example one added later in
 * the admin panel) gets DEFAULT_DOMAIN, with the domain name filled in.
 */

export const COMPANY = {
    name: 'Tech Turf',
    tagline: 'Building Technology for Tomorrow™',
    address: 'Coimbatore, Tamil Nadu, India',
    email: 'techturfofficial12helpout123@gmail.com',
    phone: '+91 97906 83764',
    website: 'techturf.in',
    // Who signs the letter.
    signatoryName: 'Mohanaprasad J',
    signatoryTitle: 'Founder & Chief Executive Officer',
    // Days the candidate has to accept by replying to the email.
    acceptWithinDays: 7
};

// `role` is the position; the letter's subject line drops a trailing "Intern" from it.
// `responsibilities` is the "Role and responsibilities" paragraph.
export const DOMAINS = [
    {
        match: ['web', 'full stack', 'fullstack'],
        role: 'Full Stack Developer Intern',
        team: 'engineering and development team',
        responsibilities: 'During the internship, you will support the engineering and development team with assigned full-stack development activities. Your responsibilities may include assisting with frontend and backend development, project implementation, testing, debugging, and technical documentation, as directed by your supervisor.'
    },
    {
        match: ['ai', 'machine learning', 'ml', 'data'],
        role: 'AI / Machine Learning Intern',
        team: 'Unify AI division',
        responsibilities: 'During the internship, you will support the Unify AI division with assigned artificial intelligence and machine learning activities. Your responsibilities may include assisting with data collection and preparation, model training and evaluation, integrating models into applications, and technical documentation, as directed by your supervisor.'
    },
    {
        match: ['embedded', 'iot'],
        role: 'Embedded Systems & IoT Intern',
        team: 'hardware and IoT team',
        responsibilities: 'During the internship, you will support the hardware and IoT team with assigned embedded systems activities. Your responsibilities may include assisting with microcontroller programming, sensor and circuit integration, prototyping, testing, and technical documentation, as directed by your supervisor.'
    },
    {
        match: ['aero', 'drone', 'space'],
        role: 'Aerospace Research Intern',
        team: 'Quinta Aerospace division',
        responsibilities: 'During the internship, you will support the Quinta Aerospace division with assigned aerospace research activities. Your responsibilities may include assisting with drone and flight-system design, simulation and data analysis, testing and calibration, and research documentation, as directed by your supervisor.'
    },
    {
        match: ['app', 'android', 'ios', 'mobile'],
        role: 'App Developer Intern',
        team: 'engineering and development team',
        responsibilities: 'During the internship, you will support the engineering and development team with assigned mobile application development activities. Your responsibilities may include assisting with app screen development, API and data integration, device testing, debugging, and technical documentation, as directed by your supervisor.'
    },
    {
        match: ['ui', 'ux', 'design', 'graphic'],
        role: 'UI/UX & Graphic Design Intern',
        team: 'design studio',
        responsibilities: 'During the internship, you will support the design studio with assigned UI/UX and graphic design activities. Your responsibilities may include assisting with user research, wireframes and prototypes, interface and brand graphics, and design hand-off documentation, as directed by your supervisor.'
    },
    {
        match: ['marketing', 'seo', 'social'],
        role: 'Digital Marketing Intern',
        team: 'Trend Hive marketing division',
        responsibilities: 'During the internship, you will support the Trend Hive marketing division with assigned digital marketing activities. Your responsibilities may include assisting with social media planning, SEO and campaign execution, analytics and reporting, and brand launch support, as directed by your supervisor.'
    },
    {
        match: ['content', 'video', 'writing'],
        role: 'Content Creation Intern',
        team: 'Trend Hive creative team',
        responsibilities: 'During the internship, you will support the Trend Hive creative team with assigned content creation activities. Your responsibilities may include assisting with scriptwriting and copywriting, video shooting and editing, content planning, and performance tracking, as directed by your supervisor.'
    }
];

export const DEFAULT_DOMAIN = {
    role: '{domain} Intern',
    team: '{domain} team',
    responsibilities: 'During the internship, you will support the {domain} team with assigned project activities. Your responsibilities may include assisting with project implementation, testing, reviews, and documentation, as directed by your supervisor.'
};

// "Terms and conditions" on every letter: a bold label, then its text.
export const TERMS = [
    ['Professional conduct', 'You are expected to communicate professionally, meet agreed deadlines, and follow reasonable instructions from the project supervisor.'],
    ['Confidentiality', `You must keep confidential all non-public information relating to ${COMPANY.name}, including source code, credentials, internal systems, business information, and project data. This obligation continues after the internship ends.`],
    ['Work and deliverables', 'You are expected to complete the tasks and deliverables assigned during the internship and to provide progress updates when requested.'],
    ['Completion certificate', 'An Internship Completion Certificate will be issued upon satisfactory completion of the internship period and the assigned responsibilities.']
];
