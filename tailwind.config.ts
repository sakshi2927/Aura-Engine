import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}', './lib/**/*.{ts,tsx}'],
  theme: {
    extend: {
      boxShadow: {
        glow: '0 0 0 1px rgba(255,255,255,0.08), 0 24px 60px rgba(2,6,23,0.45)'
      },
      colors: {
        ink: {
          950: '#07111f'
        }
      }
    }
  },
  plugins: []
};

export default config;
