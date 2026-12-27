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
    dedupe: ['react', 'react-dom', '@base-ui/react', 'react-day-picker', 'recharts', 'lucide-react', 'gsap', '@gsap/react', '@dnd-kit/core', '@dnd-kit/sortable', '@dnd-kit/utilities'],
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
    port: Number(process.env.PORT || 5175),
    strictPort: true,
    proxy: backendProxy(),
  },
  optimizeDeps: {
    // Pre-bundle lucide-react's barrel index (200-800ms cold-start cost)
    // and the patched ZXing decoder.
    // Base UI by its parts: found late on a lazy page, a new part makes Vite bundle React a second time under the open tab.
    include: ['lucide-react', 'react-day-picker', 'recharts', '@zxing/browser',
      '@base-ui/react/autocomplete', '@base-ui/react/combobox', '@base-ui/react/dialog', '@base-ui/react/direction-provider', '@base-ui/react/menu', '@base-ui/react/popover', '@base-ui/react/tabs', '@base-ui/react/tooltip'],
    rolldownOptions: {
      transform: {
        define: { __DAMASCENE_ZXING_PATCH_SHA256__: JSON.stringify(zxingPatchSha256) },
      },
    },
  },
});
