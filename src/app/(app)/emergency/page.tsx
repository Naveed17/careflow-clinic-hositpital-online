'use client';

import AddOutlinedIcon from '@mui/icons-material/AddOutlined';
import EmergencyOutlinedIcon from '@mui/icons-material/EmergencyOutlined';
import { Alert, Box, Button, Chip, Paper, Stack, Typography } from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { ListCardsSkeleton } from '@/components/LoadingUI';
import { api, errorMessage } from '@/lib/api-client';
import { formatRs } from '@/lib/money';
import { ErDialog, useBoard } from '@/features/ipd/AdmitDialogs';
import { TRIAGE_COLOR, type AdmissionRow } from '@/features/ipd/types';

const RANK = { red: 0, yellow: 1, green: 2 } as const;

function since(d: string): string {
  const ms = Date.now() - +new Date(d);
  const h = Math.floor(ms / 3_600_000);
  return `${h}h ${Math.floor((ms % 3_600_000) / 60_000)}m`;
}

/** Everyone in ER, Red → Yellow → Green (handover 6.8). */
export default function EmergencyPage() {
  const theme = useTheme();
  const router = useRouter();
  const [registering, setRegistering] = useState(false);
  const board = useBoard();
  const { data = [], isLoading, isError, error } = useQuery({
    queryKey: ['admissions', 'er-now'],
    queryFn: () => api<AdmissionRow[]>('/api/admissions?status=admitted&kind=er'),
    refetchInterval: 30_000,
  });
  const inEr = data.filter((a) => !a.number.startsWith('ADM')).sort((x, y) => RANK[x.triage ?? 'green'] - RANK[y.triage ?? 'green'] || +new Date(x.admittedAt) - +new Date(y.admittedAt));
  const bays = (board.data?.wards ?? []).filter((w) => w.isEmergency && w.isActive).flatMap((w) => w.beds.filter((b) => b.isActive));
  const freeBays = bays.filter((b) => b.status === 'available').length;
  // On duty now, from the staff duty roster (handover 6.10).
  const duty = useQuery({ queryKey: ['on-duty'], queryFn: () => api<{ shift: string; staff: { name: string; designation?: string }[] }>('/api/staff/on-duty'), refetchInterval: 300_000, retry: false });

  return (
    <Stack spacing={2.5} sx={{ pb: 2 }}>
      <Box sx={{ display: 'flex', alignItems: { sm: 'flex-end' }, flexDirection: { xs: 'column', sm: 'row' }, gap: 2, justifyContent: 'space-between' }}>
        <Box>
          <Typography variant="body2" color="text.secondary" fontWeight={600}>
            {inEr.length} in ER · {freeBays} of {bays.length} bays free
          </Typography>
          <Typography variant="h4" fontWeight={900} sx={{ letterSpacing: '-0.02em', mt: 0.25 }}>
            Emergency
          </Typography>
        </Box>
        <Button variant="contained" color="error" startIcon={<AddOutlinedIcon />} onClick={() => setRegistering(true)} sx={{ borderRadius: 2, fontWeight: 800 }}>
          Register ER patient
        </Button>
      </Box>

      {duty.data && duty.data.staff.length > 0 && (
        <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap alignItems="center">
          <Typography variant="body2" fontWeight={700} sx={{ textTransform: 'capitalize' }}>
            On duty now ({duty.data.shift}):
          </Typography>
          {duty.data.staff.map((s) => (
            <Chip key={s.name} size="small" label={s.designation ? `${s.name} · ${s.designation}` : s.name} />
          ))}
        </Stack>
      )}
      {isError && <Alert severity="error">{errorMessage(error)}</Alert>}
      {bays.length === 0 && !board.isLoading && <Alert severity="info">No ER bays yet. Add a ward with “Emergency ward” ticked in Bed Board → Setup.</Alert>}

      {isLoading ? (
        <ListCardsSkeleton count={4} />
      ) : inEr.length === 0 ? (
        <Paper elevation={0} sx={{ p: 6, textAlign: 'center', borderRadius: '20px', border: '1px dashed', borderColor: 'divider' }}>
          <EmergencyOutlinedIcon sx={{ fontSize: 40, color: 'error.main' }} />
          <Typography fontWeight={700}>ER is empty</Typography>
        </Paper>
      ) : (
        <Box sx={{ display: 'grid', gap: 1.75, gridTemplateColumns: { xs: '1fr', md: '1fr 1fr', xl: 'repeat(3, 1fr)' } }}>
          {inEr.map((a) => {
            const c = TRIAGE_COLOR[a.triage ?? 'green'];
            return (
              <Paper
                key={a._id}
                elevation={0}
                onClick={() => router.push(`/admissions/${a._id}`)}
                sx={{ p: 2, borderRadius: '20px', cursor: 'pointer', border: `2px solid ${alpha(c, 0.5)}`, borderLeft: `8px solid ${c}`, bgcolor: alpha(c, 0.05), '&:hover': { boxShadow: 4 } }}
              >
                <Stack direction="row" justifyContent="space-between" alignItems="center">
                  <Typography fontWeight={900}>{a.number}</Typography>
                  <Chip size="small" label={(a.triage ?? 'green').toUpperCase()} sx={{ bgcolor: c, color: '#fff', fontWeight: 900 }} />
                </Stack>
                <Typography fontWeight={800} fontSize={17} sx={{ mt: 0.5 }}>
                  {a.patient.name}
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  {[a.patient.guardian, a.patient.age, a.patient.gender].filter(Boolean).join(' · ')}
                </Typography>
                {a.complaint && (
                  <Typography variant="body2" sx={{ mt: 0.5 }}>
                    {a.complaint}
                  </Typography>
                )}
                <Stack direction="row" spacing={1} sx={{ mt: 1.25 }} flexWrap="wrap" useFlexGap>
                  <Chip size="small" label={`⏱ ${since(a.admittedAt)}`} sx={{ fontWeight: 700 }} />
                  {a.bed && <Chip size="small" label={a.bed} />}
                  {a.doctor && <Chip size="small" label={a.doctor} />}
                  <Chip size="small" label={a.payer === 'govt_card' ? 'Govt card' : `Bill ${formatRs(a.net)} · bal ${formatRs(a.balance)}`} color={a.balance > 0 ? 'warning' : 'default'} sx={{ bgcolor: a.balance > 0 ? undefined : alpha(theme.palette.success.main, 0.12) }} />
                </Stack>
              </Paper>
            );
          })}
        </Box>
      )}

      {registering && <ErDialog onClose={() => setRegistering(false)} onDone={(a) => router.push(`/admissions/${a._id}?print=slip`)} />}
    </Stack>
  );
}
