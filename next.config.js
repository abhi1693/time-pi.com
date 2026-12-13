const { PHASE_DEVELOPMENT_SERVER } = require('next/constants')

/** @type {import('next').NextConfig} */
const common = {
  poweredByHeader: false,
  trailingSlash: true,
  skipTrailingSlashRedirect: true,
  devIndicators: false,
}

module.exports = (phase) => {
  if (phase !== PHASE_DEVELOPMENT_SERVER)
    return { ...common, output: 'export', experimental: { inlineCss: true } }
  return {
    ...common,
    allowedDevOrigins: process.env.DEV_ORIGIN ? [process.env.DEV_ORIGIN] : [],
    async rewrites() {
      return ['status', 'history'].map((endpoint) => ({
        source: '/api/' + endpoint,
        destination: 'https://time-pi.com/api/' + endpoint,
      }))
    },
  }
}
