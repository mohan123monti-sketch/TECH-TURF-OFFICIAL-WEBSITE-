# Tech Turf Website — Structure Plan

Legend: ✅ **Exists** (keep) · 🔧 **Exists, needs update** · 🆕 **New** (to build)

---

## 1. Navigation

**Current nav:** Tech Turf · About · Quinta · Trend Hive · Shop · Sign In · Register

**Proposed nav:**

```
Home | About | Services | Divisions ▾ | Projects | Shop | Join Us ▾ | Blog | Contact     [Sign In] [Register]
                           ├ Quinta — Aerospace            ├ Internship
                           ├ Trend Hive — Digital Mktg     └ Careers
                           ├ AI / Technology
                           └ Product Development
```

- Quinta and Trend Hive move under a **Divisions** dropdown instead of being top-level links.
- **Services**, **Projects**, **Blog**, **Contact** and **Join Us** join the main nav. Today Projects, Blog and Contact are only in the footer.

---

## 2. Sitemap: what exists and what's new

```
/                                   🔧 Home
├── /about                          🔧 About Us
├── /services                       🆕 Services (overview)
│   └── /services/<service>         🆕 Service detail + enquiry form
├── /divisions
│   ├── /quinta                     ✅ Aerospace (Quinta)
│   ├── /trend-hive                 ✅ Digital Marketing (Trend Hive)
│   ├── /ai-technology              🆕 AI / Technology
│   └── /product-development        🆕 Product Development
├── /projects                       🔧 Projects (completed / ongoing / R&D)
│   └── /projects/<project>         🆕 Project detail
├── /shop                           ✅ Marketplace (shopping.html)
│   ├── /products                   ✅ Product listing
│   ├── /product-details            🔧 Product detail (add status + enquiry CTA)
│   ├── /compare, /wishlist         ✅
│   ├── /cart, /checkout            ✅
│   └── /order-success, /orders, /order-tracking   ✅
├── /internship                     🆕 Internship + application form
├── /careers                        🆕 Careers + application form
├── /blog                           🔧 Blog / Updates (add categories)
│   └── /post-details               ✅ Post detail
├── /contact                        🔧 Contact (add WhatsApp, phone, map)
├── /custom-website-builder         ✅ Website builder
├── /help-center, /support-ticket, /ticket-status   ✅ Support
├── /search, /notifications         ✅
├── Account: /login, /register, /forgot-password, /reset-password, /account, /dashboard   ✅
├── Legal
│   ├── /privacy-policy             ✅
│   ├── /terms-of-service           ✅
│   ├── /cookie-policy              🆕
│   ├── /disclaimer                 🆕
│   └── /refund-policy              🆕 (returns-refund.html is a request form, not the policy)
├── /404, /500                      ✅
├── /sitemap.xml                    🆕
└── /robots.txt                     🆕
```

---

## 3. Page by page

| Page | Status | Already there | To add |
|---|---|---|---|
| **Home** | 🔧 | Hero ("Welcome to Tech Turf"), divisions section, featured products | Short intro, main services strip, projects highlights, clear CTA, social links |
| **About** | 🔧 | Team section, mission/vision | Story, founder/leadership, core values, company journey timeline |
| **Services** | 🆕 | — | Web Dev, Software Dev, AI Solutions, Hardware/Custom Tech, Digital Marketing, Branding & Design, Other. Each with an enquiry CTA |
| **Products** | 🔧 | Listing, details, images, specs, compare (in Shop) | Product status (Available / Coming Soon / R&D), "Enquire" CTA for non-shop items |
| **Projects** | 🔧 | projects.html page | Filter by Completed / Ongoing / R&D, description, tech stack, images/videos, detail page |
| **Divisions** | 🔧 | Quinta (Aerospace), Trend Hive (Digital Marketing) | AI / Technology page, Product Development page, Divisions overview |
| **Internship** | 🆕 | — | Domains, eligibility, duration, process, benefits, certificate info, application form |
| **Careers** | 🆕 | — | Current openings, roles, eligibility, application form |
| **Blog** | 🔧 | blog.html, post-details.html, blog API | Categories: Tech, Aerospace, Company, Project updates, Announcements |
| **Contact** | 🔧 | Contact form | Official email, phone/WhatsApp, location, Google Maps embed, social links |

---

## 4. Forms

| Form | Status | Notes |
|---|---|---|
| Contact / Enquiry | ✅ | `contact-form` posts to `/forms/submit` and is saved as a ticket |
| Newsletter | ✅ | `newsletter.js` with `/newsletter/subscribe` |
| Service enquiry | 🆕 | Can reuse `/forms/submit` with `formType: "service"` |
| Internship application | 🆕 | Needs extra fields (domain, college, resume upload) and its own table |
| Career application | 🆕 | Needs role, experience, resume upload and its own table |

---

## 5. Admin system

| Feature | Status | Notes |
|---|---|---|
| Admin login | ✅ | Auth + `adminOnly` middleware |
| Dashboard | ✅ | dashboard / master-admin / analytics |
| Manage products | ✅ | products / enhanced-products |
| Manage blog posts | 🔧 | Blog API exists; confirm the admin UI covers it (content / announcements) |
| User access control | ✅ | users, user-groups |
| View form submissions | 🔧 | They land in tickets (support.html); add a filter by form type |
| Manage projects | 🔧 | `project-routes` exists; check whether it's internal ops or public portfolio |
| Manage internships | 🆕 | |
| Manage career openings + applications | 🆕 | |

---

## 6. SEO, social and security (site-wide)

| Item | Status |
|---|---|
| Page titles | ✅ Present on all pages (some, like "404 Node Not Found", could be friendlier) |
| Meta descriptions / Open Graph | 🔧 `seo.js` exists; check every page has static tags |
| Sitemap.xml, robots.txt | 🆕 |
| Search Console, Analytics | 🆕 |
| WhatsApp CTA | ✅ Floating WhatsApp chat button |
| Favicon | ✅ |
| CORS | ✅ (default origin is `*`; lock down in production) |
| Rate limiting, spam protection (captcha/honeypot) | 🆕 |
| Security headers | 🔧 `_headers` file exists; review it |
| DB backup | 🆕 |

---

## 7. Suggested build order

1. **Navigation + footer update** (Divisions dropdown, Join Us, Services, Contact)
2. **Services page** and **Divisions** (AI/Technology, Product Development)
3. **Internship + Careers** pages, forms, backend tables, admin screens
4. **Home / About / Projects / Contact** updates
5. **Legal pages** (Cookie, Disclaimer, Refund)
6. **SEO** (sitemap, robots, meta/OG on every page, analytics)
7. **Security hardening** (rate limiting, spam protection, CORS, backups)

> Cleanup note: `login.html` and `signin.html` both exist. Keep one.
