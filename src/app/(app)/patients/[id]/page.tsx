'use client';

import ArrowBackOutlinedIcon from '@mui/icons-material/ArrowBackOutlined';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import ConfirmationNumberOutlinedIcon from '@mui/icons-material/ConfirmationNumberOutlined';
import { Alert, Box, Button, Chip, Paper, Stack, Typography } from '@mui/material';
import { PatientTimeline } from '@/features/patients/PatientTimeline';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/lib/api-client';
import type { PatientView, TokenView } from '@/lib/client-types';
import { ageLabel, padToken, TOKEN_STATUS_LABEL } from '@/lib/opd';
import { formatRs } from '@/lib/money';
import { PatientDialog } from '@/features/patients/PatientDialog';
import { ListCardsSkeleton } from '@/components/LoadingUI';

const cardSx = { p: 2.5, borderRadius: '24px', border: '1px solid', borderColor: 'divider', bgcolor: 'background.paper' } as const;

function Field({ label, value }: { label: string; value?: string | number | null }) {
  return (
    <Box>
      <Typography variant="caption" color="text.secondary" fontWeight={600}>
        {label}
      </Typography>
      <Typography fontWeight={600} fontSize={14}>
        {value === undefined || value === null || value === '' ? '—' : value}
      </Typography>
    </Box>
  );
}

export default function PatientProfilePage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const { data, isLoading, isError, error } = useQuery({
    queryKey: ['patient', id],
    queryFn: () => api<{ patient: PatientView; visits: TokenView[] }>(`/api/patients/${id}`),
  });

  if (isLoading) return <ListCardsSkeleton count={4} />;
  if (isError || !data) return <Alert severity="error">{(error as Error)?.message ?? 'Patient not found.'}</Alert>;
  const p = data.patient;

  return (
    <Stack spacing={2.5}>
      <Stack direction="row" alignItems="center" justifyContent="space-between" flexWrap="wrap" gap={1.5}>
        <Stack direction="row" alignItems="center" spacing={1.5}>
          <Button component={Link} href="/patients" startIcon={<ArrowBackOutlinedIcon />} color="inherit">
            Patients
          </Button>
          <Box>
            <Typography variant="h4" fontWeight={900} sx={{ letterSpacing: '-0.02em' }}>
              {p.name}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              MR {p.mrNumber}
              {p.guardianName ? ` · ${p.guardianRelation} ${p.guardianName}` : ''}
            </Typography>
          </Box>
        </Stack>
        <Stack direction="row" spacing={1}>
          <Button variant="outlined" startIcon={<EditOutlinedIcon />} onClick={() => setEditing(true)}>
            Edit
          </Button>
          <Button variant="contained" startIcon={<ConfirmationNumberOutlinedIcon />} onClick={() => router.push(`/tokens?patient=${p._id}`)}>
            Issue token
          </Button>
        </Stack>
      </Stack>

      <Paper elevation={0} sx={cardSx}>
        <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr 1fr', md: 'repeat(4, 1fr)' } }}>
          <Field label="Age" value={ageLabel(p)} />
          <Field label="Gender" value={p.gender} />
          <Field label="Phone" value={p.phone} />
          <Field label="CNIC" value={p.cnic} />
          <Field label="Blood group" value={p.bloodGroup} />
          <Field label="Allergies" value={p.medical?.allergies} />
          <Field label="Chronic conditions" value={p.medical?.chronicConditions} />
          <Field label="Khata balance" value={formatRs(p.credit?.currentBalance ?? 0)} />
          <Field label="Address" value={[p.address, p.city].filter(Boolean).join(', ')} />
          <Field label="Emergency contact" value={[p.emergencyContact?.name, p.emergencyContact?.phone].filter(Boolean).join(' · ')} />
        </Box>
      </Paper>

      <Paper elevation={0} sx={cardSx}>
        <Typography fontWeight={800} fontSize={16} sx={{ mb: 1.5 }}>
          Visits ({data.visits.length})
        </Typography>
        {data.visits.length === 0 ? (
          <Typography color="text.secondary" variant="body2">
            No visits yet.
          </Typography>
        ) : (
          <Stack spacing={1}>
            {data.visits.map((t) => (
              <Stack
                key={t._id}
                direction="row"
                alignItems="center"
                spacing={2}
                sx={{ p: 1.5, borderRadius: 2, border: '1px solid', borderColor: 'divider', opacity: t.status === 'cancelled' ? 0.55 : 1 }}
              >
                <Typography fontWeight={900} sx={{ width: 90 }}>
                  {t.date}
                </Typography>
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography fontWeight={700} fontSize={14} noWrap>
                    Token #{padToken(t.tokenNumber)} · {t.doctor ? t.doctor.name : 'Test only'}
                  </Typography>
                  <Typography variant="caption" color="text.secondary" noWrap>
                    {t.charges.map((c) => c.label).join(', ')}
                  </Typography>
                </Box>
                <Typography fontWeight={700}>{formatRs(t.totals.patientNet + t.totals.schemeDue)}</Typography>
                <Chip size="small" label={TOKEN_STATUS_LABEL[t.status]} />
              </Stack>
            ))}
          </Stack>
        )}
      </Paper>

      <PatientTimeline patientId={p._id} />

      {editing && <PatientDialog open patient={p} onClose={() => setEditing(false)} onSaved={() => setEditing(false)} />}
    </Stack>
  );
}
