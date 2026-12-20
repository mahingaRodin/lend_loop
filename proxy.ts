import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";
import {
  NextResponse,
  type NextFetchEvent,
  type NextRequest,
} from "next/server";
const protectedRoute = createRouteMatcher([
  "/tools(.*)",
  "/my-listings(.*)",
  "/my-requests(.*)",
  "/incoming-requests(.*)",
  "/admin(.*)",
]);
const guard = clerkMiddleware(
  async (auth, req) => {
    if (protectedRoute(req)) await auth.protect();
    return NextResponse.next({ request: { headers: req.headers } });
  },
  { signInUrl: "/sign-in", signUpUrl: "/sign-up" },
);

function policy(nonce: string, clerk: boolean) {
  const convex = process.env.NEXT_PUBLIC_CONVEX_URL;
  const origin = convex ? new URL(convex).origin : "";
  const socket = origin.replace(/^http/, "ws");
  const development = process.env.NODE_ENV === "development";
  const issuer =
    clerk && process.env.CLERK_JWT_ISSUER_DOMAIN
      ? new URL(process.env.CLERK_JWT_ISSUER_DOMAIN).origin
      : "";
  const challenge = clerk ? "https://challenges.cloudflare.com" : "";
  const protection = clerk ? "https://*.protect.clerk.com" : "";
  return [
    "default-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
    "form-action 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' ${development ? "'unsafe-eval'" : ""} ${issuer} ${challenge}`,
    `style-src 'self' ${clerk || development ? "'unsafe-inline'" : ""}`,
    `connect-src 'self' ${origin} ${socket} ${issuer} ${protection} ${development ? "ws://localhost:* ws://127.0.0.1:*" : ""}`,
    `img-src 'self' data: ${clerk ? "https://img.clerk.com" : ""}`,
    `frame-src ${clerk ? challenge + " " + protection : "'none'"}`,
  ].join("; ");
}
export default async function proxy(req: NextRequest, event: NextFetchEvent) {
  const configured = Boolean(
    process.env.CLERK_SECRET_KEY &&
    process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY &&
    process.env.CLERK_JWT_ISSUER_DOMAIN,
  );
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const csp = policy(nonce, configured);
  req.headers.set("Content-Security-Policy", csp);
  req.headers.set("x-nonce", nonce);
  const result = configured
    ? await guard(req, event)
    : protectedRoute(req)
      ? new NextResponse("Authentication unavailable", { status: 503 })
      : NextResponse.next({ request: { headers: req.headers } });
  const response =
    result instanceof Response
      ? result
      : new NextResponse(null, { status: 503 });
  // Clerk forwards auth headers via a same-page rewrite. Next normalizes
  // loopback addresses to localhost, which can proxy the page back to itself.
  const rewrite = response.headers.get("x-middleware-rewrite");
  if (
    rewrite &&
    /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.get("host") ?? "")
  ) {
    const target = new URL(rewrite, req.url);
    if (
      target.origin === req.nextUrl.origin &&
      target.pathname === req.nextUrl.pathname &&
      target.search === req.nextUrl.search
    ) {
      response.headers.delete("x-middleware-rewrite");
      response.headers.set("x-middleware-next", "1");
    }
  }
  response.headers.set("Content-Security-Policy", csp);
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  response.headers.set(
    "Permissions-Policy",
    "camera=(), microphone=(), geolocation=()",
  );
  if (
    req.nextUrl.protocol === "https:" &&
    process.env.NODE_ENV === "production"
  )
    response.headers.set("Strict-Transport-Security", "max-age=31536000");
  return response;
}
export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
