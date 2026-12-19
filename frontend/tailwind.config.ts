import type { Config } from 'tailwindcss';

const config: Config = {
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        lac: {
          cream: '#FAF7F2',
          sand: '#F2EAE0',
          crimson: '#8B261D',
          terracotta: '#A93A2C',
          gold: '#C59B27',
          jade: '#1E5644',
          ink: '#1F2937',
          muted: '#6B7280',
        },
      },
      fontFamily: {
        sans: ['"Segoe UI"', 'Arial', 'sans-serif'],
        serif: ['Cambria', '"Times New Roman"', 'serif'],
      },
    },
  },
  plugins: [],
};

export default config;
