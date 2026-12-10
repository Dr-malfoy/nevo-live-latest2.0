/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        primary: {
          50: '#fdf4f5',
          100: '#fbe6e9',
          200: '#f0b8b8',
          300: '#e294a0',
          400: '#d47686',
          500: '#c75f71',
          600: '#b04b5d',
          700: '#923a4b',
          800: '#77313f',
          900: '#5e2833',
        },
        palette: {
          rose: '#C75F71',
          blush: '#F0B8B8',
          sage: '#A2AE9D',
          espresso: '#54463A',
        },
        brand: {
          indigo: '#C75F71',
          purple: '#A2AE9D',
          pink: '#F0B8B8',
          cyan: '#2AB6E4',
          gold: '#F5A623',
        },
        dark: {
          50: 'rgb(var(--dark-50) / <alpha-value>)',
          100: 'rgb(var(--dark-100) / <alpha-value>)',
          200: 'rgb(var(--dark-200) / <alpha-value>)',
          300: 'rgb(var(--dark-300) / <alpha-value>)',
          400: 'rgb(var(--dark-400) / <alpha-value>)',
          500: 'rgb(var(--dark-500) / <alpha-value>)',
          600: 'rgb(var(--dark-600) / <alpha-value>)',
          700: 'rgb(var(--dark-700) / <alpha-value>)',
          800: 'rgb(var(--dark-800) / <alpha-value>)',
          850: 'rgb(var(--dark-850) / <alpha-value>)',
          900: 'rgb(var(--dark-900) / <alpha-value>)',
          950: 'rgb(var(--dark-950) / <alpha-value>)',
        },
      },
      boxShadow: {
        glass: '0 8px 32px rgba(15, 23, 42, 0.06)',
        'glass-dark': '0 12px 40px rgba(0, 0, 0, 0.45)',
        glow: '0 8px 28px -4px rgba(99, 102, 241, 0.35)',
      },
      transitionTimingFunction: {
        smooth: 'cubic-bezier(0.22, 1, 0.36, 1)',
      },
    },
  },
  plugins: [],
};
