'use client';

import { Alert, Box, Chip, Paper, Stack, Typography } from '@mui/material';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { ListCardsSkeleton } from '@/components/LoadingUI';
import { api, errorMessage } from '@/lib/api-client';
import { IndentQueue } from '@/features/nursing/IndentQueue';
import type { BoardRow } from '@/features/nursing/types';

const time = (d: string) => new Date(d).toLocaleString('en-GB', { hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short', timeZone: 'Asia/Karachi' });

/** Nursing station (handover phase 7): every admitted patient with what is due now. */
export default function NursingPage() {
  const { data = [], isLoading, isError, error } = useQuery({ queryKey: ['nursing-board'], queryFn: () => api<BoardRow[]>('/api/nursing'), refetchInterval: 60_000 });
  const overdue = data.reduce((s, r) => s + r.overdue.length, 0);
  const due = data.reduce((s, r) => s + r.dueNow.length, 0);
  return (
    <Stack spacing={2.5} sx={{ pb: 2 }}>
      <Box>
        <Typography variant="body2" color="text.secondary" fontWeight={600}>
          {data.length} patients in · {due} doses due now · {overdue} overdue
        </Typography>
        <Typography variant="h4" fontWeight={900} sx={{ letterSpacing: '-0.02em', mt: 0.25 }}>
          Nursing station
        </Typography>
      </Box>
      {isError && <Alert severity="error">{errorMessage(error)}</Alert>}
      <IndentQueue kinds={['lab', 'radiology', 'pharmacy']} title="Open indents" />
      {isLoading ? (
        <ListCardsSkeleton count={4} />
      ) : data.length === 0 ? (
        <Paper elevation={0} sx={{ p: 6, textAlign: 'center', borderRadius: '20px', border: '1px dashed', borderColor: 'divider' }}>
          <Typography fontWeight={700}>No patients admitted</Typography>
        </Paper>
      ) : (
        <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', md: '1fr 1fr', xl: '1fr 1fr 1fr' } }}>
          {data.map((r) => (
            <Paper
              key={r._id}
              component={Link}
              href={`/admissions/${r._id}`}
              elevation={0}
              sx={{
                p: 2,
                borderRadius: '20px',
                border: '1.5px solid',
                borderColor: r.overdue.length ? 'error.main' : r.dueNow.length ? 'warning.main' : 'divider',
                textDecoration: 'none',
                color: 'inherit',
                display: 'block',
                '&:hover': { boxShadow: 3 },
              }}
            >
              <Stack direction="row" justifyContent="space-between" alignItems="flex-start">
                <Box>
                  <Typography fontWeight={900}>
                    {r.ward ?? '—'} · {r.bed ?? '—'}
                  </Typography>
                  <Typography fontWeight={700}>{r.patient}</Typography>
                  <Typography variant="caption" color="text.secondary">
                    {r.label} {r.ageSex ? `· ${r.ageSex}` : ''}
                  </Typography>
                </Box>
                <Stack spacing={0.5} alignItems="flex-end">
                  {r.overdue.length > 0 && <Chip size="small" color="error" label={`${r.overdue.length} overdue`} />}
                  {r.dueNow.length > 0 && <Chip size="small" color="warning" label={`${r.dueNow.length} due`} />}
                  {r.openIndents > 0 && <Chip size="small" variant="outlined" label={`${r.openIndents} indent(s)`} />}
                </Stack>
              </Stack>
              {[...r.overdue, ...r.dueNow].length > 0 && (
                <Typography variant="body2" sx={{ mt: 1 }}>
                  {r.overdue.length > 0 && <b style={{ color: '#d32f2f' }}>Overdue: {r.overdue.join(', ')}. </b>}
                  {r.dueNow.length > 0 && <span>Due: {r.dueNow.join(', ')}</span>}
                </Typography>
              )}
              <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                {r.lastVitals
                  ? `Vitals ${time(r.lastVitals.at)}: ${[r.lastVitals.bp && `BP ${r.lastVitals.bp}`, r.lastVitals.pulse && `P ${r.lastVitals.pulse}`, r.lastVitals.temp && `T ${r.lastVitals.temp}`, r.lastVitals.spo2 && `SpO₂ ${r.lastVitals.spo2}%`].filter(Boolean).join(' · ') || '—'}`
                  : 'No vitals yet'}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {r.activeMeds} medicine(s) on chart · I/O today {r.io.intake}/{r.io.output} ml ({r.io.balance > 0 ? '+' : ''}
                {r.io.balance})
              </Typography>
            </Paper>
          ))}
        </Box>
      )}
    </Stack>
  );
}
