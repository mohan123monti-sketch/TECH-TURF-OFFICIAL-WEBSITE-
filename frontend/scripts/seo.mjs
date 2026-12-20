// Applies site.config.mjs to the static site (run by `npm run build`):
//  - writes each page's SEO <head> block (title, description, robots, canonical,
//    Open Graph / X previews, Search Console + analytics tags, consent script);
//  - fills the business details on the legal pages (data-tt-legal="…");
//  - writes robots.txt, and sitemap.xml when the site address is known.
// Safe to run repeatedly: the generated block is replaced, never duplicated.
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const config = (await import(pathToFileURL(path.join(root, "site.config.mjs")).href)).default

const fromEnv = process.env.SITE_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? "https://" + process.env.VERCEL_PROJECT_PRODUCTION_URL : "")
const siteUrl = (config.siteUrl || fromEnv || "").replace(/\/+$/, "")

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")
const urlFor = (file) => siteUrl + (file === "index.html" ? "/" : "/" + file)
const abs = (p) => (siteUrl && p.startsWith("/") ? siteUrl + p : p)

const START = "<!-- tt-seo:start · generated from site.config.mjs by scripts/seo.mjs — edit the config, not this block -->"
const END = "<!-- tt-seo:end -->"

const files = ["index.html", ...fs.readdirSync(path.join(root, "pages")).filter((f) => f.endsWith(".html")).map((f) => "pages/" + f)]
const warnings = []

function headBlock(file, page, existingDescription) {
  const title = page.title
  const description = page.description || existingDescription || ""
  const image = abs(page.image || config.defaultImage)
  const lines = [START, `<title>${esc(title)}</title>`]
  if (description) lines.push(`<meta name="description" content="${esc(description)}">`)
  lines.push(`<meta name="robots" content="${page.index ? "index, follow" : "noindex, follow"}">`)
  if (siteUrl && page.index) lines.push(`<link rel="canonical" href="${esc(urlFor(file))}">`)
  lines.push(`<meta name="theme-color" content="${esc(config.themeColor)}">`)
  lines.push(`<meta property="og:type" content="website">`)
  lines.push(`<meta property="og:site_name" content="${esc(config.siteName)}">`)
  lines.push(`<meta property="og:locale" content="${esc(config.locale)}">`)
  lines.push(`<meta property="og:title" content="${esc(title)}">`)
  if (description) lines.push(`<meta property="og:description" content="${esc(description)}">`)
  if (siteUrl) lines.push(`<meta property="og:url" content="${esc(urlFor(file))}">`)
  lines.push(`<meta property="og:image" content="${esc(image)}">`)
  lines.push(`<meta property="og:image:width" content="1200">`, `<meta property="og:image:height" content="630">`)
  lines.push(`<meta property="og:image:alt" content="${esc(config.siteName)}">`)
  lines.push(`<meta name="twitter:card" content="summary_large_image">`)
  if (config.twitterHandle) lines.push(`<meta name="twitter:site" content="${esc(config.twitterHandle)}">`)
  lines.push(`<meta name="twitter:title" content="${esc(title)}">`)
  if (description) lines.push(`<meta name="twitter:description" content="${esc(description)}">`)
  lines.push(`<meta name="twitter:image" content="${esc(image)}">`)
  if (file === "index.html" && config.googleSiteVerification) {
    lines.push(`<meta name="google-site-verification" content="${esc(config.googleSiteVerification)}">`)
  }
  if (config.googleAnalyticsId) lines.push(`<meta name="tt-ga-id" content="${esc(config.googleAnalyticsId)}">`)
  lines.push(`<script src="/src/js/core/consent.js" defer></script>`)
  if (file === "index.html") {
    const L = config.legal
    const org = {
      "@context": "https://schema.org",
      "@type": "Organization",
      name: config.siteName,
      legalName: L.legalName,
      ...(siteUrl ? { url: siteUrl + "/", logo: siteUrl + "/assets/logos/tech-turf.png" } : {}),
      email: L.email,
      telephone: L.phone.replace(/\s+/g, ""),
      address: { "@type": "PostalAddress", streetAddress: "Kannampalayam", addressLocality: "Coimbatore", addressRegion: "Tamil Nadu", addressCountry: "IN" },
      ...(config.sameAs.length ? { sameAs: config.sameAs } : {}),
    }
    lines.push(`<script type="application/ld+json">${JSON.stringify(org).replace(/</g, "\\u003c")}</script>`)
  }
  lines.push(END)
  return lines
}

