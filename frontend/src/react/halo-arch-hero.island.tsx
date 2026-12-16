/**
 * Mounts <HaloArchHero> on the plain-HTML Products pages.
 *
 *   <div class="tt-halo-mount" data-tt-halo-hero="products"> ...fallback hero... </div>
 *   <script src="/src/js/react/halo-arch-hero.js" defer></script>
 *
 * The intro (cards flying into the arch, the arch opening out) plays by itself.
 * After that the arc only turns when the visitor scrolls: the mount becomes a tall
 * scroll track with the hero pinned inside it, and each stretch of scrolling turns
 * the arc by one product. The product at the top of the arc is "picked" and its
 * details show just below it. The products are the real catalogue (GET /api/products):
 * active products that have a photo. With none, or if the API cannot be reached, the
 * fallback markup inside the div stays, as it does without JavaScript or WebGL. Theme: src/css/components/halo-arch-hero.css.
 * Built by `npm run build:react`.
 */
import * as React from "react"
import { createRoot } from "react-dom/client"
import { HaloArchHero } from "@/components/ui/halo-arch-hero"

type Heading = { chip: string; title: [string, string]; tagline: string }

const HEADINGS: Record<string, Heading> = {
  products: { chip: "Products", title: ["Our", "Products"], tagline: "Designed · Built · Tested by Tech Turf" },
  shop: { chip: "Shop", title: ["Tech Turf", "Marketplace"], tagline: "Devices · Kits · Robotics · Wearables" },
}

type HeroProduct = {
  id: string
  name: string
  category: string
  price: number // INR
  description: string
  image: string
}

const formatINR = (n: number) => "₹" + n.toLocaleString("en-IN")

// Same rule as src/js/core/api.js: on a dev machine the API is on port 5001.
function apiBase(): string {
  const fromPage = (window as unknown as { API_BASE_URL?: string }).API_BASE_URL
  if (fromPage && !/^\/api\/?$/.test(fromPage)) return fromPage.replace(/\/$/, "")
  const l = window.location
  const h = l.hostname
  const dev = l.protocol === "file:" || h === "localhost" || h === "127.0.0.1" || h.endsWith(".local") || /^(10|192\.168|172\.(1[6-9]|2\d|3[01]))\./.test(h)
  return !dev || l.port === "5001" ? `${l.origin}/api` : `http://${h || "localhost"}:5001/api`
}

/** Active catalogue products that have a photo, newest first (the API's order). */
async function loadProducts(): Promise<HeroProduct[]> {
  const base = apiBase()
  const origin = new URL(base, window.location.href).origin
  const res = await fetch(`${base}/products`)
  if (!res.ok) return []
  const data = await res.json()
  const list: Record<string, unknown>[] = Array.isArray(data) ? data : data?.products || []
  return list
    .filter((p) => !p.status || p.status === "active")
    .map((p) => {
      const raw = String(p.imageUrl || p.image_url || "").trim()
      const image = !raw ? "" : /^(https?:|data:)/.test(raw) ? raw : origin + (raw.startsWith("/") ? raw : `/${raw}`)
      return {
        id: String(p.id),
        name: String(p.name || ""),
        category: String(p.category || ""),
        price: Number(p.price) || 0,
        description: String(p.description || ""),
        image,
      }
    })
    .filter((p) => p.name && p.image)
}

let PRODUCTS: HeroProduct[] = []
// Each product sits twice on the ring, on opposite sides, so the visible half of the
// arc shows all of them.
let CARDS: string[] = []

const clamp01 = (v: number) => Math.min(1, Math.max(0, v))

/** 0..1: how far the page has scrolled through the mount's scroll track. */
function trackProgress(el: HTMLElement, stage: HTMLElement) {
  const top = parseFloat(getComputedStyle(stage).top) || 0
  const travel = el.offsetHeight - stage.offsetHeight
  if (travel <= 0) return 0
  return clamp01((top - el.getBoundingClientRect().top) / travel)
}

/** Scroll position -> how many cards the arc is turned. Each step eases from one card
 *  to the next and then holds, so a product stays picked for a stretch of scrolling. */
function stepped(progress: number, steps: number) {
  const x = progress * steps
  const i = Math.min(steps, Math.floor(x))
  const f = clamp01((x - i - 0.2) / 0.6)
  return i + (f < 0.5 ? 4 * f * f * f : 1 - Math.pow(-2 * f + 2, 3) / 2)
}

