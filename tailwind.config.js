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
  // Only admin scripts use these, and a build inside frontend/ does not read admin scripts.
  safelist: ['w-2', 'opacity-60'],
  theme: {
    extend: {},
  },
  plugins: [],
}

