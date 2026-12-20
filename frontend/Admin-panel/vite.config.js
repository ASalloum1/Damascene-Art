import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { backendProxy } from '../vite-backend-proxy.mjs';

export default defineConfig({
  plugins: [react()],
  resolve: {
    dedupe: ['react', 'react-dom', 'lucide-react', 'gsap', '@gsap/react', '@dnd-kit/core', '@dnd-kit/sortable', '@dnd-kit/utilities', 'maplibre-gl'],
    alias: {
      'lucide-react': fileURLToPath(new URL('./node_modules/lucide-react', import.meta.url)),
      gsap: fileURLToPath(new URL('./node_modules/gsap', import.meta.url)),
      '@gsap/react': fileURLToPath(new URL('./node_modules/@gsap/react', import.meta.url)),
      // frontend/shared imports these; resolve them from this app like lucide-react and gsap.
      '@dnd-kit/core': fileURLToPath(new URL('./node_modules/@dnd-kit/core', import.meta.url)),
      '@dnd-kit/sortable': fileURLToPath(new URL('./node_modules/@dnd-kit/sortable', import.meta.url)),
      '@dnd-kit/utilities': fileURLToPath(new URL('./node_modules/@dnd-kit/utilities', import.meta.url)),
    },
  },
  base: process.env.APP_BASE_PATH || '/',
  server: {
    port: Number(process.env.PORT || 5174),
    strictPort: true,
    proxy: backendProxy(),
  },
  optimizeDeps: {
    exclude: ['maplibre-gl'],
    include: ['lucide-react', 'recharts'],
  },
});
