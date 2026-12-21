// Postgres error code (e.g. 23505 unique_violation). Drizzle wraps driver errors in DrizzleQueryError and keeps the
// original under `cause`, so check both.
export function pgErrorCode(err: unknown): string | undefined {
  const e = err as { code?: unknown; cause?: { code?: unknown } } | null;
  const code = e?.code ?? e?.cause?.code;
  return typeof code === "string" ? code : undefined;
}
