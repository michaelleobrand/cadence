import { defineConfig, loadEnv } from 'vite';

// Runs against a real Supabase project (the development project), with test
// identities whose credentials live in .env.test.local (never committed).
export default defineConfig(({ mode }) => ({
  test: {
    include: ['tests/integration/**/*.test.ts'],
    testTimeout: 60_000,
    hookTimeout: 60_000,
    fileParallelism: false,
    sequence: { concurrent: false },
    env: { ...loadEnv(mode, process.cwd(), ''), ...loadEnv('test', process.cwd(), '') },
  },
}));
