/** @type {import('tailwindcss').Config} */
export default {
  // Tell Tailwind which files to scan for class names
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      // SkillBridge brand colors (matching Figma prototype)
      colors: {
        primary: {
          50:  '#EEF2FF',
          100: '#E0E7FF',
          500: '#6366F1',
          600: '#4F46E5',   // Main Indigo
          700: '#4338CA',
        },
        success: {
          500: '#10B981',   // Emerald green
        },
        warning: {
          500: '#F59E0B',   // Amber
        },
      },
    },
  },
  plugins: [],
};
