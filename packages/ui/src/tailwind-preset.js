/**
 * packages/ui/tailwind-preset.js — OWNER: Aaryaa (§9 item 1).
 *
 * Lifted verbatim from the Stitch export (stitch_blanket_run_relief_app.zip,
 * code.html <script id="tailwind-config">). Stitch is the design source of
 * truth; this file is the machine-readable copy of it. If a token changes in
 * Stitch, change it HERE, not in a component.
 *
 * §9 shared duties: design tokens + accessibility pass are Aaryaa's.
 */
export default {
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        primary: '#EA7B24',
        'on-primary': '#1E1B18',
        'primary-container': '#F7EBDF',
        'on-primary-container': '#8A3E05',
        secondary: '#F8CB46',
        'on-secondary': '#1E1B18',
        'secondary-container': '#FFF6DB',
        'on-secondary-container': '#694B00',
        sage: '#3B9E5C',
        'sage-bg': '#EAF5EE',
        'sage-text': '#236B3B',
        'reroute-bg': '#FFF1E3',
        'reroute-text': '#9E4404',
        'reroute-border': '#F5CFA8',
        background: '#FAF6F1',
        'on-background': '#1E1B18',
        surface: '#FFFFFF',
        'on-surface': '#1E1B18',
        'surface-muted': '#F7EBDF',
        'on-surface-muted': '#726A62',
        outline: '#EFE8DF',
        'outline-strong': '#D9CFC3',
        'info-bg': '#EBF3FA',
        'info-text': '#1E5B8C',
        error: '#BA1A1A',
        'on-error': '#FFFFFF',
        // Added for the error-recovery surfaces the Stitch export does not
        // cover (§6 — every error code needs its own recovery UI).
        'error-bg': '#FFEDEA',
        'error-border': '#F3C4BC',
      },
      borderRadius: {
        sm: '8px',
        DEFAULT: '12px',
        md: '12px',
        lg: '16px',
        xl: '20px',
        full: '9999px',
      },
      spacing: {
        'gutter-xs': '4px',
        'gutter-sm': '8px',
        'gutter-md': '12px',
        'gutter-lg': '16px',
        'gutter-xl': '24px',
        'page-margin': '16px',
        section: '20px',
      },
      fontFamily: {
        display: ['"Plus Jakarta Sans"', 'sans-serif'],
        headline: ['"Plus Jakarta Sans"', 'sans-serif'],
        title: ['"Plus Jakarta Sans"', 'sans-serif'],
        body: ['"Plus Jakarta Sans"', 'sans-serif'],
        label: ['"Plus Jakarta Sans"', 'sans-serif'],
      },
      fontSize: {
        'display-lg': ['36px', { lineHeight: '42px', letterSpacing: '-0.75px', fontWeight: '800' }],
        'display-lg-mobile': ['28px', { lineHeight: '34px', letterSpacing: '-0.5px', fontWeight: '800' }],
        'headline-lg': ['22px', { lineHeight: '28px', letterSpacing: '-0.25px', fontWeight: '700' }],
        'headline-md': ['18px', { lineHeight: '24px', letterSpacing: '-0.15px', fontWeight: '700' }],
        'title-md': ['15px', { lineHeight: '20px', letterSpacing: '0px', fontWeight: '700' }],
        'body-md': ['14px', { lineHeight: '20px', letterSpacing: '0px', fontWeight: '500' }],
        'body-sm': ['13px', { lineHeight: '18px', letterSpacing: '0px', fontWeight: '500' }],
        'label-lg': ['14px', { lineHeight: '18px', letterSpacing: '0.1px', fontWeight: '700' }],
        'label-sm': ['12px', { lineHeight: '16px', letterSpacing: '0.2px', fontWeight: '600' }],
      },
      transitionDuration: { 'state-change': '120ms', 'surface-enter': '200ms' },
      transitionDelay: { 'state-change': '0ms', 'surface-enter': '0ms' },
      transitionTimingFunction: {
        'state-change': 'ease-out',
        'surface-enter': 'cubic-bezier(0.2, 0, 0, 1)',
      },
    },
  },
};
