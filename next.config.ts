import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Every screen is behind login and reads the session cookie, so pages render
  // per request. Cache Components (prerendering) is off on purpose.
  cacheComponents: false,
  // Mongoose must run as a normal Node package on the server.
  serverExternalPackages: ['mongoose'],
  // The Doctors page became OPD Setup (doctors, departments, tests); old links still work.
  // The service worker must never be cached by the browser, or updates would not reach installed apps.
  async headers() {
    return [
      {
        source: '/sw.js',
        headers: [
          { key: 'Content-Type', value: 'application/javascript; charset=utf-8' },
          { key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' },
          { key: 'Service-Worker-Allowed', value: '/' },
        ],
      },
    ];
  },
  // Some attendance machines (ADMS push) call the old .aspx names.
  async rewrites() {
    return [
      { source: '/iclock/cdata.aspx', destination: '/iclock/cdata' },
      { source: '/iclock/getrequest.aspx', destination: '/iclock/getrequest' },
      { source: '/iclock/devicecmd.aspx', destination: '/iclock/devicecmd' },
    ];
  },
  async redirects() {
    return [{ source: '/doctors', destination: '/opd-setup', permanent: true }];
  },
};

export default nextConfig;
