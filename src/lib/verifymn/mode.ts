// Where VERIFY_MN_MODE=mock (fake payments, a "mark as paid" button) may run. Not tied to one host:
//   - a deployed production site (Vercel VERCEL_ENV or Netlify CONTEXT = production): never, no override
//   - any other production build (`next start`, preview deployments): only with ALLOW_MOCK_PAYMENTS=true
//   - `next dev`: yes
// So a production deploy that forgets VERIFY_MN_MODE=live refuses to start instead of taking fake payments.
export function mockPaymentsAllowed(env: NodeJS.ProcessEnv = process.env) {
  if (env.VERCEL_ENV === "production" || env.CONTEXT === "production") return false;
  if (env.NODE_ENV === "production") return env.ALLOW_MOCK_PAYMENTS === "true";
  return true;
}
