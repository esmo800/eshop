import { NextResponse, type NextRequest } from "next/server";
import { auth } from "@/lib/auth/server";
import { safeNext } from "@/lib/safe-next";

const LOGIN = "/auth/sign-in";
const neonAuth = auth.middleware({ loginUrl: LOGIN });

// Redirects signed-out visitors only. Pages re-check with requireUser()/requireAdmin(); this is not the authorization layer.
// It also finishes Google sign-in (exchanges the OAuth verifier), so it runs on any page Google returns to with one.
export default async function proxy(request: NextRequest) {
  const response = await neonAuth(request);

  // Neon's login redirect copies the request's query onto the sign-in URL but not the page itself.
  // Replace it with `?next=<page>` so the shopper lands back where they were after signing in.
  const location = response.headers.get("location");
  if (location) {
    const target = new URL(location, request.url);
    if (target.origin === request.nextUrl.origin && target.pathname === LOGIN) {
      const next = safeNext(request.nextUrl.pathname + request.nextUrl.search);
      target.search = next ? `?next=${encodeURIComponent(next)}` : "";
      response.headers.set("location", target.toString());
    }
    return response;
  }

  // Signed-in non-admins get a real 404 for /admin. Pages stream, so by the time requireAdmin() runs inside
  // <Suspense> the 200 has already been sent; deciding here keeps the status honest and the admin shell unseen.
  // Pages and actions still call requireAdmin() themselves: this is the courtesy layer, not the authorization one.
  if (request.nextUrl.pathname === "/admin" || request.nextUrl.pathname.startsWith("/admin/")) {
    const role = ((await auth.getSession()).data?.user as { role?: string | null } | undefined)?.role;
    if (role !== "admin") {
      const notFound = NextResponse.rewrite(new URL("/_admin-not-found", request.url), { status: 404 });
      for (const cookie of response.headers.getSetCookie()) notFound.headers.append("set-cookie", cookie);
      return notFound;
    }
  }
  return response;
}

export const config = {
  matcher: [
    "/account/:path*",
    "/wishlist",
    "/checkout/:path*",
    "/admin/:path*",
    { source: "/((?!api|_next).*)", has: [{ type: "query", key: "neon_auth_session_verifier" }] },
  ],
};
