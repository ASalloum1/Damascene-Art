import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { backendProxy } from '../vite-backend-proxy.mjs'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  resolve: { dedupe: ['react', 'react-dom'] },
  base: process.env.APP_BASE_PATH || '/',
  server: {
    port: Number(process.env.PORT || 5175),
    strictPort: true,
    proxy: backendProxy(),
  },
  optimizeDeps: {
    // Pre-bundle barrel-imported icon library to eliminate
    // 200-800ms cold-start cost from lucide-react's barrel index.
    include: ['lucide-react'],
  },
})
