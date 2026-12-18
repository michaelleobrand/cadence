/// <reference types="vitest/config" />
import { defineConfig, type Connect, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { sentryVitePlugin } from '@sentry/vite-plugin';

// Source maps go to Sentry only when SENTRY_AUTH_TOKEN is set (a secret in Vercel's build
// settings). They are generated "hidden" and deleted after upload, so they are never served.
const uploadSourceMaps = Boolean(process.env.SENTRY_AUTH_TOKEN);

// Locally (vite dev and vite preview) there are no Vercel functions. The Methods course asks
// GET /api/tutor whether live AI is on, so answer "no" here and it uses its preset feedback
// without a 404 in the console. On Vercel, api/tutor.js answers instead.
const answerTutorCheck: Connect.NextHandleFunction = (req, res, next) => {
  if (req.method !== 'GET' || req.url?.split('?')[0] !== '/api/tutor') return next();
  res.setHeader('content-type', 'application/json');
  res.end(JSON.stringify({ live: false }));
};
const localTutorCheck = (): Plugin => ({
  name: 'cadence-local-tutor-check',
  configureServer: (server) => { server.middlewares.use(answerTutorCheck); },
  configurePreviewServer: (server) => { server.middlewares.use(answerTutorCheck); },
});

export default defineConfig(({ mode }) => ({
  plugins: [
    react(),
    localTutorCheck(),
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
  build: {
    ...(mode === 'artifact' ? { outDir: 'dist-artifact' } : { sourcemap: uploadSourceMaps ? 'hidden' : false }),
    // Sound files stay real files: the app fetch()es them, and the site's Content Security
    // Policy (connect-src) does not allow data: URLs, so an inlined sound would be blocked.
    assetsInlineLimit: (file: string) => (/\.(mp3|ogg|wav|m4a)$/i.test(file) ? false : undefined),
  },
  server: { port: 5173, open: false },
  preview: { port: 4173 },
  // Unit tests: the app's own, and the server functions in api/ (plain JavaScript).
  test: { include: ['src/**/*.test.ts', 'tests/api/**/*.test.js'] },
}));
