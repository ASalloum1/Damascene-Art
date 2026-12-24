import { homedir } from 'node:os';
import path from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Photos, the logo, films and the build stay outside the repository, because it is public.
const media = process.env.NEW_STOREFRONT_MEDIA ?? path.join(homedir(), '.local/share/damascene-art/redesign-from-zero-2');
const backend = process.env.BACKEND_ORIGIN ?? 'http://127.0.0.1:5872';
const proxy = Object.fromEntries(['/api', '/sanctum', '/storage'].map((route) => [route, { target: backend }]));

export default defineConfig({
  plugins: [react()],
  publicDir: path.join(media, 'public'),
  build: { outDir: path.join(media, 'dist'), emptyOutDir: true, target: 'es2022' },
  server: { host: '127.0.0.1', proxy, forwardConsole: false },
  preview: { host: '127.0.0.1', proxy },
});
