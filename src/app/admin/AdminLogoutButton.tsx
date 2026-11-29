'use client';

import { Button } from '@mui/material';

export function AdminLogoutButton() {
  return (
    <Button
      variant="outlined"
      color="error"
      onClick={async () => {
        await fetch('/api/auth/logout', { method: 'POST' });
        // Full reload drops all cached data of the old session.
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination
        window.location.href = '/login';
      }}
    >
      Logout
    </Button>
  );
}
