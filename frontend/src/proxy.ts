import { getSessionCookie } from "better-auth/cookies";
import { NextResponse, type NextRequest, type ProxyConfig } from "next/server";

const CRM_PREFIXES = [
  "/dashboard",
  "/leads",
  "/pipeline",
  "/inbox",
  "/inventory",
  "/visits",
  "/events",
  "/campaigns",
  "/landing-pages",
  "/automations",
  "/reports",
  "/integrations",
  "/security",
  "/settings",
  "/demo-control",
  "/phase2-preview",
];

function isProtectedCrmPath(pathname: string): boolean {
  if (pathname === "/") {
    return true;
  }
  return CRM_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const sessionCookie = getSessionCookie(request);

  if (pathname === "/login") {
    // Do not redirect to /dashboard on cookie presence alone: an expired or
    // revoked cookie would bounce between /dashboard (backend check) and /login.
    // login/page.tsx performs the real backend session verification before redirecting.
    return NextResponse.next();
  }

  if (isProtectedCrmPath(pathname) && !sessionCookie) {
    const loginUrl = new URL("/login", request.url);
    if (pathname !== "/") {
      loginUrl.searchParams.set("next", pathname);
    }
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config: ProxyConfig = {
  matcher: [
    "/((?!api|_next/static|_next/image|favicon.ico|lp|checkin|manifest.webmanifest|icons).*)",
  ],
};
