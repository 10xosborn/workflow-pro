import type { NextConfig } from "next";

// The admin panel (P1 sign-in, step 5). Every page is behind an admin sign-in, so every page renders
// per request, and proxy.ts gives each response a strict Content Security Policy with a fresh nonce
// (PLAN.md section 13). Cache Components stays off here: its prerendered static shell can't carry a
// per-request nonce (Next.js's CSP guide).
const nextConfig: NextConfig = {
  poweredByHeader: false,
  transpilePackages: ["@workflow-pro/shared"],
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
        ],
      },
    ];
  },
};

export default nextConfig;
