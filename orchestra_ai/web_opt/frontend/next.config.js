/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Static export for the local Orchestra app (conductor serves these files).
  output: 'export',
  images: { unoptimized: true },
  env: {
    // Preserve empty string for same-origin packaged builds.
    NEXT_PUBLIC_API_URL:
      process.env.NEXT_PUBLIC_API_URL !== undefined
        ? process.env.NEXT_PUBLIC_API_URL
        : 'http://localhost:8000',
    NEXT_PUBLIC_WS_URL:
      process.env.NEXT_PUBLIC_WS_URL !== undefined
        ? process.env.NEXT_PUBLIC_WS_URL
        : 'ws://localhost:8000',
  },
}

module.exports = nextConfig

