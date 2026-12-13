import { NextRequest, NextResponse } from "next/server";
import { jwtVerify } from "jose";

const COOKIE_NAME = "bantay_session";

function isPublic(pathname: string, method: string) {
  if (pathname.startsWith("/_next") || pathname.startsWith("/favicon")) {
    return true;
  }
  if (pathname === "/login") return true;
  if (pathname === "/api/auth/login" && method === "POST") return true;

  // Device endpoints: POST readings/alerts, GET config (device key auth)
  if (pathname === "/api/readings" && method === "POST") return true;
  if (pathname === "/api/alerts" && method === "POST") return true;
  if (pathname === "/api/config" && method === "GET") return true;

  return false;
}

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  if (isPublic(pathname, req.method)) {
    return NextResponse.next();
  }

  // Protect UI pages and admin APIs
  const needsAuth =
    pathname === "/" ||
    pathname.startsWith("/alerts") ||
    pathname.startsWith("/settings") ||
    pathname.startsWith("/api/");

  if (!needsAuth) {
    return NextResponse.next();
  }

  const token = req.cookies.get(COOKIE_NAME)?.value;
  const secret = process.env.AUTH_SECRET;

  if (!token || !secret) {
    return redirectOr401(req);
  }

  try {
    await jwtVerify(token, new TextEncoder().encode(secret));
    return NextResponse.next();
  } catch {
    return redirectOr401(req);
  }
}

function redirectOr401(req: NextRequest) {
  if (req.nextUrl.pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const login = new URL("/login", req.url);
  login.searchParams.set("next", req.nextUrl.pathname);
  return NextResponse.redirect(login);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
