// Local-only design preview with a mocked API (never shipped; not a devvit entrypoint).
import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  root: 'src/client/dev',
  plugins: [react()],
  resolve: {
    alias: [
      { find: /^@fontsource\/(.*)$/, replacement: path.resolve(import.meta.dirname, 'node_modules/@fontsource/$1') },
      { find: '@devvit/web/client', replacement: path.resolve(import.meta.dirname, 'src/client/dev/devvit-stub.ts') },
    ],
  },
  server: { port: 5199, strictPort: true, fs: { allow: [path.resolve(import.meta.dirname)] } },
});
