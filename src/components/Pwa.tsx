'use client';

import InstallDesktopOutlinedIcon from '@mui/icons-material/InstallDesktopOutlined';
import { IconButton, Tooltip } from '@mui/material';
import { useEffect, useSyncExternalStore } from 'react';

/** Chrome / Edge "install app" event (not in the DOM typings yet). */
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

// The install event fires once, early, possibly before the top bar mounts: keep it module-wide.
let deferred: BeforeInstallPromptEvent | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e as BeforeInstallPromptEvent;
    notify();
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    notify();
  });
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** Registers /sw.js in production. In development it removes any old worker so hot reload is never stale. */
export function ServiceWorkerRegistrar() {
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    if (process.env.NODE_ENV !== 'production') {
      void navigator.serviceWorker.getRegistrations().then((rs) => rs.forEach((r) => void r.unregister()));
      return;
    }
    void navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' }).catch(() => undefined);
  }, []);
  return null;
}

/** Top-bar button, shown only when the browser offers to install the app and it is not installed yet. */
export function InstallAppButton() {
  const canInstall = useSyncExternalStore(
    subscribe,
    () => deferred !== null,
    () => false,
  );
  if (!canInstall) return null;
  const install = async () => {
    const e = deferred;
    if (!e) return;
    await e.prompt();
    await e.userChoice;
    deferred = null;
    notify();
  };
  return (
    <Tooltip title="Install CareFlow as an app">
      <IconButton size="small" aria-label="Install app" onClick={() => void install()}>
        <InstallDesktopOutlinedIcon fontSize="small" />
      </IconButton>
    </Tooltip>
  );
}
