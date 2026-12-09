import { Redis } from "@upstash/redis";
import { withAuth, type NextRequestWithAuth } from "next-auth/middleware";
import { NextFetchEvent, NextRequest, NextResponse } from "next/server";

const CANONICAL_HOST = "www.nexsynchub.com";
const APEX_HOST = "nexsynchub.com";

function getForwardedProto(req: NextRequest): string | undefined {
  const xForwardedProto = req.headers
    .get("x-forwarded-proto")
    ?.split(",")[0]
    ?.trim()
    .toLowerCase();

  if (xForwardedProto) {
    return xForwardedProto;
  }

  const forwarded = req.headers.get("forwarded");
  const protoMatch = forwarded?.match(/(?:^|[;,])\s*proto=([a-zA-Z]+)/i);
  return protoMatch?.[1]?.toLowerCase();
}

function getCanonicalRedirect(req: NextRequest): NextResponse | null {
  const rawHost =
    req.headers.get("x-forwarded-host") ||
    req.headers.get("host") ||
    req.nextUrl.host ||
    "";

  const hostname = rawHost
    .split(",")[0]
    .trim()
    .toLowerCase()
    .replace(/:\d+$/, "");

  if (hostname !== APEX_HOST && hostname !== CANONICAL_HOST) {
    return null;
  }

  const forwardedProto = getForwardedProto(req);
  const isNonWww = hostname === APEX_HOST;
  const isHttp = forwardedProto === "http";

  if (!isNonWww && !isHttp) {
    return null;
  }

  const targetUrl = new URL(
    `${req.nextUrl.pathname}${req.nextUrl.search}`,
    `https://${CANONICAL_HOST}`
  );

  return NextResponse.redirect(targetUrl, 308);
}

const MAINTENANCE_CACHE_TTL_MS = 15_000;
const MAINTENANCE_READ_TIMEOUT_MS = 1_500;

const redis =
  process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN
    ? new Redis({
        url: process.env.UPSTASH_REDIS_REST_URL,
        token: process.env.UPSTASH_REDIS_REST_TOKEN,
      })
    : null;

let maintenanceCache: {
  value: boolean;
  expiresAt: number;
} | null = null;
let maintenanceRefreshPromise: Promise<boolean> | null = null;

async function refreshMaintenanceMode() {
  if (!redis) {
    return false;
  }

  if (maintenanceRefreshPromise) {
    return maintenanceRefreshPromise;
  }

  maintenanceRefreshPromise = (async () => {
    try {
      const rawMaintenance = await Promise.race([
        redis.get("maintenance_mode"),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error("Maintenance read timeout")), MAINTENANCE_READ_TIMEOUT_MS)
        ),
      ]);
      const value = rawMaintenance === true || rawMaintenance === "true";

      maintenanceCache = {
        value,
        expiresAt: Date.now() + MAINTENANCE_CACHE_TTL_MS,
      };

      return value;
    } catch (error) {
      console.error("MAINTENANCE MODE READ ERROR:", error);
      return maintenanceCache?.value ?? false;
    } finally {
      maintenanceRefreshPromise = null;
    }
  })();

  return maintenanceRefreshPromise;
}

async function getMaintenanceMode(event?: NextFetchEvent) {
  const now = Date.now();

  if (maintenanceCache) {
    if (maintenanceCache.expiresAt <= now) {
      const refresh = refreshMaintenanceMode();
      event?.waitUntil(refresh);
    }

    return maintenanceCache.value;
  }

  return refreshMaintenanceMode();
}

