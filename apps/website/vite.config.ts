import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const resolve = createRequire(import.meta.url).resolve;

export default defineConfig({
  plugins: [react(), {
    name: 'include-font-licenses',
    generateBundle() {
      for (const family of ['dm-sans', 'atkinson-hyperlegible']) {
        const source = readFileSync(resolve('@expo-google-fonts/' + family + '/LICENSE_FONT'));
        this.emitFile({ type: 'asset', fileName: 'licenses/' + family + '.txt', source });
      }
    },
  }],
  build: {
    outDir: 'dist',
  },
});
