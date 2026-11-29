'use client';

import { Alert, Box, Paper, Stack, TextField, Typography } from '@mui/material';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api, errorMessage } from '@/lib/api-client';
import { formatRs } from '@/lib/money';
import { pkDate } from '@/lib/tz';
import { EarningsTable, PayoutsList } from '@/features/payouts/EarningsTable';
import type { EarningView, PayoutView } from '@/features/payouts/types';

type Mine = {
  doctor: { name: string };
  totals: { payable: number; pending: number; paid: number };
  lines: EarningView[];
  payouts: PayoutView[];
};

function Stat({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <Paper elevation={0} sx={{ p: 2, borderRadius: '20px', border: '1px solid', borderColor: 'divider' }}>
      <Typography variant="body2" color="text.secondary" fontWeight={600}>
        {label}
      </Typography>
      <Typography variant="h5" fontWeight={900} color={color}>
        {formatRs(value)}
      </Typography>
    </Paper>
  );
}

/** A doctor's own commission lines (handover 6.11). */
export default function MyEarningsPage() {
  const today = pkDate();
  const [from, setFrom] = useState(`${today.slice(0, 8)}01`);
  const [to, setTo] = useState(today);
  const { data, isLoading, isError, error } = useQuery({
    queryKey: ['my-earnings', from, to],
    queryFn: () => api<Mine>(`/api/doctor-payouts/mine?from=${from}&to=${to}`),
    retry: false,
  });
  return (
    <Stack spacing={2.5} sx={{ pb: 2 }}>
      <Box>
        <Typography variant="body2" color="text.secondary" fontWeight={600}>
          {data?.doctor.name ?? 'Commission'}
        </Typography>
        <Typography variant="h4" fontWeight={900} sx={{ letterSpacing: '-0.02em', mt: 0.25 }}>
          My Earnings
        </Typography>
      </Box>
      {isError && <Alert severity="warning">{errorMessage(error)}</Alert>}
      {data && (
        <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: 'repeat(3, 1fr)' } }}>
          <Stat label="To be paid" value={data.totals.payable} color="success.main" />
          <Stat label="Pending (credit / card bills)" value={data.totals.pending} color="warning.main" />
          <Stat label="Paid so far" value={data.totals.paid} color="text.primary" />
        </Box>
      )}
      <Paper elevation={0} sx={{ p: 2, borderRadius: '20px', border: '1px solid', borderColor: 'divider' }}>
        <Stack direction="row" spacing={1.5} sx={{ mb: 2 }}>
          <TextField size="small" type="date" label="From" value={from} onChange={(e) => setFrom(e.target.value || today)} slotProps={{ inputLabel: { shrink: true } }} />
          <TextField size="small" type="date" label="To" value={to} onChange={(e) => setTo(e.target.value || today)} slotProps={{ inputLabel: { shrink: true } }} />
        </Stack>
        {isLoading ? <Typography>Loading…</Typography> : <EarningsTable lines={data?.lines ?? []} />}
      </Paper>
      {data && data.payouts.length > 0 && (
        <Box>
          <Typography fontWeight={800} sx={{ mb: 1 }}>
            Payouts received
          </Typography>
          <PayoutsList payouts={data.payouts} />
        </Box>
      )}
    </Stack>
  );
}
