import { homedir } from 'node:os';
import path from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Photos, the logo, films and the build stay outside the repository, because it is public.
const media = process.env.NEW_STOREFRONT_MEDIA ?? path.join(homedir(), '.local/share/damascene-art/redesign-from-zero-2');
const backend = process.env.BACKEND_ORIGIN ?? 'http://127.0.0.1:5872';
const reverb = process.env.REVERB_ORIGIN ?? 'http://127.0.0.1:5873';
const proxy = { ...Object.fromEntries(['/api', '/sanctum', '/storage'].map((route) => [`^${route}(?:/|$)`, { target: backend }])), '^/app(?:/|$)': { target: reverb, ws: true } };
// The texts, countries and rules that the three apps share.
const shared = path.resolve(import.meta.dirname, '../frontend/shared');

export default defineConfig({
  plugins: [react()],
  resolve: { alias: { '@shared': shared }, dedupe: ['react', 'react-dom', 'lucide-react', 'maplibre-gl'] },
  optimizeDeps: { exclude: ['maplibre-gl'] },
  publicDir: path.join(media, 'public'),
  build: { outDir: path.join(media, 'dist'), emptyOutDir: true, target: 'es2022', rolldownOptions: { input: { index: path.resolve(import.meta.dirname, 'index.html'), staff: path.resolve(import.meta.dirname, 'staff/login.html') } } },
  server: { host: '127.0.0.1', proxy, forwardConsole: false, fs: { allow: ['.', shared, media] } },
  preview: { host: '127.0.0.1', proxy },
});
