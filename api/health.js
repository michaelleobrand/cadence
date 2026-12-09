// GET /api/health: a tiny check that the deployment is up, which region served it (Cadence
// pins functions to Sydney, syd1) and which commit it is running. No secrets, no user data.
export function GET() {
  return Response.json(
    {
      ok: true,
      region: process.env.VERCEL_REGION ?? null,
      environment: process.env.VERCEL_ENV ?? null,
      commit: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? null,
    },
    { headers: { 'cache-control': 'no-store' } },
  );
}
