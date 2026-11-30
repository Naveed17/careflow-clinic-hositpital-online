import { notFound, redirect } from 'next/navigation';
import { Box, Card, CardContent, Chip, Stack, Typography } from '@mui/material';
import ConstructionOutlinedIcon from '@mui/icons-material/ConstructionOutlined';
import { resolveSession } from '@/lib/server/session';
import type { ModuleKey } from '@/lib/access';

/**
 * Placeholder for modules that aren't built yet. A real page at the same path
 * (e.g. app/(app)/tokens/page.tsx) takes over automatically.
 */
const PATH_MODULE: Record<string, { module: ModuleKey; label: string; step: string }> = {
  tokens: { module: 'tokens', label: 'OPD Tokens', step: 'Step 3: Patients + OPD' },
  patients: { module: 'patients', label: 'Patients', step: 'Step 3: Patients + OPD' },
  appointments: { module: 'appointments', label: 'Appointments', step: 'Step 3: Patients + OPD' },
  'doctor-panel': { module: 'doctor_panel', label: 'Doctor Panel', step: 'Step 4: Lab + Doctor Panel' },
  billing: { module: 'billing', label: 'Billing', step: 'Step 3: Patients + OPD' },
  lab: { module: 'lab', label: 'Lab', step: 'Step 4: Lab + Doctor Panel' },
  pharmacy: { module: 'pharmacy', label: 'Pharmacy', step: 'Step 5: Pharmacy' },
  admissions: { module: 'admissions', label: 'Admissions', step: 'Step 7: Hospital' },
  emergency: { module: 'emergency', label: 'Emergency', step: 'Step 7: Hospital' },
  'bed-board': { module: 'bed_board', label: 'Bed Board', step: 'Step 7: Hospital' },
  ot: { module: 'ot', label: 'Operation Theatre', step: 'Step 7: Hospital' },
  'opd-setup': { module: 'doctors', label: 'OPD Setup', step: 'Step 3: Patients + OPD' },
  'doctor-payouts': { module: 'doctor_payouts', label: 'Doctor Payouts', step: 'Step 8: Commission + HR' },
  'cash-shifts': { module: 'cash_shifts', label: 'Cash Shifts', step: 'Step 6: Cash, expenses, reports' },
  staff: { module: 'staff', label: 'Staff', step: 'Step 8: Commission + HR' },
  expenses: { module: 'expenses', label: 'Expenses', step: 'Step 6: Cash, expenses, reports' },
  'supplier-log': { module: 'supplier_log', label: 'Supplier Log', step: 'Step 5: Pharmacy' },
  reports: { module: 'reports', label: 'Reports', step: 'Step 6: Cash, expenses, reports' },
  'activity-log': { module: 'activity_log', label: 'Activity Log', step: 'Step 6: Cash, expenses, reports' },
  chat: { module: 'chat', label: 'Chat', step: 'Later' },
  settings: { module: 'settings', label: 'Settings', step: 'Step 2: Foundations' },
};

export default async function ModulePlaceholder({ params }: { params: Promise<{ module: string }> }) {
  const { module: slug } = await params;
  const entry = PATH_MODULE[slug];
  if (!entry) notFound();

  const session = await resolveSession();
  if (!session) redirect('/login');
  if (!session.modules.includes(entry.module)) redirect('/dashboard');

  return (
    <Box sx={{ display: 'flex', flex: 1, alignItems: 'center', justifyContent: 'center' }}>
      <Card sx={{ maxWidth: 460, width: '100%', textAlign: 'center' }}>
        <CardContent sx={{ py: 6 }}>
          <Stack alignItems="center" spacing={2}>
            <Box
              sx={{
                width: 64,
                height: 64,
                borderRadius: 4,
                bgcolor: 'primary.50',
                color: 'primary.main',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <ConstructionOutlinedIcon fontSize="large" />
            </Box>
            <Typography variant="h5">{entry.label}</Typography>
            <Typography color="text.secondary">This section is being built.</Typography>
            <Chip label={entry.step} color="primary" variant="outlined" size="small" />
          </Stack>
        </CardContent>
      </Card>
    </Box>
  );
}
