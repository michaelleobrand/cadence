/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { sentryVitePlugin } from '@sentry/vite-plugin';

// Source maps go to Sentry only when SENTRY_AUTH_TOKEN is set (a secret in Vercel's build
// settings). They are generated "hidden" and deleted after upload, so they are never served.
const uploadSourceMaps = Boolean(process.env.SENTRY_AUTH_TOKEN);

export default defineConfig(({ mode }) => ({
  plugins: [
    react(),
    ...(uploadSourceMaps && mode !== 'artifact'
      ? [sentryVitePlugin({
          org: 'cadence-g9',
          project: 'cadence-web',
          authToken: process.env.SENTRY_AUTH_TOKEN,
          release: { name: process.env.VERCEL_GIT_COMMIT_SHA || undefined },
          sourcemaps: { filesToDeleteAfterUpload: ['./dist/**/*.map'] },
          telemetry: false,
        })]
      : []),
  ],
  // The artifact build is served from a sub-path, so assets use relative URLs.
  base: mode === 'artifact' ? './' : '/',
  build: mode === 'artifact' ? { outDir: 'dist-artifact' } : { sourcemap: uploadSourceMaps ? 'hidden' : false },
  server: { port: 5173, open: false },
  preview: { port: 4173 },
  // Unit tests: the app's own, and the server functions in api/ (plain JavaScript).
  test: { include: ['src/**/*.test.ts', 'tests/api/**/*.test.js'] },
}));
