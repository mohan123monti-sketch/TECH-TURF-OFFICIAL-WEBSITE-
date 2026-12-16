import { fileURLToPath } from "node:url"
import { defineConfig } from "vite"
import react from "@vitejs/plugin-react"

// The site is plain HTML. React components (components/ui, shadcn layout) are built into
// one self-contained script per "island" that a page includes with a <script> tag:
//   src/react/halo-arch-hero.island.tsx  ->  src/js/react/halo-arch-hero.js
// Run: npm run build:react   (also part of npm run build)
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: { "@": fileURLToPath(new URL(".", import.meta.url)) },
  },
  define: { "process.env.NODE_ENV": JSON.stringify("production") },
  build: {
    outDir: "src/js/react",
    emptyOutDir: true,
    sourcemap: false,
    lib: {
      entry: fileURLToPath(new URL("./src/react/halo-arch-hero.island.tsx", import.meta.url)),
      name: "TTHaloArchHero",
      formats: ["iife"],
      fileName: () => "halo-arch-hero.js",
    },
  },
})
