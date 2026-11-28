/** @type {import('next').NextConfig} */
const nextConfig = {
  turbopack: { root: __dirname },
  poweredByHeader: false,
  // a second server can run from its own build folder without disturbing the first
  distDir: process.env.NEXT_DIST_DIR || '.next',
  async headers() {
    return [{
      source: '/:path*',
      headers: [
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        // the camera, microphone and location are only for this site, never for embedded pages
        { key: 'Permissions-Policy', value: 'camera=(self), microphone=(self), geolocation=(self)' },
        { key: 'Strict-Transport-Security', value: 'max-age=31536000' },
      ],
    }]
  },
  async redirects() {
    return [{ source: '/dashboard/ecg-monitor', destination: '/dashboard/ecg', permanent: false }]
  },
}

module.exports = nextConfig
