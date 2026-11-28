import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  cacheDir: '.vite-multi-images',
  base: process.env.APP_BASE_PATH || '/',
  server: {
    port: Number(process.env.PORT || 5175),
    strictPort: true,
  },
  optimizeDeps: {
    // Pre-bundle barrel-imported icon library and DnD kit to eliminate
    // cold-start 504 Outdated Optimize Dep races in prototype lazy chunks.
    include: ['lucide-react', '@dnd-kit/core', '@dnd-kit/sortable', '@dnd-kit/utilities'],
  },
})
