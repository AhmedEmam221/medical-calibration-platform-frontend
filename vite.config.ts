import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// The Laravel API is served from /api/v1 (see backend/routes/api.php).
// In development, relative /api calls are proxied to the local Laravel server.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: true,
      },
    },
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: './src/test/setup.ts',
    css: true,
    // Component tests exercise the UI against the in-browser demo gateway so no
    // test ever touches the Laravel API or real data. apiClient tests mock fetch.
    env: { VITE_DEMO_MODE: 'true', VITE_API_BASE_URL: 'http://api.test/api/v1' },
  },
});
