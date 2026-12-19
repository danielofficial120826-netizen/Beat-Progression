import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        stage: {
          bg: '#05070c',
          surface: '#0d121d',
          panel: '#141c2c',
          border: '#243149',
          text: '#f8fafc',
          muted: '#94a3b8'
        },
        stem: {
          beats: '#ef4444',
          bass: '#10b981',
          strings: '#3b82f6',
          interlude: '#f59e0b',
          fx: '#a855f7'
        }
      },
      animation: {
        'pulse-fast': 'pulse 0.55s cubic-bezier(0.4, 0, 0.6, 1) infinite'
      }
    }
  },
  plugins: []
};

export default config;
