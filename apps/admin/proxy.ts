import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

import { sessionCookieOptions, supabaseSettings } from "./lib/env";
import { idleCookie, idleCookieOptions, idleSignOutDue, sessionCookies } from "./lib/idle";

// Runs before every page (P1 sign-in, step 5; PLAN.md section 13). It gives the response a strict
// Content Security Policy with a fresh nonce, which Next.js puts on its own scripts, so no other
// script can run; it signs out an admin idle for 30 minutes (lib/idle.ts); and it refreshes the
// Supabase session so pages see a current token.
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
  // Responses that set session cookies must never be cached and served to someone else.
  let cacheHeaders: Record<string, string> = {};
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
        cacheHeaders = { ...cacheHeaders, ...headers };
        for (const [header, value] of Object.entries(headers)) response.headers.set(header, value);
      },
    },
  });

  const cookieNames = request.cookies.getAll().map((cookie) => cookie.name);
  if (idleSignOutDue(cookieNames)) {
    // Idle 30 minutes or more: the session ends on the server, if Auth answers, and in the browser
    // whatever happens there; Supabase keeps the cookies when it can't reach Auth, and this would
    // otherwise send the admin round in a loop.
    await supabase.auth.signOut({ scope: "local" });
    const stale = sessionCookies(cookieNames);
    const forget = (target: NextResponse) => {
      for (const name of stale) target.cookies.set(name, "", { ...sessionCookieOptions, maxAge: 0 });
    };
    if (request.method === "GET") {
      // A page: straight to sign-in, which says why. Anything else carries on signed out, and the
      // page or action it reaches sends the admin to sign in.
      const toSignIn = NextResponse.redirect(new URL("/sign-in?idle=1", request.url));
      for (const cookie of response.cookies.getAll()) toSignIn.cookies.set(cookie);
      forget(toSignIn);
      for (const [header, value] of Object.entries(cacheHeaders)) toSignIn.headers.set(header, value);
      toSignIn.headers.set("content-security-policy", csp);
      return toSignIn;
    }
    for (const name of stale) request.cookies.delete(name);
    requestHeaders.set("cookie", request.cookies.toString());
    response = NextResponse.next({ request: { headers: requestHeaders } });
    forget(response);
  } else {
    await supabase.auth.getClaims();
  }

  response.cookies.set(idleCookie, "1", idleCookieOptions);
  response.headers.set("content-security-policy", csp);
  return response;
}

export const config = {
  // Every page, but not Next's own static files or the icon.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.png).*)"],
};
