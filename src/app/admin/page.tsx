import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Box, Stack, Typography } from '@mui/material';
import { resolveSession } from '@/lib/server/session';
import { AdminLogoutButton } from './AdminLogoutButton';
import { AdminConsole } from './AdminConsole';

export const metadata: Metadata = { title: 'Super Admin' };

/** Codegater super admin: tenants, plans, invoices, suspend, impersonate (handover 6.19). */
export default async function AdminPage() {
  const session = await resolveSession();
  if (!session) redirect('/login');
  if (session.user.role !== 'super_admin') redirect('/dashboard');

  return (
    <Box sx={{ height: '100vh', overflow: 'auto', bgcolor: 'background.default', p: { xs: 2, sm: 3 } }}>
      <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 3 }}>
        <Box>
          <Typography variant="h5" fontWeight={900}>
            Carefellow Super Admin
          </Typography>
          <Typography color="text.secondary">Hospitals, clinics and medical stores</Typography>
        </Box>
        <AdminLogoutButton />
      </Stack>
      <AdminConsole />
    </Box>
  );
}
