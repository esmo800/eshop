// Shared by the proxy (server) and the auth form (client): no server-only imports here.

const BASE = "https://maison.invalid";

/**
 * `?next=` is accepted only as a path on this site. Anything that could leave it is dropped:
 * absolute URLs, protocol-relative `//host`, backslashes (`/\host` is `//host` to browsers),
 * control characters (browsers strip tab/newline, so `/\t/host` would become `//host`), and the auth API.
 */
export function safeNext(next: string | null | undefined): string | null {
  if (!next || next.length > 2048 || !next.startsWith("/") || next.startsWith("//")) return null;
  if (/[\\\u0000-\u001f\u007f]/.test(next)) return null;
  let url: URL;
  try {
    url = new URL(next, BASE);
  } catch {
    return null;
  }
  if (url.origin !== BASE || url.pathname.startsWith("/api/")) return null;
  return url.pathname + url.search + url.hash;
}
