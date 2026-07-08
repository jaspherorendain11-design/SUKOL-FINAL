/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'Fira Code', 'Consolas', 'monospace'],
      },
      colors: {
        primary: {
          50: '#ecfeff',
          100: '#cffafe',
          200: '#a5f3fc',
          300: '#67e8f9',
          400: '#22d3ee',
          500: '#00D4FF',
          600: '#00b8e0',
          700: '#0097b8',
          800: '#007a94',
          900: '#006078',
        },
        surface: {
          50: '#f8fafc',
          100: '#f1f5f9',
          200: '#e2e8f0',
          300: '#cbd5e1',
          400: '#94a3b8',
          500: '#64748b',
          600: '#475569',
          700: '#334155',
          800: '#1e293b',
          900: '#0f172a',
        },
        base: {
          DEFAULT: '#080C12',
          panel: '#0F172A',
          card: 'rgba(15,23,42,0.8)',
          inset: 'rgba(0,0,0,0.4)',
        },
        accent: {
          cyan: '#00D4FF',
          green: '#34D399',
          amber: '#FBBF24',
          red: '#F87171',
          blue: '#38BDF8',
          purple: '#A78BFA',
          orange: '#FB923C',
        },
      },
      boxShadow: {
        'card': '0 1px 3px rgba(0,0,0,0.5), 0 1px 2px rgba(0,0,0,0.4)',
        'card-md': '0 4px 16px rgba(0,0,0,0.4)',
        'card-lg': '0 8px 32px rgba(0,0,0,0.5)',
        'glow-cyan': '0 0 20px rgba(0,212,255,0.2), 0 0 40px rgba(0,212,255,0.08)',
        'glow-green': '0 0 20px rgba(52,211,153,0.2)',
        'glow-amber': '0 0 20px rgba(251,191,36,0.2)',
        'glow-red': '0 0 20px rgba(248,113,113,0.2)',
        'inner-glow': 'inset 0 0 20px rgba(0,212,255,0.04)',
      },
      borderRadius: {
        'card': '12px',
        'xl': '12px',
        '2xl': '16px',
        '3xl': '24px',
      },
      animation: {
        'fade-in': 'fadeIn 0.25s ease-out both',
        'slide-in': 'slideIn 0.2s ease-out both',
        'pulse-glow': 'pulseGlow 2s ease-in-out infinite',
        'shimmer': 'shimmer 1.5s ease-in-out infinite',
        'spin': 'spin 1s linear infinite',
        'pulse-slow': 'pulse 3s cubic-bezier(0.4, 0, 0.6, 1) infinite',
        'blink': 'blink 1s step-end infinite',
      },
      keyframes: {
        fadeIn: {
          '0%': { opacity: '0', transform: 'translateY(6px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        slideIn: {
          '0%': { opacity: '0', transform: 'translateX(-8px)' },
          '100%': { opacity: '1', transform: 'translateX(0)' },
        },
        pulseGlow: {
          '0%, 100%': { boxShadow: '0 0 6px rgba(0,212,255,0.4)' },
          '50%': { boxShadow: '0 0 14px rgba(0,212,255,0.8), 0 0 24px rgba(0,212,255,0.3)' },
        },
        shimmer: {
          '0%': { backgroundPosition: '-200% 0' },
          '100%': { backgroundPosition: '200% 0' },
        },
        blink: {
          '0%, 100%': { opacity: '1' },
          '50%': { opacity: '0' },
        },
      },
    },
  },
  plugins: [],
};
