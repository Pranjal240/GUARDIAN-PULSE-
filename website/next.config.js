/** @type {import('next').NextConfig} */
const nextConfig = {
  turbopack: { root: __dirname },
  async redirects() {
    return [{ source: '/dashboard/ecg-monitor', destination: '/dashboard/ecg', permanent: false }]
  },
}

module.exports = nextConfig
