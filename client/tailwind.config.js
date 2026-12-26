/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        canvas: '#0b0f17',
        surface: '#111827',
        surfaceHover: '#161f32',
        borderSubtle: '#1f2937',
        accent: '#3b82f6',
      },
    },
  },
  plugins: [],
};
