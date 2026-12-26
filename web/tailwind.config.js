/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        navy: {
          50: '#f0f4f9',
          100: '#dce5f1',
          200: '#bccce3',
          300: '#8fa9cf',
          400: '#5d7fb6',
          500: '#395d96',
          600: '#29467a',
          700: '#1f365f',
          800: '#172846',
          900: '#0f1b30',
          950: '#0a1222',
        },
        teal: {
          50: '#effcfb',
          100: '#c7f5f2',
          200: '#90ebe5',
          300: '#51d8d2',
          400: '#22bdb9',
          500: '#0ea19e',
          600: '#0a8081',
          700: '#0d6668',
          800: '#105154',
          900: '#124346',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
