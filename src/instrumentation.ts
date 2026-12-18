// Runs once per server instance before it takes requests: fail fast on bad env (skipped during `next build`).
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NEXT_PHASE === "phase-production-build") return;
  await import("@/lib/env");
}
