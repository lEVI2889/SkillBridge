// ============================================================
// FILE: vite.config.js
// PURPOSE: Configure the Vite development server
// ============================================================
// Vite is a build tool that:
//   1. Runs a fast dev server with hot-reload
//   2. Bundles your React code for production
// ============================================================

import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],  // Enable React support (JSX, Fast Refresh)
  server: {
    port: 5173,        // Frontend runs on port 5173
    proxy: {
      // Proxy API requests to our backend during development
      // When frontend calls "/api/...", Vite forwards it to localhost:1163
      '/api': {
        target: 'http://localhost:1163',
        changeOrigin: true,
      },
    },
  },
});
