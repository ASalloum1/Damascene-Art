import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  base: process.env.APP_BASE_PATH || '/',
  server: {
    port: Number(process.env.PORT || 5174),
    strictPort: true,
  },
  optimizeDeps: {
    include: ['lucide-react', 'recharts'],
  },
});
