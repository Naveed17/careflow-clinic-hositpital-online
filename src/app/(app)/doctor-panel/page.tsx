'use client';

import MedicalServicesOutlinedIcon from '@mui/icons-material/MedicalServicesOutlined';
import { Alert, Avatar, Box, Chip, MenuItem, Paper, Stack, TextField, Typography } from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Suspense, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { ListCardsSkeleton } from '@/components/LoadingUI';
import { showAppToast } from '@/components/AppToast';
import { api, errorMessage } from '@/lib/api-client';
import type { TokenView } from '@/lib/client-types';
import { padToken, TOKEN_STATUS_LABEL, TOKEN_TYPE_LABEL } from '@/lib/opd';
import { pkDate } from '@/lib/tz';
import { useSession } from '@/app/_providers/SessionContext';
import { useDoctors } from '@/features/opd/queries';
import { ConsultationPanel } from '@/features/doctor-panel/ConsultationPanel';
import type { ConsultView } from '@/features/doctor-panel/types';

type QueueToken = TokenView & { hasPrescription: boolean };

// useSearchParams needs a Suspense boundary.
export default function DoctorPanelPage() {
  return (
    <Suspense fallback={<ListCardsSkeleton count={4} />}>
      <DoctorPanelInner />
    </Suspense>
  );
}

