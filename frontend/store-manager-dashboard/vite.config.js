import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { backendProxy } from '../vite-backend-proxy.mjs';

// Vite keys its prebundle cache on the lockfile and config, not on patched
// node_modules content. Hashing the ZXing patch into optimizeDeps.rolldownOptions
// (part of Vite's optimizer config hash) re-optimises @zxing/browser whenever the
// patch changes. No code reads this define.
const zxingPatchSha256 = createHash('sha256')
  .update(readFileSync(new URL('./patches/zxing-library-0.23.0.patch', import.meta.url)))
  .digest('hex');

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  resolve: {
    dedupe: ['react', 'react-dom', 'lucide-react', 'gsap', '@gsap/react'],
    alias: {
      'lucide-react': fileURLToPath(new URL('./node_modules/lucide-react', import.meta.url)),
      gsap: fileURLToPath(new URL('./node_modules/gsap', import.meta.url)),
      '@gsap/react': fileURLToPath(new URL('./node_modules/@gsap/react', import.meta.url)),
    },
  },
  base: process.env.APP_BASE_PATH || '/',
  server: {
    port: Number(process.env.PORT || 5175),
    strictPort: true,
    proxy: backendProxy(),
  },
  optimizeDeps: {
    // Pre-bundle barrel-imported icon library to eliminate
    // 200-800ms cold-start cost from lucide-react's barrel index.
    include: ['lucide-react', '@zxing/browser'],
    rolldownOptions: {
      transform: {
        define: { __DAMASCENE_ZXING_PATCH_SHA256__: JSON.stringify(zxingPatchSha256) },
      },
    },
  },
});
