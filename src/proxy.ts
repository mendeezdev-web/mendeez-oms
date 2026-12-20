import { NextResponse, type NextRequest } from "next/server";
import { API_PERMISSIONS, PAGE_PERMISSIONS, can } from "@/lib/auth/permissions";
import { userFromToken } from "@/lib/auth/guard";
import { SESSION_COOKIE } from "@/lib/auth/session";

const isWrite = (m: string) => m !== "GET" && m !== "HEAD" && m !== "OPTIONS";
const PUBLIC_PAGES = ["/login"];
const STATIC_FILE = /\.(?:png|jpe?g|svg|ico|webp|woff2?)$/;
// Called by machines (no browser, no Origin header): webhooks verify Shopify's HMAC, cron routes verify a bearer secret.
const MACHINE_API = ["/api/webhooks/", "/api/cron/"];
// Sign-in and sign-out can't require a session, but still get the cross-site (CSRF) check below.
const SELF_AUTHENTICATED_API = [...MACHINE_API, "/api/auth/login", "/api/auth/logout"];

/** True when a state-changing request did not come from our own site. A missing Origin (curl, server-to-server) is allowed,
 *  unless the browser says it is cross-site. A malformed Origin, such as the literal "null" from sandboxed frames, is blocked. */
function isCrossSite(req: NextRequest): boolean {
  const origin = req.headers.get("origin");
  if (origin) {
    try {
      return new URL(origin).host !== req.headers.get("host");
    } catch {
      return true;
    }
  }
  return req.headers.get("sec-fetch-site") === "cross-site";
}

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const method = req.method;
  const isApi = pathname.startsWith("/api/");
  if (!isApi && STATIC_FILE.test(pathname)) return NextResponse.next(); // public assets only; never for API paths

  // CSRF: state-changing API requests must come from our own site (everything except the machine-to-machine endpoints).
  if (isApi && isWrite(method) && !MACHINE_API.some((p) => pathname.startsWith(p)) && isCrossSite(req)) {
    return NextResponse.json({ error: "Cross-origin request blocked" }, { status: 403 });
  }

  if (SELF_AUTHENTICATED_API.some((p) => pathname.startsWith(p))) return NextResponse.next();
  if (PUBLIC_PAGES.includes(pathname)) return NextResponse.next();

  const token = req.cookies.get(SESSION_COOKIE)?.value;
  const user = await userFromToken(token);
  if (!user) {
    if (isApi) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
    const url = new URL("/login", req.url);
    if (pathname !== "/") url.searchParams.set("next", pathname + req.nextUrl.search);
    const res = NextResponse.redirect(url);
    if (token) res.cookies.delete(SESSION_COOKIE);
    return res;
  }

  if (isApi) {
    const rule = API_PERMISSIONS.find((r) => pathname === r.prefix || pathname.startsWith(r.prefix + "/"));
    if (!rule) return NextResponse.json({ error: "Not found" }, { status: 404 }); // default deny for unknown API paths
    const perm = isWrite(method) ? rule.write : rule.GET;
    if (perm === undefined) return NextResponse.json({ error: "Method not allowed" }, { status: 405 });
    if (perm && !can(user.role, perm)) return NextResponse.json({ error: "You don't have permission to do that" }, { status: 403 });
    return NextResponse.next();
  }

  const page = PAGE_PERMISSIONS.find(([p]) => pathname === p || pathname.startsWith(p + "/"));
  if (page && !can(user.role, page[1])) return NextResponse.redirect(new URL("/forbidden", req.url));
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
