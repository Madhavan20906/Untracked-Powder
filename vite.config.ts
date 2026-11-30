import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { devvit } from '@devvit/start/vite';

export default defineConfig({
  plugins: [react(), devvit()],
  resolve: {
    // the devvit plugin roots the client build in src/client; point bare font imports at node_modules
    alias: [{ find: /^@fontsource\/(.*)$/, replacement: path.resolve(import.meta.dirname, 'node_modules/@fontsource/$1') }],
  },
});
