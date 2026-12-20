import type { Config } from 'tailwindcss';

const config: Config = {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        background: '#000000',
        'on-background': '#B3B3B3',
        surface: '#0D0D0D',
        'on-surface': '#B3B3B3',
        'surface-container': '#141414',
        'on-surface-variant': '#7A7A7A',
        primary: '#B91C1C',
        'on-primary': '#E2E2E2',
        'primary-hover': '#991B1B',
        success: '#15803D',
        'on-success': '#F3F3F3',
        outline: '#242424',
        'outline-focus': '#B91C1C',
      },
      borderRadius: {
        sm: '4px',
        DEFAULT: '8px',
        md: '12px',
        lg: '16px',
        full: '9999px',
      },
      spacing: {
        'gutter-xs': '4px',
        'gutter-sm': '8px',
        'gutter-md': '16px',
        'gutter-lg': '24px',
        'gutter-xl': '32px',
        section: '40px',
        'page-margin': '24px',
      },
      minHeight: {
        touch: '56px',
        otp: '64px',
        'touch-sm': '44px',
      },
      minWidth: {
        touch: '56px',
        'touch-sm': '44px',
      },
      fontFamily: {
        display: ['"Spline Sans Mono"', 'monospace'],
        code: ['"Spline Sans Mono"', 'monospace'],
        headline: ['"Albert Sans"', 'sans-serif'],
        body: ['"Commissioner"', 'sans-serif'],
        label: ['"Commissioner"', 'sans-serif'],
      },
      fontSize: {
        'display-lg': ['36px', { lineHeight: '40px', letterSpacing: '6px', fontWeight: '700' }],
        'display-lg-mobile': ['28px', { lineHeight: '32px', letterSpacing: '5px', fontWeight: '700' }],
        'code-otp': ['28px', { lineHeight: '32px', letterSpacing: '0px', fontWeight: '700' }],
        'headline-md': ['20px', { lineHeight: '28px', letterSpacing: '0.5px', fontWeight: '600' }],
        'body-md': ['16px', { lineHeight: '24px', letterSpacing: '0px', fontWeight: '500' }],
        'label-lg': ['15px', { lineHeight: '20px', letterSpacing: '1.5px', fontWeight: '700' }],
        'label-sm': ['12px', { lineHeight: '16px', letterSpacing: '2px', fontWeight: '500' }],
      },
      transitionDuration: {
        'state-change': '100ms',
        'surface-enter': '200ms',
      },
      transitionDelay: {
        'state-change': '0ms',
        'surface-enter': '0ms',
      },
      transitionTimingFunction: {
        'state-change': 'ease-out',
        'surface-enter': 'cubic-bezier(0.2, 0, 0, 1)',
      },
    },
  },
  plugins: [],
};

export default config;
