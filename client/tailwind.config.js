/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        // Semantic theme-aware surface, text, border & dynamic accent tokens
        th: {
          canvas: 'rgb(var(--nl-canvas) / <alpha-value>)',
          surface: 'rgb(var(--nl-surface) / <alpha-value>)',
          elevated: 'rgb(var(--nl-elevated) / <alpha-value>)',
          subtle: 'rgb(var(--nl-subtle) / <alpha-value>)',
          border: 'rgb(var(--nl-border) / <alpha-value>)',
          'border-strong': 'rgb(var(--nl-border-strong) / <alpha-value>)',
          text: 'rgb(var(--nl-text) / <alpha-value>)',
          'text-secondary': 'rgb(var(--nl-text-secondary) / <alpha-value>)',
          'text-muted': 'rgb(var(--nl-text-muted) / <alpha-value>)',
          accent: 'rgb(var(--nl-accent) / <alpha-value>)',
          'accent-hover': 'rgb(var(--nl-accent-hover) / <alpha-value>)',
          'accent-soft': 'rgb(var(--nl-accent-soft) / <alpha-value>)',
          'accent-text': 'rgb(var(--nl-accent-text) / <alpha-value>)',
          'accent-border': 'rgb(var(--nl-accent-border) / <alpha-value>)',
          'accent-secondary': 'rgb(var(--nl-accent-secondary) / <alpha-value>)',
        },
        // Preserved legacy palette tokens for compatibility
        midnight: {
          DEFAULT: '#101126',
          50: '#F4F4F8',
          100: '#E4E3ED',
          200: '#C4C2D7',
          300: '#9B97BC',
          400: '#6D679E',
          500: '#48427F',
          600: '#2E2A63',
          700: '#1D1A45',
          800: '#151433',
          900: '#101126',
          950: '#0A0A18',
        },
        violet: {
          electric: '#7757FF',
          hover: '#6442FA',
          glow: 'rgba(119, 87, 255, 0.35)',
        },
        citrus: {
          acid: '#D8FF5E',
          hover: '#C7F248',
          glow: 'rgba(216, 255, 94, 0.35)',
          dark: '#1B2404',
        },
        coral: {
          pop: '#FF785A',
          hover: '#F26241',
          glow: 'rgba(255, 120, 90, 0.35)',
        },
        lavender: {
          soft: '#E9E5FF',
          tint: '#F3F0FF',
        },
        surface: {
          DEFAULT: '#24233E',
          card: '#181830',
          border: 'rgba(233, 229, 255, 0.08)',
          hover: '#2E2C4E',
          glass: 'rgba(36, 35, 62, 0.65)',
        },
        brand: {
          DEFAULT: '#4F46E5',
          hover: '#4338CA',
          violet: '#7C3AED',
          50: '#EEF2FF',
          100: '#E0E7FF',
          200: '#C7D2FE',
          500: '#6366F1',
          600: '#4F46E5',
          700: '#4338CA',
        },
        canvas: {
          DEFAULT: '#F8FAFC',
          pure: '#FFFFFF',
          subtle: '#F1F5F9',
          border: '#E2E8F0',
        }
      },
      fontFamily: {
        heading: ['"Space Grotesk"', 'sans-serif'],
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'monospace'],
      },
      boxShadow: {
        'glow-violet': '0 0 25px -5px rgba(119, 87, 255, 0.4)',
        'glow-citrus': '0 0 25px -5px rgba(216, 255, 94, 0.45)',
        'glow-coral': '0 0 25px -5px rgba(255, 120, 90, 0.4)',
        'neomorphism': '6px 6px 14px #0c0d1d, -6px -6px 14px #14152f',
        'card': 'var(--nl-shadow-card)',
        'card-hover': 'var(--nl-shadow-card-hover)',
        'nav': 'var(--nl-shadow-nav)',
      },
      animation: {
        'float-slow': 'float 7s ease-in-out infinite',
        'pulse-subtle': 'pulseSlow 4s cubic-bezier(0.4, 0, 0.6, 1) infinite',
        'shine': 'shine 2.5s infinite',
        'scaleUp': 'scaleUp 0.2s ease-out forwards',
      },
      keyframes: {
        float: {
          '0%, 100%': { transform: 'translateY(0px)' },
          '50%': { transform: 'translateY(-10px)' },
        },
        pulseSlow: {
          '0%, 100%': { opacity: '1' },
          '50%': { opacity: '0.7' },
        },
        shine: {
          '100%': { left: '125%' },
        },
        scaleUp: {
          '0%': { opacity: '0', transform: 'scale(0.95) translateY(6px)' },
          '100%': { opacity: '1', transform: 'scale(1) translateY(0)' },
        }
      }
    },
  },
  plugins: [],
}
