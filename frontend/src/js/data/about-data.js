/**
 * About Us page (/pages/about.html): its built-in text and the form staff edit it with.
 *
 *   TT_ABOUT_DEFAULTS  the page's original text. Saved changes (PUT /api/content/about) replace it field by field.
 *   TT_ABOUT_FORM      the form: sections and their fields. Used by the admin panel (admin/about-editor.js)
 *                      and, through GET /api/content/about/schema, by the Workspace's Website Manager.
 *
 * Plain data only: the backend reads this file too.
 * Field types: text, textarea, paras (list of paragraphs), image, url, icon, list (repeatable items).
 * A list's `title` says how to name an item: the first filled-in key, or all of them when `join` is set.
 */
(function () {
    const DEFAULTS = {
        hero: {
            chip: 'About Us',
            title1: 'Building Technology',
            title2: 'for Tomorrow',
            tagline: 'Ideas to Orbit · Innovation to Impact',
            description: 'Tech Turf is an innovation-driven technology company founded in 2025 with a vision to transform ideas into meaningful technological solutions.'
        },
        intro: {
            paragraphs: [
                'We bring together engineering, creativity, research and digital innovation to build technologies that address real-world challenges.',
                'From aerospace engineering and product development to software solutions and digital services, Tech Turf explores the possibilities of technology across multiple domains.',
                'We believe every great innovation begins with an idea, grows through experimentation and becomes reality through determination.'
            ],
            highlight1: 'We don’t just imagine the future.',
            highlight2: 'We work to build it.'
        },
        stats: [
            { icon: 'calendar', value: '2025', label: 'Founded' },
            { icon: 'map-pin', value: 'Coimbatore', label: 'India' },
            { icon: 'layers', value: '4', label: 'Divisions' },
            { icon: 'rocket', value: 'Ideas to Orbit', label: 'Our promise' }
        ],
        story: {
            label: 'Our Story',
            title1: 'The Beginning',
            title2: 'of an Idea',
            paragraphs: [
                'Tech Turf began in 2025 with a simple belief: great ideas deserve the opportunity to become reality.',
                'What started as an ambition to explore technology and engineering evolved into a growing innovation-driven company. With an interest in aerospace, product development and digital technologies, we started building a platform where creativity meets engineering.',
                'Our journey is driven by curiosity, experimentation and the determination to create something meaningful.',
                'Today, Tech Turf continues to explore new possibilities, develop innovative solutions and work towards building technologies that can make a difference.'
            ],
            closing: 'From a small idea to a bigger ambition, our journey has only begun.'
        },
        leadership: {
            label: 'Founder & Leadership',
            title1: 'Leadership',
            title2: 'driven by vision',
            paragraphs: [
                'Tech Turf was founded in 2025 by **Mohanaprasad J**, with the ambition of building a technology company that explores innovation across multiple industries.',
                'Driven by an interest in aerospace engineering, emerging technologies and entrepreneurship, the founder established Tech Turf as a platform for transforming ideas into practical solutions.'
            ],
            philosophyLabel: 'Our leadership philosophy',
            principles: [
                { icon: 'infinity', text: 'Think beyond limitations.' },
                { icon: 'flask-conical', text: 'Build through experimentation.' },
                { icon: 'compass', text: 'Lead through innovation.' }
            ],
            closing: 'We believe leadership is not just about creating an organisation; it is about creating opportunities for people to learn, experiment and build the future together.',
            teamLabel: 'Core Team'
        },
        founder: {
            name: 'Mohanaprasad J',
            role: 'Founder & CEO',
            photo: '',
            linkedin: '',
            text: 'Founded Tech Turf in 2025, driven by an interest in aerospace engineering, emerging technologies and entrepreneurship.'
        },
        // While a leader's name is empty the card shows "Profile coming soon" and the badge letters.
        leaders: [
            { role: 'Team 1 Leader', badge: 'T1', name: '', photo: '', linkedin: '', text: 'Leads Team 1, guiding engineers and interns from idea to delivery.' },
            { role: 'Team 2 Leader', badge: 'T2', name: '', photo: '', linkedin: '', text: 'Leads Team 2, keeping projects on track and quality high.' },
            { role: 'HR', badge: 'HR', name: '', photo: '', linkedin: '', text: 'Looks after hiring, internships and the people who make Tech Turf work.' }
        ],
        mission: {
            title1: 'Our',
            title2: 'Mission',
            paragraphs: [
                'To develop innovative, reliable and impactful technological solutions by combining engineering excellence, creative thinking and emerging technologies.',
                'We aim to empower individuals, businesses and communities through technology while building an environment where ideas can grow into meaningful innovations.'
            ]
        },
        vision: {
            title1: 'Our',
            title2: 'Vision',
            paragraphs: [
                'To become a globally recognised technology and innovation company, contributing to the advancement of aerospace, intelligent systems, digital technologies and next-generation products.',
                'We envision a future where Tech Turf becomes a platform for groundbreaking ideas, engineering excellence and technologies that shape tomorrow.'
            ]
        },
        values: {
            label: 'Our Core Values',
            title1: 'The principles',
            title2: 'that drive us',
            items: [
                { icon: 'lightbulb', title: 'Innovation', text: 'We continuously explore new possibilities, challenge conventional thinking and turn creative ideas into practical solutions.' },
                { icon: 'shield-check', title: 'Integrity', text: 'We believe in honesty, transparency and responsibility in everything we build and deliver.' },
                { icon: 'award', title: 'Excellence', text: 'We strive for quality, precision and continuous improvement in every project.' },
                { icon: 'users', title: 'Collaboration', text: 'We believe great innovations are built by people who share knowledge, work together and grow together.' },
                { icon: 'search', title: 'Curiosity', text: 'We encourage questioning, learning, experimentation and the courage to explore the unknown.' },
                { icon: 'target', title: 'Impact', text: 'We focus on creating technology that serves a purpose and makes a meaningful difference.' }
            ]
        },
        philosophy: {
            label: 'Our Philosophy',
            title1: 'Dream. Innovate.',
            title2: 'Inspire. Ignite.',
            subtitle: 'Four words. One philosophy. An endless pursuit of innovation.',
            items: [
                { icon: 'sparkles', title: 'Dream', text: 'Every breakthrough begins with a dream. We encourage bold thinking and the imagination to explore what is possible.' },
                { icon: 'cpu', title: 'Innovate', text: 'Ideas become powerful when they are transformed into reality. We experiment, engineer and develop solutions that move technology forward.' },
                { icon: 'heart-handshake', title: 'Inspire', text: 'We believe innovation should create inspiration. Through our work, we aim to encourage the next generation of creators, engineers and innovators.' },
                { icon: 'flame', title: 'Ignite', text: 'We turn inspiration into action. We take initiative, build with purpose and create opportunities for a better tomorrow.' }
            ]
        },
        journey: {
            label: 'Our Journey',
            title1: 'Every milestone',
            title2: 'begins with an idea',
            // Oldest first.
            items: [
                { year: '2025', title: 'The Foundation', text: 'Tech Turf was established with a vision to explore aerospace, technology, product development and digital innovation.' },
                { year: '2025', title: 'Exploring Innovation', text: 'We began developing our ideas through engineering experiments, aerospace projects, digital services and early-stage product concepts.' },
                { year: '2026', title: 'Building the Future', text: 'We expanded our focus towards intelligent systems, AI-powered solutions, robotics, software development and collaborative innovation.' },
                { year: '2026', title: 'A New Chapter', text: 'With growing ambitions and a stronger vision, Tech Turf continues to develop its capabilities, expand its projects and work towards a global presence.' },
                { year: 'Beyond', title: 'The Future We Build', text: 'Our journey continues towards creating impactful technologies, exploring new industries and turning ambitious ideas into reality.' }
            ]
        },
        team: { label: 'The Team' },
        cta: {
            title1: 'The future',
            title2: 'starts here',
            paragraphs: [
                'We are a team of thinkers, creators, engineers and innovators driven by one shared ambition: to build something that matters.',
                'At Tech Turf, we believe the future belongs to those who dare to dream, have the courage to innovate and take action to make it happen.'
            ],
            footer: 'Tech Turf · Ideas to Orbit'
        }
    };

    const ICON_FIELD = { key: 'icon', label: 'Icon', type: 'icon' };
    const SECTIONS = [
        {
            id: 'hero', name: 'Top of page', icon: 'sparkles',
            help: 'The large heading visitors see first.',
            fields: [
                { path: 'hero.chip', label: 'Small label above the heading', type: 'text' },
                { row: [
                    { path: 'hero.title1', label: 'Heading, first line', type: 'text' },
                    { path: 'hero.title2', label: 'Heading, second line', type: 'text' }
                ] },
                { path: 'hero.tagline', label: 'Orange tagline', type: 'text' },
                { path: 'hero.description', label: 'Introduction text', type: 'textarea', rows: 3 }
            ]
        },
        {
            id: 'intro', name: 'Introduction', icon: 'align-left',
            help: 'The paragraphs and quick facts just below the heading.',
            fields: [
                { path: 'intro.paragraphs', label: 'Paragraphs', type: 'paras', rows: 7 },
                { row: [
                    { path: 'intro.highlight1', label: 'Bold statement, white part', type: 'text' },
                    { path: 'intro.highlight2', label: 'Bold statement, orange part', type: 'text' }
                ] },
                { path: 'stats', label: 'Quick facts', type: 'list', addLabel: 'Add a fact', max: 8,
                  title: { keys: ['value'], empty: 'New fact' }, blank: { icon: '', value: '', label: '' },
                  item: [ICON_FIELD, { key: 'value', label: 'Value (large text)', type: 'text' }, { key: 'label', label: 'Caption', type: 'text', wide: true }] }
            ]
        },
        {
            id: 'story', name: 'Our story', icon: 'book-open',
            fields: [
                { path: 'story.label', label: 'Section label', type: 'text' },
                { row: [
                    { path: 'story.title1', label: 'Heading, first line', type: 'text' },
                    { path: 'story.title2', label: 'Heading, second line (faded)', type: 'text' }
                ] },
                { path: 'story.paragraphs', label: 'Story', type: 'paras', rows: 10 },
                { path: 'story.closing', label: 'Closing line (bold)', type: 'text' }
            ]
        },
        {
            id: 'founder', name: 'Founder', icon: 'user-round',
            help: 'The founder card and the leadership text beside it.',
            fields: [
                { row: [
                    { path: 'founder.name', label: 'Founder name', type: 'text' },
                    { path: 'founder.role', label: 'Role', type: 'text' }
                ] },
                { path: 'founder.photo', label: 'Photo', type: 'image', help: 'Square photos look best. Without a photo, the initials are shown.' },
                { path: 'founder.linkedin', label: 'LinkedIn link (optional)', type: 'url' },
                { path: 'founder.text', label: 'Text on the card', type: 'textarea', rows: 3 },
                { path: 'leadership.label', label: 'Section label', type: 'text' },
                { row: [
                    { path: 'leadership.title1', label: 'Heading, first line', type: 'text' },
                    { path: 'leadership.title2', label: 'Heading, second line (faded)', type: 'text' }
                ] },
                { path: 'leadership.paragraphs', label: 'Leadership text', type: 'paras', rows: 6 },
                { path: 'leadership.philosophyLabel', label: 'Principles label', type: 'text' },
                { path: 'leadership.principles', label: 'Leadership principles', type: 'list', addLabel: 'Add a principle', max: 6,
                  title: { keys: ['text'], empty: 'New principle' }, blank: { icon: '', text: '' },
                  item: [ICON_FIELD, { key: 'text', label: 'Principle', type: 'text' }] },
                { path: 'leadership.closing', label: 'Closing paragraph', type: 'textarea', rows: 3 }
            ]
        },
        {
            id: 'leaders', name: 'Core team', icon: 'users',
            help: 'Team leads shown under the founder. While a name is empty the card says "Profile coming soon".',
            fields: [
                { path: 'leadership.teamLabel', label: 'Label above the cards', type: 'text' },
                { path: 'leaders', label: 'Team leads', type: 'list', addLabel: 'Add a person', max: 12,
                  title: { keys: ['name', 'role'], empty: 'New person' }, blank: { role: '', badge: '', name: '', photo: '', linkedin: '', text: '' },
                  item: [
                      { key: 'name', label: 'Name', type: 'text' },
                      { key: 'role', label: 'Role', type: 'text' },
                      { key: 'photo', label: 'Photo', type: 'image', wide: true },
                      { key: 'linkedin', label: 'LinkedIn link (optional)', type: 'url' },
                      { key: 'badge', label: 'Letters shown without a name', type: 'text', maxlength: 3 },
                      { key: 'text', label: 'Short description', type: 'textarea', rows: 2, wide: true }
                  ] },
                { path: 'team.label', label: 'Heading of the team profiles section', type: 'text',
                  help: 'The profiles under this heading come from the team list in the admin panel. The section stays hidden while there are none.' }
            ]
        },
        {
            id: 'mission', name: 'Mission & vision', icon: 'target',
            fields: [
                { row: [
                    { path: 'mission.title1', label: 'Mission heading, white part', type: 'text' },
                    { path: 'mission.title2', label: 'Mission heading, faded part', type: 'text' }
                ] },
                { path: 'mission.paragraphs', label: 'Mission', type: 'paras', rows: 6 },
                { row: [
                    { path: 'vision.title1', label: 'Vision heading, white part', type: 'text' },
                    { path: 'vision.title2', label: 'Vision heading, faded part', type: 'text' }
                ] },
                { path: 'vision.paragraphs', label: 'Vision', type: 'paras', rows: 6 }
            ]
        },
        {
            id: 'values', name: 'Core values', icon: 'shield-check',
            help: 'Remove every value to hide this section.',
            fields: [
                { path: 'values.label', label: 'Section label', type: 'text' },
                { row: [
                    { path: 'values.title1', label: 'Heading, first line', type: 'text' },
                    { path: 'values.title2', label: 'Heading, second line (faded)', type: 'text' }
                ] },
                { path: 'values.items', label: 'Values', type: 'list', addLabel: 'Add a value', max: 12,
                  title: { keys: ['title'], empty: 'New value' }, blank: { icon: '', title: '', text: '' },
                  item: [ICON_FIELD, { key: 'title', label: 'Title', type: 'text' }, { key: 'text', label: 'Description', type: 'textarea', rows: 2, wide: true }] }
            ]
        },
        {
            id: 'philosophy', name: 'Philosophy', icon: 'lightbulb',
            help: 'Remove every card to hide this section.',
            fields: [
                { path: 'philosophy.label', label: 'Section label', type: 'text' },
                { row: [
                    { path: 'philosophy.title1', label: 'Heading, first line', type: 'text' },
                    { path: 'philosophy.title2', label: 'Heading, second line (orange)', type: 'text' }
                ] },
                { path: 'philosophy.subtitle', label: 'Line under the heading', type: 'text' },
                { path: 'philosophy.items', label: 'Cards', type: 'list', addLabel: 'Add a card', max: 8,
                  title: { keys: ['title'], empty: 'New card' }, blank: { icon: '', title: '', text: '' },
                  item: [ICON_FIELD, { key: 'title', label: 'Title', type: 'text' }, { key: 'text', label: 'Description', type: 'textarea', rows: 2, wide: true }] }
            ]
        },
        {
            id: 'journey', name: 'Journey', icon: 'milestone',
            help: 'Milestones show in this order, top to bottom (oldest first). Remove them all to hide the section.',
            fields: [
                { path: 'journey.label', label: 'Section label', type: 'text' },
                { row: [
                    { path: 'journey.title1', label: 'Heading, first line', type: 'text' },
                    { path: 'journey.title2', label: 'Heading, second line (faded)', type: 'text' }
                ] },
                { path: 'journey.items', label: 'Milestones', type: 'list', addLabel: 'Add a milestone', max: 30,
                  title: { keys: ['year', 'title'], join: ' · ', empty: 'New milestone' }, blank: { year: '', title: '', text: '' },
                  item: [{ key: 'year', label: 'Year', type: 'text' }, { key: 'title', label: 'Title', type: 'text' }, { key: 'text', label: 'Description', type: 'textarea', rows: 2, wide: true }] }
            ]
        },
        {
            id: 'cta', name: 'Closing section', icon: 'flag',
            help: 'The last block, with the Contact Us and Join the Team buttons.',
            fields: [
                { row: [
                    { path: 'cta.title1', label: 'Heading, first line', type: 'text' },
                    { path: 'cta.title2', label: 'Heading, second line (faded)', type: 'text' }
                ] },
                { path: 'cta.paragraphs', label: 'Text', type: 'paras', rows: 6 },
                { path: 'cta.footer', label: 'Orange line at the bottom', type: 'text' }
            ]
        }
    ];

    window.TT_ABOUT_DEFAULTS = DEFAULTS;
    window.TT_ABOUT_FORM = {
        sections: SECTIONS,
        parasHelp: 'Leave an empty line between paragraphs. Put **double stars** around words to make them bold.',
        icons: ['sparkles', 'rocket', 'calendar', 'map-pin', 'layers', 'users', 'users-round', 'user-round', 'target', 'telescope',
            'lightbulb', 'shield-check', 'award', 'search', 'cpu', 'heart-handshake', 'flame', 'infinity', 'flask-conical', 'compass', 'globe',
            'briefcase', 'code', 'wrench', 'trophy', 'star', 'zap', 'leaf', 'brain', 'graduation-cap', 'building-2', 'handshake', 'heart', 'satellite']
    };
})();
