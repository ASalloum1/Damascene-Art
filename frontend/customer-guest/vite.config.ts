import path from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { backendProxy } from '../vite-backend-proxy.mjs';

// The texts, countries and rules that the three apps share.
const shared = path.resolve(import.meta.dirname, '../shared');

export default defineConfig({
  plugins: [react()],
  base: process.env.APP_BASE_PATH || '/',
  resolve: { alias: { '@shared': shared }, dedupe: ['react', 'react-dom', 'lucide-react', 'maplibre-gl'] },
  optimizeDeps: { exclude: ['maplibre-gl'] },
  build: { target: 'es2022', rolldownOptions: { input: { index: path.resolve(import.meta.dirname, 'index.html'), staff: path.resolve(import.meta.dirname, 'staff/login.html') } } },
  server: { port: Number(process.env.PORT || 5173), strictPort: true, proxy: backendProxy(), forwardConsole: false },
});
