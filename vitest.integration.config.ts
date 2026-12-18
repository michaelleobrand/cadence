import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';

// Runs against a Supabase stack: the local one by default (see
// scripts/test-backend.sh), with test identities created by
// scripts/ci/create-test-users.mjs. Credentials come from the environment or
// from .env.test.local, which is never committed.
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
