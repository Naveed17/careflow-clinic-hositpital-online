import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Every screen is behind login and reads the session cookie, so pages render
  // per request. Cache Components (prerendering) is off on purpose.
  cacheComponents: false,
  // Mongoose must run as a normal Node package on the server.
  serverExternalPackages: ['mongoose'],
};

export default nextConfig;
