import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Every screen is behind login and reads the session cookie, so pages render
  // per request. Cache Components (prerendering) is off on purpose.
  cacheComponents: false,
  // Mongoose must run as a normal Node package on the server.
  serverExternalPackages: ['mongoose'],
  // The Doctors page became OPD Setup (doctors, departments, tests); old links still work.
  async redirects() {
    return [{ source: '/doctors', destination: '/opd-setup', permanent: true }];
  },
};

export default nextConfig;
