/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    './*.html',
    './admin/**/*.html',
    './pages/**/*.html',
    './src/js/**/*.js',
    // React / shadcn components (components/ui, src/react islands)
    './components/**/*.{ts,tsx}',
    './src/react/**/*.{ts,tsx}',
    '!./src/js/react/**',          // built React bundle: not source, don't scan

    './frontend/**/*.html',
    './frontend/src/js/**/*.js',
    './frontend/admin/**/*.js'
  ],
  theme: {
    extend: {},
  },
  plugins: [],
}

