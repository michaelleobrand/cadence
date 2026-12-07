/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => ({
  plugins: [react()],
  // The artifact build is served from a sub-path, so assets use relative URLs.
  base: mode === 'artifact' ? './' : '/',
  build: mode === 'artifact' ? { outDir: 'dist-artifact' } : {},
  server: { port: 5173, open: false },
  preview: { port: 4173 },
  test: { include: ['src/**/*.test.ts'] },
}));
