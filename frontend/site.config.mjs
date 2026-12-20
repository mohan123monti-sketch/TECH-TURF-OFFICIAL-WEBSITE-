// Site-wide SEO, analytics and legal details: the one place to edit them.
//
// `npm run build` (or `npm run build:seo` alone) writes these into every page's
// <head> (title, description, canonical link, social preview, Search Console and
// analytics tags), into the business details on the legal pages, and into
// sitemap.xml and robots.txt. Don't edit the generated <head> block by hand.

export default {
  siteName: "Tech Turf",

  // The live address, e.g. "https://techturf.com". While empty, a Vercel build
  // uses the project's production address; a local build leaves out the parts
  // that need a full address (canonical links, sitemap).
  siteUrl: "",

  locale: "en_IN",
  themeColor: "#05080f",
  // Shared preview picture for WhatsApp, LinkedIn, X (1200 x 630).
  defaultImage: "/assets/images/og-default.png",
  twitterHandle: "", // e.g. "@techturf"

  // Google Analytics 4 Measurement ID, e.g. "G-ABC123XYZ". Analytics (and the
  // cookie banner asking for consent) stay off until this is filled in.
  googleAnalyticsId: "",
  // Google Search Console "HTML tag" verification code: only the content value,
  // e.g. "AbC123..." from <meta name="google-site-verification" content="AbC123...">.
  googleSiteVerification: "",

  // Business details shown on the legal pages.
  legal: {
    legalName: "Tech Turf", // registered name, e.g. "Tech Turf Private Limited"
    address: "Kannampalayam, Coimbatore, Tamil Nadu, India", // registered address
    email: "techturfofficial12helpout123@gmail.com",
    phone: "+91 97906 83764",
    jurisdiction: "Coimbatore, Tamil Nadu",
    grievanceOfficer: "Grievance Officer, Tech Turf", // name of the person responsible
    lastUpdated: "20 December 2026",
  },

  // Organisation profiles, also listed in search results (sameAs). Keep in step
  // with TT_SOCIAL_LINKS in src/js/core/layout.js.
  sameAs: [
    'https://www.instagram.com/tech.turf_official/',
    'https://www.youtube.com/@TechTurfOfficial',
    'https://www.linkedin.com/company/tech-turf-official/'
  ],

  // Every page: its title, and whether search engines should list it.
  // A missing description keeps the page's existing one.
  pages: {
    "index.html": { title: "Tech Turf | Websites, Software, AI & Hardware — Coimbatore", index: true, priority: 1.0 },
    "pages/about.html": { title: "About Us | Tech Turf", index: true },
    "pages/services.html": { title: "Services | Tech Turf", index: true, priority: 0.9 },
    "pages/products.html": { title: "Products | Tech Turf", index: true, priority: 0.9 },
    "pages/shopping.html": {
      title: "Shop | Tech Turf Marketplace",
      description: "Shop devices, dev kits, robotics and wearables from Tech Turf. Cash on delivery across India, easy returns, and a custom website builder for your business.",
      index: true,
      priority: 0.9,
    },
    "pages/custom-website-builder.html": {
      title: "Custom Website Builder | Tech Turf",
      description: "Plan a custom website with Tech Turf: choose your pages, features and style, get an estimate, and send the brief to our web team in a few minutes.",
      index: true,
      priority: 0.8,
    },
    "pages/projects.html": { title: "Projects | Tech Turf", index: true },
    "pages/quinta.html": { title: "Quinta — Aerospace & Space Systems | Tech Turf", index: true },
    "pages/trend-hive.html": { title: "Trend Hive — Digital Marketing & Branding | Tech Turf", index: true },
    "pages/ai-technology.html": { title: "Unify AI — AI & Technology | Tech Turf", index: true },
    "pages/product-development.html": { title: "Product Development | Tech Turf", index: true },
    "pages/blog.html": { title: "Blog & News | Tech Turf", index: true },
    "pages/careers.html": { title: "Careers | Tech Turf", index: true },
    "pages/internship.html": { title: "Internship Program | Tech Turf", index: true },
    "pages/contact.html": {
      title: "Contact Us | Tech Turf",
      description: "Contact Tech Turf in Coimbatore by email, phone or WhatsApp, or send a message about projects, products, services, careers or partnerships.",
      index: true,
      priority: 0.8,
    },
    "pages/help-center.html": {
      title: "Help Center | Tech Turf",
      description: "Answers about orders, delivery, cash on delivery, returns, refunds and your Tech Turf account, plus ways to reach our support team.",
      index: true,
    },
    "pages/compare.html": { title: "Compare Products | Tech Turf", index: false },
    "pages/product-details.html": {
      title: "Product Details | Tech Turf",
      description: "Product details, specifications, price and availability from the Tech Turf store.",
      index: true,
      sitemap: false, // one page for every product (?id=…), so not listed on its own
    },
    "pages/post-details.html": {
      title: "Article | Tech Turf Blog",
      description: "News and articles from the Tech Turf blog.",
      index: true,
      sitemap: false,
    },

    // Legal
    "pages/privacy-policy.html": {
      title: "Privacy Policy | Tech Turf",
      description: "How Tech Turf collects, uses, stores and protects your personal data, and the rights you have over it under Indian law.",
      index: true,
      priority: 0.3,
    },
    "pages/terms-of-service.html": {
      title: "Terms & Conditions | Tech Turf",
      description: "The terms for using the Tech Turf website, accounts, store and services.",
      index: true,
      priority: 0.3,
    },
    "pages/cookie-policy.html": {
      title: "Cookie Policy | Tech Turf",
      description: "The cookies and browser storage the Tech Turf website uses, why, and how to change your choices.",
      index: true,
      priority: 0.3,
    },
    "pages/disclaimer.html": {
      title: "Disclaimer | Tech Turf",
      description: "Limits on the information, product descriptions, AI answers and third-party links on the Tech Turf website.",
      index: true,
      priority: 0.3,
    },
    "pages/refund-cancellation-policy.html": {
      title: "Refund & Cancellation Policy | Tech Turf",
      description: "How to cancel a Tech Turf order, return an item, and how and when refunds are paid for cash-on-delivery orders.",
      index: true,
      priority: 0.4,
    },

    // Account, checkout and utility pages: useful to visitors, not to search results
    "pages/returns-refund.html": { title: "Request a Return or Refund | Tech Turf", index: false },
    "pages/support-ticket.html": { title: "Raise a Support Ticket | Tech Turf", index: false },
    "pages/ticket-status.html": { title: "Ticket Status | Tech Turf", index: false },
    "pages/search.html": { title: "Search | Tech Turf", index: false },
    "pages/cart.html": { title: "Cart | Tech Turf", index: false },
    "pages/checkout.html": { title: "Checkout | Tech Turf", index: false },
    "pages/order-success.html": { title: "Order Confirmed | Tech Turf", index: false },
    "pages/order-tracking.html": { title: "Track Your Order | Tech Turf", index: false },
    "pages/orders.html": { title: "My Orders | Tech Turf", index: false },
    "pages/wishlist.html": { title: "Wishlist | Tech Turf", index: false },
    "pages/account.html": { title: "My Account | Tech Turf", index: false },
    "pages/dashboard.html": { title: "Dashboard | Tech Turf", index: false },
    "pages/notifications.html": { title: "Notifications | Tech Turf", index: false },
    "pages/login.html": { title: "Log In | Tech Turf", index: false },
    "pages/signin.html": { title: "Sign In | Tech Turf", index: false },
    "pages/register.html": { title: "Create an Account | Tech Turf", index: false },
    "pages/forgot-password.html": { title: "Forgot Password | Tech Turf", index: false },
    "pages/reset-password.html": { title: "Reset Password | Tech Turf", index: false },
    "pages/404.html": { title: "Page Not Found | Tech Turf", index: false },
    "pages/500.html": { title: "Something Went Wrong | Tech Turf", index: false },
  },
}
