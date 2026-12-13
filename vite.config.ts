import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// GitHub Pages serves the site from /<repository-name>/.
// The deploy workflow sets VITE_BASE automatically; locally the site runs at /.
export default defineConfig({
  base: process.env.VITE_BASE || '/',
  plugins: [react()],
  build: {
    chunkSizeWarningLimit: 600,
    rollupOptions: {
      output: {
        // Long-lived vendor chunks: they change rarely, so returning visitors keep them cached across deploys.
        manualChunks(id: string) {
          if (!id.includes('node_modules')) return undefined;
          if (/[\\/](leaflet|react-leaflet|leaflet\.markercluster|@react-leaflet)[\\/]/.test(id)) return 'map';
          if (/[\\/]@supabase[\\/]/.test(id)) return 'supabase';
          if (/[\\/](react|react-dom|scheduler|react-router|react-router-dom|i18next|react-i18next)[\\/]/.test(id)) return 'react';
          return 'vendor';
        },
      },
    },
  },
});