const authProxy = withAuth(
  async function handleAuthenticatedRequest(req, event) {
    const token = req.nextauth.token;
    const role = token?.role as string;
    const pathname = req.nextUrl.pathname;

    const isMaintenance = await getMaintenanceMode(event);

    // 1. Generate a cryptographically random UUID and convert to base64
    const nonce = btoa(crypto.randomUUID());
    const isDev = process.env.NODE_ENV === "development";

    // 2. Parse app and socket connection parameters
    const socketOrigin = process.env.NEXT_PUBLIC_SOCKET_URL || "";
    const wsOrigin = socketOrigin ? socketOrigin.replace(/^http/, "ws") : "";

    // 3. Define strict Content Security Policy directives
    const scriptDirectives = [
      "'self'",
      `'nonce-${nonce}'`,
      isDev ? "'unsafe-eval'" : "", // Allowed ONLY in development for local HMR
      "https://challenges.cloudflare.com",
      "https://js.stripe.com",
      "https://vercel.live",
      "https://va.vercel-scripts.com",
    ].filter(Boolean).join(" ");

    const connectDirectives = [
      "'self'",
      "https://api.openai.com",
      "https://challenges.cloudflare.com",
      "https://api.stripe.com",
      "https://vercel.live",
      "https://va.vercel-scripts.com",
      "https://vitals.vercel-insights.com",
      "https://*.vercel.app",
      socketOrigin,
      wsOrigin,
    ].filter(Boolean).join(" ");

    const cspHeader = `
      default-src 'self';
      script-src ${scriptDirectives};
      style-src 'self' 'unsafe-inline' https://fonts.googleapis.com;
      font-src 'self' https://fonts.gstatic.com data:;
      img-src 'self' data: blob: https:;
      media-src 'self' blob: https:;
      connect-src ${connectDirectives};
      frame-src 'self' https://challenges.cloudflare.com https://js.stripe.com https://vercel.live;
      object-src 'none';
      base-uri 'self';
      form-action 'self';
      frame-ancestors 'none';
      upgrade-insecure-requests;
    `.replace(/\s{2,}/g, " ").trim();

    // 4. Set headers on request context so Server Components can read x-nonce
    const requestHeaders = new Headers(req.headers);
    requestHeaders.set("x-nonce", nonce);
    requestHeaders.set("Content-Security-Policy", cspHeader);

    let response = NextResponse.next({
      request: {
        headers: requestHeaders,
      },
    });

    // 5. Handle redirects & maintenance states
    if (
      isMaintenance &&
      role !== "admin" &&
      role !== "super_admin" &&
      pathname !== "/maintenance" &&
      pathname !== "/api/stripe/webhook" &&
      pathname !== "/api/monitoring/mongodb/health" &&
      pathname !== "/api/monitoring/mongodb/webhook" &&
      !pathname.startsWith("/api/auth") &&
      pathname !== "/login"
    ) {
      if (pathname.startsWith("/api/")) {
        response = NextResponse.json(
          { error: "Platform is under maintenance" },
          { status: 503 }
        );
      } else {
        response = NextResponse.redirect(new URL("/maintenance", req.url));
      }
    } else if (!isMaintenance && pathname === "/maintenance") {
      response = NextResponse.redirect(new URL("/", req.url));
    } else if (pathname.startsWith("/admin")) {
      if (role !== "admin" && role !== "super_admin") {
        response = NextResponse.redirect(new URL("/dashboard", req.url));
      }
    }

    // Apply the Content-Security-Policy to response headers
    response.headers.set("Content-Security-Policy", cspHeader);
    return response;
  },
  {
    secret: process.env.NEXTAUTH_SECRET || process.env.AUTH_SECRET,

    callbacks: {
      authorized: ({ req, token }) => {
        const pathname = req.nextUrl.pathname;

        if (
          pathname.startsWith("/api/auth") ||
          pathname === "/api/stripe/webhook" ||
          pathname === "/api/monitoring/mongodb/health" ||
          pathname === "/api/monitoring/mongodb/webhook" ||
          pathname === "/api/platform/public-settings" ||
          pathname === "/login" ||
          pathname === "/register" ||
          pathname === "/verify-email" ||
          pathname === "/forgot-password" ||
          pathname === "/verify-reset-otp" ||
          pathname === "/reset-password" ||
          pathname === "/invite" ||
          pathname === "/features" ||
          pathname === "/about" ||
          pathname === "/pricing" ||
          pathname === "/support-center" ||
          pathname === "/terms" ||
          pathname === "/privacy" ||
          pathname === "/cookies" ||
          pathname === "/data-safety" ||
          pathname === "/dpa" ||
          pathname === "/maintenance" ||
          pathname === "/" ||
          pathname === "/sitemap.xml" ||
          pathname === "/robots.txt" ||
          pathname === "/manifest.webmanifest"
        ) {
          return true;
        }

        return !!token;
      },
    },
  }
);

export default async function proxy(req: NextRequest, event: NextFetchEvent) {
  const canonicalRedirect = getCanonicalRedirect(req);
  if (canonicalRedirect) {
    return canonicalRedirect;
  }

  return authProxy(req as NextRequestWithAuth, event);
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|sitemap.xml|robots.txt|manifest.webmanifest|.*\\.(?:png|jpg|jpeg|gif|svg|ico|webp)).*)",
  ],
};