import { readFileSync } from 'node:fs';
import path from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { backendProxy } from '../vite-backend-proxy.mjs';

// The texts, countries and rules that the three apps share.
const shared = path.resolve(import.meta.dirname, '../shared');

// Keep the notices with the distributed fonts and icons, including the SVGs copied into src/.
const notices = [
  'src/picture/fonts/OFL.txt',
  'src/parts/flags/LICENSE',
  'src/parts/lucide/LICENSE',
  'node_modules/lucide-react/LICENSE',
  'node_modules/@fontsource/aref-ruqaa/LICENSE',
  'node_modules/@fontsource-variable/alyamama/LICENSE',
];

export default defineConfig({
  plugins: [react(), {
    name: 'storefront-asset-notices',
    apply: 'build',
    generateBundle() {
      const source = [
        'Google and the Google G logo are trademarks of Google LLC. Sign-in button guidelines: https://developers.google.com/identity/branding-guidelines',
        ...notices.map(file => `${file}\n\n${readFileSync(path.resolve(import.meta.dirname, file), 'utf8').trim()}`),
      ].join('\n\n');
      this.emitFile({ type: 'asset', fileName: 'third-party-licenses.txt', source: source + '\n' });
    },
  }],
  base: process.env.APP_BASE_PATH || '/',
  resolve: { alias: { '@shared': shared }, dedupe: ['react', 'react-dom', 'lucide-react', 'maplibre-gl'] },
  optimizeDeps: { exclude: ['maplibre-gl'] },
  build: { target: 'es2022', rolldownOptions: { input: { index: path.resolve(import.meta.dirname, 'index.html'), staff: path.resolve(import.meta.dirname, 'staff/login.html') } } },
  server: { port: Number(process.env.PORT || 5173), strictPort: true, proxy: backendProxy(), forwardConsole: false },
});
