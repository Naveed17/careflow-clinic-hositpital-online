'use client';

import { Alert, Box, Paper, Stack, TextField, Typography } from '@mui/material';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { ListCardsSkeleton } from '@/components/LoadingUI';
import { api, errorMessage } from '@/lib/api-client';
import { formatRs } from '@/lib/money';
import { pkDate } from '@/lib/tz';
import { EarningsTable, PayoutsList } from '@/features/payouts/EarningsTable';
import type { EarningView, PayoutView } from '@/features/payouts/types';

type Mine = {
  doctor: { name: string; testShare: { type: 'percent' | 'fixed'; value: number } | null };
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

/** X-Ray / Lab technician's own share: each test, totals and payouts received (paid from Doctor Payouts). */
export function MyShare({ dept = 'xray' }: { dept?: 'xray' | 'lab' }) {
  const D = dept === 'lab' ? 'Lab' : 'X-Ray';
  const today = pkDate();
  const [from, setFrom] = useState(`${today.slice(0, 8)}01`);
  const [to, setTo] = useState(today);
  const { data, isLoading, isError, error } = useQuery({
    queryKey: ['my-earnings', from, to],
    queryFn: () => api<Mine>(`/api/doctor-payouts/mine?from=${from}&to=${to}`),
    retry: false,
  });
  const periodTotal = (data?.lines ?? []).reduce((s, l) => s + (l.amount ?? 0), 0);

  if (isError) {
    return <Alert severity="warning">{errorMessage(error)}</Alert>;
  }
  return (
    <Stack spacing={2}>
      {data && !(data.doctor.testShare && data.doctor.testShare.value > 0) && (
        <Alert severity="info">Your share rate is not set yet. Ask the owner / accountant to set it under {D} → {D} staff &amp; share.</Alert>
      )}
      {data?.doctor.testShare && data.doctor.testShare.value > 0 && (
        <Typography variant="body2" color="text.secondary">
          Your share: <b>{data.doctor.testShare.type === 'percent' ? `${data.doctor.testShare.value}% of each ${D} test` : `${formatRs(data.doctor.testShare.value)} per ${D} test`}</b>
        </Typography>
      )}
      {data && (
        <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: 'repeat(4, 1fr)' } }}>
          <Stat label="Earned in this period" value={periodTotal} color="primary.main" />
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
        {isLoading ? <ListCardsSkeleton count={4} /> : <EarningsTable lines={data?.lines ?? []} />}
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
