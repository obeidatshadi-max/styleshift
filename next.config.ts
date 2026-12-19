import type { NextConfig } from "next";

// Security headers for every response. The policy only covers what cannot break the app:
// no framing by other sites (clickjacking), no <base> or plugin tricks, forms post only here.
// Scripts and styles are not restricted yet: Next.js inline scripts would need per-request nonces.
// The microphone stays allowed for this site (voice practice, recorder); camera and location are off.
export const SECURITY_HEADERS = [
  { key: 'Content-Security-Policy', value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'" },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'microphone=(self), camera=(), geolocation=(), payment=(), usb=()' },
]

const nextConfig: NextConfig = {
  serverExternalPackages: ['@opentelemetry/api'],
  poweredByHeader: false,
  // The Objection Bank pages are static files. People type the address without ".html",
  // which would otherwise land on the login page.
  async redirects() {
    return [
      { source: '/objections', destination: '/objections.html', permanent: false },
      { source: '/objections-trainer', destination: '/objections-trainer.html', permanent: false },
      { source: '/thinking', destination: '/thinking.html', permanent: false },
      { source: '/thinking-trainer', destination: '/thinking-trainer.html', permanent: false },
    ]
  },
  async headers() {
    return [{ source: '/:path*', headers: SECURITY_HEADERS }]
  },
};

export default nextConfig;