function DoctorPanelInner() {
  const theme = useTheme();
  const qc = useQueryClient();
  const user = useSession();
  const isDoctor = user.role === 'doctor';
  const { data: doctors = [] } = useDoctors();
  // /doctor-panel?token=<id>&date=<day>&doctor=<id> (Consult button on OPD Tokens) opens that patient.
  const params = useSearchParams();
  const tokenParam = params.get('token');
  const [pickedDoctor, setPickedDoctor] = useState(params.get('doctor') ?? '');
  const [date, setDate] = useState(params.get('date') || pkDate());
  const [selected, setSelected] = useState<string | null>(tokenParam);
  const openedFromLink = useRef(false);
  const doctorParam = isDoctor ? '' : pickedDoctor || doctors[0]?._id || '';

  const queue = useQuery({
    queryKey: ['doctor-queue', doctorParam, date],
    queryFn: () => api<{ doctorId: string | null; tokens: QueueToken[] }>(`/api/doctor-panel/queue?doctorId=${doctorParam}&date=${date}`),
    enabled: isDoctor || Boolean(doctorParam),
    refetchInterval: 15_000,
  });
  const consult = useQuery({
    queryKey: ['consult', selected],
    queryFn: () => api<ConsultView>(`/api/doctor-panel/consult/${selected}`),
    enabled: Boolean(selected),
  });

  // Opening a waiting/called patient marks them "With Doctor" (shows on the counter).
  const start = useMutation({
    mutationFn: (id: string) => api(`/api/tokens/${id}/status`, { method: 'PATCH', body: { status: 'with_doctor' } }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['doctor-queue'] });
      void qc.invalidateQueries({ queryKey: ['tokens'] });
    },
    onError: (e) => showAppToast({ type: 'error', message: errorMessage(e) }),
  });

  const open = (t: QueueToken) => {
    setSelected(t._id);
    if ((t.status === 'waiting' || t.status === 'called') && date === pkDate()) start.mutate(t._id);
  };

  // Once the queue loads, mark the linked patient "With Doctor" like a click in the queue would.
  useEffect(() => {
    if (!tokenParam || openedFromLink.current || !queue.data) return;
    openedFromLink.current = true;
    const t = queue.data.tokens.find((x) => x._id === tokenParam);
    if (t && (t.status === 'waiting' || t.status === 'called') && date === pkDate()) start.mutate(t._id);
  }, [tokenParam, queue.data, date, start]);

  const tokens = queue.data?.tokens ?? [];
  const waiting = tokens.filter((t) => t.status === 'waiting' || t.status === 'called').length;

  return (
    <Stack spacing={2.5} sx={{ pb: 2 }}>
      <Box sx={{ display: 'flex', alignItems: { sm: 'flex-end' }, flexDirection: { xs: 'column', sm: 'row' }, gap: 2, justifyContent: 'space-between' }}>
        <Box>
          <Typography variant="body2" color="text.secondary" fontWeight={600}>
            Consultation
          </Typography>
          <Typography variant="h4" fontWeight={900} sx={{ letterSpacing: '-0.02em', mt: 0.25 }}>
            Doctor Panel
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
            Vitals, diagnosis, medicines and tests. Tests go to the token bill and the lab.
          </Typography>
        </Box>
        <Stack direction="row" spacing={1.5}>
          {!isDoctor && (
            <TextField select size="small" label="Doctor" value={doctorParam} onChange={(e) => { setPickedDoctor(e.target.value); setSelected(null); }} sx={{ minWidth: 200 }}>
              {doctors.map((d) => (
                <MenuItem key={d._id} value={d._id}>
                  {d.name}
                </MenuItem>
              ))}
            </TextField>
          )}
          <TextField type="date" size="small" value={date} onChange={(e) => { setDate(e.target.value || pkDate()); setSelected(null); }} sx={{ width: 168 }} />
        </Stack>
      </Box>

      {queue.isError && <Alert severity="error">{errorMessage(queue.error)}</Alert>}

      <Box sx={{ display: 'grid', gap: 2.5, gridTemplateColumns: { xs: '1fr', lg: '300px minmax(0, 1fr)' }, alignItems: 'start' }}>
        <Paper elevation={0} sx={{ p: 2, borderRadius: '20px', border: '1px solid', borderColor: 'divider', position: { lg: 'sticky' }, top: 0 }}>
          <Typography fontWeight={800}>Queue</Typography>
          <Typography variant="caption" color="text.secondary">
            {tokens.length} patient{tokens.length === 1 ? '' : 's'} · {waiting} waiting
          </Typography>
          {queue.isLoading ? (
            <ListCardsSkeleton count={4} />
          ) : tokens.length === 0 ? (
            <Typography variant="body2" color="text.secondary" sx={{ py: 4, textAlign: 'center' }}>
              No patients yet.
            </Typography>
          ) : (
            <Stack spacing={0.75} sx={{ mt: 1.5, maxHeight: { lg: 'calc(100vh - 300px)' }, overflowY: 'auto' }}>
              {tokens.map((t) => {
                const active = selected === t._id;
                const finished = t.status === 'done' || t.status === 'skipped';
                return (
                  <Box
                    key={t._id}
                    onClick={() => open(t)}
                    sx={{
                      p: 1.25,
                      display: 'flex',
                      gap: 1.25,
                      alignItems: 'center',
                      borderRadius: 1.5,
                      cursor: 'pointer',
                      border: '1px solid',
                      borderColor: active ? 'primary.main' : 'divider',
                      bgcolor: active ? alpha(theme.palette.primary.main, 0.08) : 'transparent',
                      opacity: finished && !active ? 0.6 : 1,
                    }}
                  >
                    <Avatar sx={{ width: 38, height: 38, borderRadius: 1, fontSize: 13, fontWeight: 900, bgcolor: alpha(theme.palette.primary.main, 0.12), color: 'primary.main' }}>{padToken(t.tokenNumber)}</Avatar>
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                      <Typography fontWeight={700} fontSize={13.5} noWrap>
                        {t.patientSnapshot.name}
                      </Typography>
                      <Typography variant="caption" color="text.secondary" noWrap sx={{ display: 'block' }}>
                        {[t.patientSnapshot.age, t.patientSnapshot.gender, t.type !== 'regular' ? TOKEN_TYPE_LABEL[t.type] : ''].filter(Boolean).join(' · ')}
                      </Typography>
                    </Box>
                    <Stack alignItems="flex-end" spacing={0.25}>
                      <Chip size="small" label={TOKEN_STATUS_LABEL[t.status]} color={t.status === 'with_doctor' ? 'primary' : t.status === 'done' ? 'success' : t.status === 'waiting' ? 'warning' : 'default'} sx={{ height: 20, fontSize: 10.5, fontWeight: 700 }} />
                      {t.hasPrescription && (
                        <Typography variant="caption" color="success.main" fontWeight={700} sx={{ fontSize: 10.5 }}>
                          ℞ written
                        </Typography>
                      )}
                    </Stack>
                  </Box>
                );
              })}
            </Stack>
          )}
        </Paper>

        <Box sx={{ minWidth: 0 }}>
          {!selected ? (
            <Paper elevation={0} sx={{ p: 6, borderRadius: '20px', border: '1px dashed', borderColor: 'divider', textAlign: 'center' }}>
              <MedicalServicesOutlinedIcon sx={{ fontSize: 40, color: 'primary.main', mb: 1 }} />
              <Typography fontWeight={700}>Pick a patient from the queue</Typography>
              <Typography variant="body2" color="text.secondary">
                Opening a waiting patient marks them “With Doctor”.
              </Typography>
            </Paper>
          ) : consult.isLoading ? (
            <ListCardsSkeleton count={4} />
          ) : consult.isError ? (
            <Alert severity="error">{errorMessage(consult.error)}</Alert>
          ) : (
            consult.data &&
            queue.data?.doctorId && (
              <ConsultationPanel
                key={`${consult.data.token._id}-${consult.data.prescription?._id ?? 'new'}`}
                consult={consult.data}
                doctorId={queue.data.doctorId}
                onFinished={() => {
                  const next = tokens.find((t) => t._id !== selected && (t.status === 'waiting' || t.status === 'called'));
                  if (next) open(next);
                  else setSelected(null);
                }}
              />
            )
          )}
        </Box>
      </Box>
    </Stack>
  );
}
