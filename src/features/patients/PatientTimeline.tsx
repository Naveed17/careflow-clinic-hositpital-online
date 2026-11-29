'use client';

import { Box, Chip, Paper, Stack, Typography } from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import { api } from '@/lib/api-client';
import { formatPkDateTime } from '@/lib/tz';

type Kind = 'opd' | 'admit' | 'discharge' | 'lab' | 'rx' | 'pharmacy' | 'appointment' | 'ot' | 'khata';
interface Event {
  at: string;
  kind: Kind;
  title: string;
  detail?: string;
  href?: string;
  alert?: boolean;
}

const KIND_LABEL: Record<Kind, string> = {
  opd: 'OPD',
  admit: 'Admissions',
  discharge: 'Discharges',
  lab: 'Lab reports',
  rx: 'Prescriptions',
  pharmacy: 'Medicines',
  appointment: 'Appointments',
  ot: 'OT',
  khata: 'Khata',
};

/** Patient 360 (phase 10): visits, admissions, reports, medicines and khata on one line. */
export function PatientTimeline({ patientId }: { patientId: string }) {
  const theme = useTheme();
  const [filter, setFilter] = useState<Kind | 'all'>('all');
  const { data, isLoading } = useQuery({
    queryKey: ['patient-timeline', patientId],
    queryFn: () => api<{ events: Event[]; counts: Record<Kind, number> }>(`/api/patients/${patientId}/timeline`),
  });
  const color: Record<Kind, string> = {
    opd: theme.palette.primary.main,
    admit: theme.palette.warning.main,
    discharge: theme.palette.success.main,
    lab: theme.palette.info.main,
    rx: theme.palette.secondary.main,
    pharmacy: theme.palette.secondary.dark,
    appointment: theme.palette.grey[500],
    ot: theme.palette.error.dark,
    khata: theme.palette.warning.dark,
  };
  const events = (data?.events ?? []).filter((e) => filter === 'all' || e.kind === filter || (filter === 'admit' && e.kind === 'discharge'));
  return (
    <Paper elevation={0} sx={{ p: 2.5, borderRadius: '24px', border: '1px solid', borderColor: 'divider' }}>
      <Typography fontWeight={800} fontSize={16}>
        Patient 360
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
        Everything for this patient in every branch, newest first.
      </Typography>
      <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap sx={{ mb: 2 }}>
        <Chip size="small" label={`All (${data?.events.length ?? 0})`} color={filter === 'all' ? 'primary' : 'default'} onClick={() => setFilter('all')} />
        {(Object.keys(KIND_LABEL) as Kind[])
          .filter((k) => k !== 'discharge' && (data?.counts[k] ?? 0) > 0)
          .map((k) => (
            <Chip key={k} size="small" label={`${KIND_LABEL[k]} (${(data?.counts[k] ?? 0) + (k === 'admit' ? (data?.counts.discharge ?? 0) : 0)})`} color={filter === k ? 'primary' : 'default'} onClick={() => setFilter(k)} />
          ))}
      </Stack>
      {isLoading && <Typography color="text.secondary">Loading…</Typography>}
      {!isLoading && events.length === 0 && <Typography color="text.secondary">Nothing yet.</Typography>}
      <Box sx={{ position: 'relative', pl: 3 }}>
        {events.length > 0 && <Box sx={{ position: 'absolute', left: 9, top: 6, bottom: 6, width: 2, bgcolor: 'divider' }} />}
        {events.map((e, i) => {
          const body = (
            <Box sx={{ position: 'relative', py: 1, pr: 1, borderRadius: 2, '&:hover': e.href ? { bgcolor: alpha(theme.palette.text.primary, 0.04) } : undefined }}>
              <Box sx={{ position: 'absolute', left: -21, top: 14, width: 12, height: 12, borderRadius: '50%', bgcolor: e.alert ? 'error.main' : color[e.kind], border: '2px solid', borderColor: 'background.paper' }} />
              <Stack direction="row" spacing={1} alignItems="baseline" flexWrap="wrap" useFlexGap>
                <Typography variant="caption" color="text.secondary" sx={{ minWidth: 130 }}>
                  {formatPkDateTime(e.at)}
                </Typography>
                <Typography fontWeight={700} fontSize={14}>
                  {e.title}
                </Typography>
                {e.alert && <Chip size="small" color="error" label="CRITICAL" sx={{ height: 18, fontSize: 10, fontWeight: 900 }} />}
              </Stack>
              {e.detail && (
                <Typography variant="body2" color={e.alert ? 'error.main' : 'text.secondary'} sx={{ ml: { sm: '138px' } }}>
                  {e.detail}
                </Typography>
              )}
            </Box>
          );
          return e.href ? (
            <Box key={i} component={Link} href={e.href} sx={{ display: 'block', color: 'inherit', textDecoration: 'none' }}>
              {body}
            </Box>
          ) : (
            <Box key={i}>{body}</Box>
          );
        })}
      </Box>
    </Paper>
  );
}