for (const file of files) {
  const full = path.join(root, file)
  let raw = fs.readFileSync(full, "utf8")
  const bom = raw.startsWith("\uFEFF") ? "\uFEFF" : ""
  const crlf = raw.includes("\r\n")
  let s = raw.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n")

  const page = config.pages[file]
  if (!page) {
    warnings.push(`${file}: not in site.config.mjs; left unchanged`)
    continue
  }

  // keep the page's own description (from a hand-written tag or an earlier block)
  const existingDescription = (s.slice(0, s.indexOf("</head>")).match(/<meta\s+name="description"\s+content="([^"]*)"/i) || [])[1]
  // drop the previous generated block, then any hand-written tags it replaces
  s = s.replace(/[ \t]*<!-- tt-seo:start[\s\S]*?<!-- tt-seo:end -->\n?/, "")
  const headEnd = s.indexOf("</head>")
  let head = s.slice(0, headEnd)
  const rest = s.slice(headEnd)
  head = head
    .replace(/[ \t]*<title>[\s\S]*?<\/title>[ \t]*\n?/i, "")
    .replace(/[ \t]*<meta\s+(name|property)="(description|robots|theme-color|og:[^"]+|twitter:[^"]+|google-site-verification)"[^>]*>[ \t]*\n?/gi, "")
    .replace(/[ \t]*<link\s+rel="canonical"[^>]*>[ \t]*\n?/gi, "")

  const block = headBlock(file, page, existingDescription && existingDescription.replace(/&quot;/g, '"').replace(/&amp;/g, "&"))
    .map((l) => "    " + l)
    .join("\n")
  const vp = head.match(/[ \t]*<meta\s+name="viewport"[^>]*>\n?/i)
  if (vp) {
    const at = vp.index + vp[0].length
    head = head.slice(0, at) + block + "\n" + head.slice(at)
  } else {
    head = head.replace(/<head>\n?/i, (m) => m + block + "\n")
  }
  s = head + rest

  // business details on the legal pages
  const L = config.legal
  s = s.replace(/<span data-tt-legal="(\w+)">[^<]*<\/span>/g, (m, key) => (key in L ? `<span data-tt-legal="${key}">${esc(L[key])}</span>` : m))
  s = s.replace(/<a data-tt-legal="email"[^>]*>[^<]*<\/a>/g, `<a data-tt-legal="email" href="mailto:${esc(L.email)}">${esc(L.email)}</a>`)
  s = s.replace(/<a data-tt-legal="phone"[^>]*>[^<]*<\/a>/g, `<a data-tt-legal="phone" href="tel:${esc(L.phone.replace(/\s+/g, ""))}">${esc(L.phone)}</a>`)

  const out = bom + (crlf ? s.replace(/\n/g, "\r\n") : s)
  if (out !== raw) fs.writeFileSync(full, out)
}

// robots.txt and sitemap.xml
const listed = Object.entries(config.pages).filter(([f, p]) => p.index && p.sitemap !== false && fs.existsSync(path.join(root, f)))
const robots = ["User-agent: *", "Allow: /", "Disallow: /admin", "Disallow: /admin/", "Disallow: /admin.html", "Disallow: /api/", ""]
if (siteUrl) robots.push(`Sitemap: ${siteUrl}/sitemap.xml`, "")
fs.writeFileSync(path.join(root, "robots.txt"), robots.join("\n"))

const sitemapPath = path.join(root, "sitemap.xml")
if (siteUrl) {
  const today = new Date().toISOString().slice(0, 10)
  const urls = listed.map(
    ([f, p]) =>
      `  <url>\n    <loc>${esc(urlFor(f))}</loc>\n    <lastmod>${today}</lastmod>\n    <priority>${(p.priority ?? 0.6).toFixed(1)}</priority>\n  </url>`,
  )
  fs.writeFileSync(sitemapPath, `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>\n`)
} else {
  if (fs.existsSync(sitemapPath)) fs.unlinkSync(sitemapPath)
  warnings.push("No site address (siteUrl / SITE_URL / Vercel): sitemap.xml and canonical links skipped")
}

for (const f of Object.keys(config.pages)) if (!fs.existsSync(path.join(root, f))) warnings.push(`${f}: listed in site.config.mjs but missing`)
console.log(`SEO: ${files.length} pages checked, ${listed.length} in the sitemap${siteUrl ? " for " + siteUrl : ""}.`)
for (const w of warnings) console.warn("  ! " + w)
