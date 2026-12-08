import type { MetadataRoute } from 'next';

/** Install manifest: lets staff add CareFlow to the desktop / home screen as an app. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'CareFlow: Hospital & Clinic',
    short_name: 'CareFlow',
    description: 'Hospital, clinic and medical store management',
    start_url: '/dashboard',
    scope: '/',
    display: 'standalone',
    orientation: 'any',
    background_color: '#ffffff',
    theme_color: '#166534',
    categories: ['medical', 'business', 'productivity'],
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/maskable-192.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    shortcuts: [
      { name: 'OPD tokens', short_name: 'Tokens', url: '/tokens', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
      { name: 'Doctor panel', short_name: 'Doctor', url: '/doctor-panel', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
      { name: 'Laboratory', short_name: 'Lab', url: '/lab', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
      { name: 'Waiting-room display', short_name: 'Display', url: '/display', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
    ],
  };
}
