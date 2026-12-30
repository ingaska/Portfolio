import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  // The Wordgems functions read files by computed paths, so Next's tracing packed
  // the whole repository (git history, portfolio pictures) into each of them,
  // past Vercel's 250 MB limit. They need none of it.
  outputFileTracingExcludes: {
    '/api/wordgems/**': ['.git/**', '.env*', '.claude/**', '.next/cache/**', 'public/**', 'docs/**'],
  },
  // The Wordgems page is redeployed often and phones held stale
  // copies; serve it uncached so every open shows the current build.
  async headers() {
    return [
      // Both: '/wordgems' is the page's own URL, ':path*' its files and functions' assets.
      { source: '/wordgems', headers: [{ key: 'Cache-Control', value: 'no-store, must-revalidate' }] },
      { source: '/wordgems/:path*', headers: [{ key: 'Cache-Control', value: 'no-store, must-revalidate' }] },
      // The CS Space prototype is iterated on the same way.
      { source: '/csspace', headers: [{ key: 'Cache-Control', value: 'no-store, must-revalidate' }] },
      { source: '/csspace/:path*', headers: [{ key: 'Cache-Control', value: 'no-store, must-revalidate' }] },
      // The AskGPT funnel prototype, same treatment.
      { source: '/askgpt', headers: [{ key: 'Cache-Control', value: 'no-store, must-revalidate' }] },
      { source: '/askgpt/:path*', headers: [{ key: 'Cache-Control', value: 'no-store, must-revalidate' }] },
    ]
  },
  // Wordgems lives at wordgems.app since 2026-12-30. Its old pages go there (the
  // browser keeps #login and #admin), and its old API paths are passed on: the
  // iPhone app installed before that day calls them. `beforeFiles`, so they win
  // over the old functions still under app/api/wordgems.
  async redirects() {
    return ['/wordgems', '/flipsi'].flatMap(old => [
      { source: old, destination: 'https://www.wordgems.app/', permanent: false },
      { source: `${old}/:path*`, destination: 'https://www.wordgems.app/', permanent: false },
    ])
  },
  async rewrites() {
    return {
      beforeFiles: ['wordgems', 'flipsi'].map(old => ({
        source: `/api/${old}/:path*`, destination: 'https://www.wordgems.app/api/:path*',
      })),
      afterFiles: [],
      fallback: [],
    }
  },
  images: {
    unoptimized: true,
    remotePatterns: [
      { protocol: 'https', hostname: '**.amazonaws.com' },
      { protocol: 'https', hostname: '**.figma.com' },
    ],
  },
}

export default nextConfig
