import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  // The flipsi functions read files by computed paths, so Next's tracing packed
  // the whole repository (git history, portfolio pictures) into each of them,
  // past Vercel's 250 MB limit. They need none of it.
  outputFileTracingExcludes: {
    '/api/flipsi/**': ['.git/**', '.env*', '.claude/**', '.next/cache/**', 'public/**', 'docs/**'],
  },
  // The Λέξις prototype page is redeployed often and phones held stale
  // copies; serve it uncached so every open shows the current build.
  async headers() {
    return [
      // Both: '/flipsi' is the page's own URL, ':path*' its files and functions' assets.
      { source: '/flipsi', headers: [{ key: 'Cache-Control', value: 'no-store, must-revalidate' }] },
      { source: '/flipsi/:path*', headers: [{ key: 'Cache-Control', value: 'no-store, must-revalidate' }] },
      // The CS Space prototype is iterated on the same way.
      { source: '/csspace', headers: [{ key: 'Cache-Control', value: 'no-store, must-revalidate' }] },
      { source: '/csspace/:path*', headers: [{ key: 'Cache-Control', value: 'no-store, must-revalidate' }] },
      // The AskGPT funnel prototype, same treatment.
      { source: '/askgpt', headers: [{ key: 'Cache-Control', value: 'no-store, must-revalidate' }] },
      { source: '/askgpt/:path*', headers: [{ key: 'Cache-Control', value: 'no-store, must-revalidate' }] },
    ]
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
