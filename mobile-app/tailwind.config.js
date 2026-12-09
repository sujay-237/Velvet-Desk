/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        ivory: '#F4F5F3',       // Blossom Petal Ivory canvas
        paper: '#FFFFFF',       // Frosted White Petal cards
        champagne: '#EAECEF',   // Cool Mineral Mist surface
        sakura: '#D5B5C1',      // Blush Sakura Petal (Swatch 5)
        taupe: '#8E9294',       // Dove Grey (Swatch 2)
        driftwood: '#525E58',   // Mineral Evergreen Slate
        merlot: '#254F5B',      // Deep Aegean Petrol Teal (Swatch 4)
        merlotDeep: '#1A3A44',
        bronze: '#4E9B88',      // Jade Eucalyptus (Swatch 3)
        obsidian: '#2D3B34',    // Deep Evergreen Charcoal (Swatch 1)
        emeraldSafe: '#2E7D5B',
        crimsonAlert: '#B83245',
      },
      fontFamily: {
        serif: ['"Playfair Display"', '"Cormorant Garamond"', 'Georgia', 'serif'],
        sans: ['"Plus Jakarta Sans"', '"DM Sans"', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'monospace'],
      },
      boxShadow: {
        editorial: '0 8px 24px rgba(45, 59, 52, 0.08)',
        card: '0 4px 12px rgba(45, 59, 52, 0.05)',
      },
    },
  },
  plugins: [],
};
