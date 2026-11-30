import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { backendProxy } from '../vite-backend-proxy.mjs';

export default defineConfig({
  plugins: [react()],
  resolve: { dedupe: ['react', 'react-dom'] },
  base: process.env.APP_BASE_PATH || '/',
  server: {
    port: Number(process.env.PORT || 5174),
    strictPort: true,
    proxy: backendProxy(),
  },
  optimizeDeps: {
    include: ['lucide-react', 'recharts'],
  },
});
