/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        parchment: {
          50: '#FFFDF9',
          100: '#FAF6EE',
          200: '#F2EBE0',
          300: '#E8DFD1',
          400: '#D6C8B4',
        },
        espresso: {
          950: '#14100D',
          900: '#1B1612',
          850: '#221C17',
          800: '#2A231D',
          700: '#3B3129',
          600: '#55473C',
        },
        ink: {
          DEFAULT: '#241C15',
          muted: '#6B5D50',
          soft: '#968678',
        },
        terracotta: {
          DEFAULT: '#B55239',
          hover: '#9E432C',
          light: '#D97757',
          soft: '#F5E4DE',
        },
        amberbook: {
          DEFAULT: '#C68B3C',
          light: '#E3AE58',
          soft: '#FBF0D9',
        },
        sage: {
          DEFAULT: '#3E6B58',
          light: '#67A589',
          soft: '#E3F0EA',
        },
      },
      fontFamily: {
        serif: ['"Fraunces"', 'Georgia', 'serif'],
        sans: ['"Plus Jakarta Sans"', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'monospace'],
      },
      boxShadow: {
        book: '0 8px 24px -6px rgba(36, 28, 21, 0.18), 0 2px 6px -1px rgba(36, 28, 21, 0.08)',
        card: '0 2px 12px -2px rgba(36, 28, 21, 0.06), 0 1px 3px rgba(36, 28, 21, 0.04)',
      },
      keyframes: {
        fadeUp: {
          '0%': { opacity: '0', transform: 'translateY(8px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        fadeIn: {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
      },
      animation: {
        fadeUp: 'fadeUp 0.28s cubic-bezier(0.22, 1, 0.36, 1) both',
        fadeIn: 'fadeIn 0.2s ease-out both',
      },
    },
  },
  plugins: [],
};
