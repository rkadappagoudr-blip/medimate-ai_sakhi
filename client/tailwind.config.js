/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        // Medical Theme & Colour Palette (User Specified)
        medblue: {
          50: '#edf6fd',
          100: '#d7ebfb',
          200: '#b4daf7',
          300: '#83c2f1',
          400: '#4fa4e9',
          500: '#1976D2', // Primary Medical Blue
          600: '#1565C0',
          700: '#0D47A1',
          800: '#0c3b82',
          900: '#0a2e66',
        },
        softteal: {
          50: '#e0f2f1',
          100: '#b2dfdb',
          200: '#80cbc4',
          300: '#4db6ac',
          400: '#26A69A', // Secondary Soft Teal
          500: '#009688',
          600: '#00897B',
          700: '#00796B',
          800: '#00695c',
          900: '#004d40',
        },
        medgreen: {
          50: '#e8f5e9',
          100: '#c8e6c9',
          200: '#a5d6a7',
          300: '#81c784',
          400: '#4CAF50',
          500: '#2E7D32', // Soft Green for Successful Medical Activities
          600: '#1b5e20',
        },
        navy: {
          50: '#edf1f7',
          100: '#dbe3ee',
          200: '#b7c7dc',
          300: '#94abca',
          400: '#5a789f',
          500: '#3a5375',
          600: '#26364A', // Text Dark Navy
          700: '#1e2b3b',
          800: '#17212e',
          900: '#101720',
          950: '#090d13',
        },
        // MediMate AI Brand Palette (Enhanced with Exact Medical Values)
        midnight: {
          50: '#edf2f7',
          100: '#dce5ee',
          200: '#b9cde0',
          300: '#8caecd',
          400: '#588bb7',
          500: '#336fa2',
          600: '#26364A', // Dark Navy
          700: '#1f2e40',
          800: '#172433',
          900: '#111b27',
          950: '#0c131c',
        },
        ocean: {
          50: '#edf6fd',
          100: '#d7ebfb',
          200: '#b4daf7',
          300: '#83c2f1',
          400: '#4fa4e9',
          500: '#1976D2', // Medical Blue
          600: '#1565C0',
          700: '#0D47A1',
          800: '#0c3b82',
          900: '#0a2e66',
        },
        teal: {
          50: '#e0f2f1',
          100: '#b2dfdb',
          200: '#80cbc4',
          300: '#4db6ac',
          400: '#26A69A', // Soft Teal
          500: '#009688',
          600: '#00897B',
          700: '#00796B',
          800: '#00695c',
          900: '#004d40',
        },
        brand: {
          navy: '#26364A',
          dark: '#111b27',
          blue: '#1976D2',
          teal: '#26A69A',
          green: '#2E7D32',
          light: '#F4F9FD', // Very Light Blue Background
          white: '#FFFFFF',
          gray: '#E2E8F0',
          muted: '#64748B',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        display: ['Inter', 'system-ui', 'sans-serif'],
      },
      fontSize: {
        'xs': ['0.75rem', { lineHeight: '1rem' }],
        'sm': ['0.875rem', { lineHeight: '1.25rem' }],
        'base': ['1rem', { lineHeight: '1.5rem' }],
        'lg': ['1.125rem', { lineHeight: '1.75rem' }],
        'xl': ['1.25rem', { lineHeight: '1.75rem' }],
        '2xl': ['1.5rem', { lineHeight: '2rem' }],
        '3xl': ['1.875rem', { lineHeight: '2.25rem' }],
        '4xl': ['2.25rem', { lineHeight: '2.5rem' }],
      },
      boxShadow: {
        'glass': '0 8px 32px rgba(0, 0, 0, 0.08)',
        'card': '0 2px 12px rgba(0, 0, 0, 0.06)',
        'card-hover': '0 4px 20px rgba(0, 0, 0, 0.1)',
        'nav': '0 -2px 10px rgba(0, 0, 0, 0.05)',
      },
      borderRadius: {
        'xl': '0.75rem',
        '2xl': '1rem',
        '3xl': '1.5rem',
      },
      animation: {
        'fade-in': 'fadeIn 0.3s ease-out',
        'slide-up': 'slideUp 0.3s ease-out',
        'pulse-soft': 'pulseSoft 2s infinite',
      },
      keyframes: {
        fadeIn: {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        slideUp: {
          '0%': { opacity: '0', transform: 'translateY(10px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        pulseSoft: {
          '0%, 100%': { opacity: '1' },
          '50%': { opacity: '0.7' },
        },
      },
    },
  },
  plugins: [],
};

