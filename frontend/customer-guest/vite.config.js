import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { backendProxy } from '../vite-backend-proxy.mjs'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  optimizeDeps: { exclude: ['maplibre-gl'] },
  resolve: { dedupe: ['react', 'react-dom', 'lucide-react', 'maplibre-gl'] },
  base: process.env.APP_BASE_PATH || '/',
  server: {
    port: Number(process.env.PORT || 5173),
    strictPort: true,
    proxy: backendProxy(),
  },
})
