/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        // shadcn/ui-style semantic tokens bound to the CSS variables in
        // globals.css (:root light, .dark, and the .theme-wink dark-lime
        // console theme). Utilities like bg-background / bg-card /
        // text-muted-foreground resolve the var AT THE ELEMENT, so a
        // theme wrapper div (.theme-wink) re-skins the whole dashboard
        // without touching component code.
        background: 'hsl(var(--background))',
        foreground: 'hsl(var(--foreground))',
        card: {
          DEFAULT: 'hsl(var(--card))',
          foreground: 'hsl(var(--card-foreground))',
        },
        popover: {
          DEFAULT: 'hsl(var(--popover))',
          foreground: 'hsl(var(--popover-foreground))',
        },
        muted: {
          DEFAULT: 'hsl(var(--muted))',
          foreground: 'hsl(var(--muted-foreground))',
        },
        secondary: {
          DEFAULT: 'hsl(var(--secondary))',
          foreground: 'hsl(var(--secondary-foreground))',
        },
        destructive: {
          DEFAULT: 'hsl(var(--destructive))',
          foreground: 'hsl(var(--destructive-foreground))',
        },
        border: 'hsl(var(--border))',
        input: 'hsl(var(--input))',
        ring: 'hsl(var(--ring))',
        primary: {
          DEFAULT: 'hsl(var(--primary))',
          foreground: 'hsl(var(--primary-foreground))',
          50: '#E6FAF8',
          100: '#CCF5F1',
          200: '#99EBE3',
          300: '#66E0D5',
          400: '#33D6C7',
          500: '#2EC4B6',
          600: '#25A99A',
          700: '#1C8E7E',
          800: '#137362',
          900: '#0A5846',
        },
        accent: {
          DEFAULT: 'hsl(var(--accent))',
          50: '#FFF0EB',
          100: '#FFE1D6',
          200: '#FFC3AD',
          300: '#FFA585',
          400: '#FF875D',
          500: '#FF6B35',
          600: '#E05A2A',
          700: '#C14A1F',
          800: '#A23B15',
          900: '#842C0A',
        },
        dark: {
          DEFAULT: '#1A1A2E',
          50: '#2D2D44',
          100: '#40405A',
          200: '#535370',
          300: '#666686',
          400: '#79799C',
          500: '#8C8CB2',
          600: '#9F9FC8',
          700: '#B2B2DE',
          800: '#C5C5F4',
          900: '#E0E0FF',
        },
        // WalkIn Engine marketing brand (design spec palette).
        wink: {
          lime: '#C6F432',
          lime2: '#8DBB00',
          ink: '#11130E',
          black: '#0B0B0C',
          soft: '#F7F9F2',
          orange: '#FF8B35',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'monospace'],
      },
      animation: {
        'pulse-slow': 'pulse 3s cubic-bezier(0.4, 0, 0.6, 1) infinite',
        'gradient': 'gradient 8s linear infinite',
        'float': 'float 6s ease-in-out infinite',
      },
      keyframes: {
        gradient: {
          '0%, 100%': { backgroundPosition: '0% 50%' },
          '50%': { backgroundPosition: '100% 50%' },
        },
        float: {
          '0%, 100%': { transform: 'translateY(0px)' },
          '50%': { transform: 'translateY(-20px)' },
        },
      },
      backgroundImage: {
        'gradient-radial': 'radial-gradient(var(--tw-gradient-stops))',
        'gradient-conic': 'conic-gradient(from 180deg at 50% 50%, var(--tw-gradient-stops))',
      },
    },
  },
  plugins: [require('tailwindcss-animate')],
};
