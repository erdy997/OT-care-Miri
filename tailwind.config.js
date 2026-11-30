/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        navy: {
          50: '#eef3fb', 100: '#d6e1f3', 200: '#adc3e6', 300: '#7c9dd3', 400: '#4f76bd',
          500: '#2f5aa3', 600: '#224785', 700: '#1b386a', 800: '#152b52', 900: '#0f1f3d', 950: '#0a1529',
        },
        teal: {
          50: '#effcfa', 100: '#c9f5ee', 200: '#94eadd', 300: '#58d7c8', 400: '#2bbdaf',
          500: '#13a196', 600: '#0d8179', 700: '#0f6762', 800: '#11524f', 900: '#124442',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
