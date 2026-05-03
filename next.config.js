/** @type {import('next').NextConfig} */
const nextConfig = {
  // Build as static HTML export for Electron/static hosting
  output: 'export',
  // Disable image optimization for static exports
  images: { unoptimized: true },
  // Enable strict mode to catch potential bugs during development
  reactStrictMode: true,
  // Add trailing slashes to URLs for proper static file serving
  trailingSlash: true,
  assetPrefix: './',
};

module.exports = nextConfig;