/** True a moment after the visitor stops scrolling, so the arc can settle on the
 *  nearest product instead of resting between two. */
let scrollIdle = true
let nudging = false
let idleTimer = 0
window.addEventListener(
  "scroll",
  () => {
    if (nudging) return
    scrollIdle = false
    clearTimeout(idleTimer)
    idleTimer = window.setTimeout(() => {
      scrollIdle = true
      nudging = true // wake the hero's render loop so it settles
      window.dispatchEvent(new Event("scroll"))
      nudging = false
    }, 160)
  },
  { passive: true },
)

function Hero({ el, stage, heading }: { el: HTMLElement; stage: HTMLElement; heading: Heading }) {
  const [picked, setPicked] = React.useState(0)
  const index = picked % PRODUCTS.length
  const p = PRODUCTS[index]
  const narrow = window.innerWidth < 640
  const frame = narrow ? { top: 165, bottom: 0 } : { top: 245, bottom: 0 }

  return (
    <HaloArchHero
      name={heading.title.join(" ")}
      nameSuffix=""
      cards={CARDS}
      sky=""
      stats={[]}
      headline={[]}
      links={[]}
      height="100%"
      className="tt-halo"
      frame={frame}
      cardScale={narrow ? 1.75 : 1.45}
      spinControl={() => {
        const turn = stepped(trackProgress(el, stage), PRODUCTS.length - 1)
        return scrollIdle ? Math.round(turn) : turn
      }}
      onPick={(i) => setPicked(i % PRODUCTS.length)}
    >
      <header className="tt-halo-heading">
        <span className="tt-chip">{heading.chip}</span>
        <h1 className="tt-halo-title">
          {heading.title[0]} <span>{heading.title[1]}</span>
        </h1>
        <p className="tt-halo-tagline">{heading.tagline}</p>
      </header>

      <div className="tt-halo-pick" aria-live="polite">
        <div className="tt-halo-pick-in" key={p.id}>
          <p className="tt-halo-pick-meta">
            {p.category && <span>{p.category}</span>}
            {p.category && <span aria-hidden="true">·</span>}
            <span>
              {String(index + 1).padStart(2, "0")} / {String(PRODUCTS.length).padStart(2, "0")}
            </span>
          </p>
          <h2 className="tt-halo-pick-name">{p.name}</h2>
          <p className="tt-halo-pick-price">{formatINR(p.price)}</p>
          <p className="tt-halo-pick-desc">{p.description}</p>
        </div>
      </div>

      <p className="tt-halo-hint" aria-hidden="true">
        <span className="tt-halo-mouse" />
        Scroll to browse
      </p>
    </HaloArchHero>
  )
}

function mount(el: HTMLElement) {
  const heading = HEADINGS[el.dataset.ttHaloHero || ""] || HEADINGS.products
  el.classList.remove("is-pending")
  el.classList.add("is-live")
  el.replaceChildren()
  const stage = document.createElement("div")
  stage.className = "tt-halo-stage"
  el.appendChild(stage)

  createRoot(stage).render(
    <React.StrictMode>
      <Hero el={el} stage={stage} heading={heading} />
    </React.StrictMode>,
  )
  watchStage(el, stage)
}

/** Flags the page while the hero is pinned on screen, so fixed page controls (the
 *  shop's Wishlist/Cart bar) can step aside instead of covering the picked product. */
function watchStage(el: HTMLElement, stage: HTMLElement) {
  new IntersectionObserver(
    (entries) => document.body.classList.toggle("tt-halo-bar-in-view", entries.some((e) => e.isIntersecting)),
    { threshold: 0.35 },
  ).observe(stage)
}

async function start() {
  const mounts = document.querySelectorAll<HTMLElement>("[data-tt-halo-hero]")
  if (!mounts.length) return
  try {
    PRODUCTS = await loadProducts()
  } catch (err) {
    console.warn("Halo hero: could not load products, showing the plain hero.", err)
    PRODUCTS = []
  }
  if (!PRODUCTS.length) {
    // Nothing to show on the arc yet: keep the plain fallback hero.
    mounts.forEach((el) => el.classList.remove("is-pending"))
    return
  }
  CARDS = [...PRODUCTS, ...PRODUCTS].map((p) => p.image)
  mounts.forEach((el) => {
    try {
      mount(el)
    } catch (err) {
      console.error("Halo hero failed to start:", err)
      el.classList.remove("is-pending") // show the plain fallback hero instead
    }
  })
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start)
else start()
