const config = {
  distDir: process.env.NEXT_DIST_DIR || '.next',
  async redirects() {
    return [
      {
        source: '/:path*',
        has: [{ type: 'host', value: 'www\\.garagetraining\\.net' }],
        destination: 'https://garagetraining.net/:path*',
        permanent: true,
      },
    ]
  },
  logging: { incomingRequests: { ignore: [/^\/api\/auth\/callback\//, /^\/oauth\/authorize/, /^\/signin(?:\/|\?|$)/] } },
  poweredByHeader: false,
  devIndicators: false,
  experimental: { cpus: 2 },
  webpack(config, { dev }) {
    if (dev)
      config.watchOptions = {
        ...config.watchOptions,
        poll: 1200,
        ignored: [
          '**/.git/**',
          '**/node_modules/**',
          '**/.npm-cache/**',
          '**/.local/**',
          '**/.next/**',
        ],
      }
    return config
  },
}
export default config
