import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

import { sessionCookieOptions, supabaseSettings } from "./lib/env";

// Runs before every page (P1 sign-in, step 5; PLAN.md section 13). It gives the response a strict
// Content Security Policy with a fresh nonce, which Next.js puts on its own scripts, so no other
// script can run, and it refreshes the Supabase session so pages see a current token.
function contentSecurityPolicy(nonce: string, secure: boolean): string {
  const dev = process.env.NODE_ENV === "development";
  return [
    "default-src 'self'",
    // React needs eval in development only, for its error overlays.
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    `style-src 'self' 'nonce-${nonce}'`,
    // The authenticator QR code comes as a data URL.
    "img-src 'self' data:",
    "font-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    // Over HTTPS (the hosted panel), any stray http:// link is upgraded; a local http:// panel
    // would otherwise be pushed onto an https:// address it doesn't have.
    ...(secure ? ["upgrade-insecure-requests"] : []),
  ].join("; ");
}

export async function proxy(request: NextRequest) {
  const nonce = btoa(crypto.randomUUID());
  // A host that ends TLS in front of the panel says so in x-forwarded-proto.
  const secure = request.nextUrl.protocol === "https:" || request.headers.get("x-forwarded-proto") === "https";
  const csp = contentSecurityPolicy(nonce, secure);
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("content-security-policy", csp);

  let response = NextResponse.next({ request: { headers: requestHeaders } });
  const { url, key } = supabaseSettings();
  const supabase = createServerClient(url, key, {
    cookieOptions: sessionCookieOptions,
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (toSet, headers) => {
        // The page sees the refreshed tokens, and so does the browser.
        for (const { name, value } of toSet) request.cookies.set(name, value);
        requestHeaders.set("cookie", request.cookies.toString());
        response = NextResponse.next({ request: { headers: requestHeaders } });
        for (const { name, value, options } of toSet) response.cookies.set(name, value, options);
        // Responses that set session cookies must never be cached and served to someone else.
        for (const [header, value] of Object.entries(headers)) response.headers.set(header, value);
      },
    },
  });
  await supabase.auth.getClaims();

  response.headers.set("content-security-policy", csp);
  return response;
}

export const config = {
  // Every page, but not Next's own static files or the icon.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.png).*)"],
};
