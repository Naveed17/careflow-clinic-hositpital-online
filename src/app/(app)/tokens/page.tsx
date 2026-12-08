'use client';

import AddOutlinedIcon from '@mui/icons-material/AddOutlined';
import CampaignOutlinedIcon from '@mui/icons-material/CampaignOutlined';
import CheckCircleOutlinedIcon from '@mui/icons-material/CheckCircleOutlined';
import ConfirmationNumberOutlinedIcon from '@mui/icons-material/ConfirmationNumberOutlined';
import DoneAllOutlinedIcon from '@mui/icons-material/DoneAllOutlined';
import HourglassEmptyOutlinedIcon from '@mui/icons-material/HourglassEmptyOutlined';
import PaymentsOutlinedIcon from '@mui/icons-material/PaymentsOutlined';
import PrintOutlinedIcon from '@mui/icons-material/PrintOutlined';
import ReceiptLongOutlinedIcon from '@mui/icons-material/ReceiptLongOutlined';
import SkipNextOutlinedIcon from '@mui/icons-material/SkipNextOutlined';
import TvOutlinedIcon from '@mui/icons-material/TvOutlined';
import AssessmentOutlinedIcon from '@mui/icons-material/AssessmentOutlined';
import MedicalServicesOutlinedIcon from '@mui/icons-material/MedicalServicesOutlined';
import {
  Alert,
  Avatar,
  Box,
  Button,
  Chip,
  IconButton,
  Paper,
  Stack,
  Tab,
  Tabs,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import { alpha, darken, useTheme } from '@mui/material/styles';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { FetchingBar, ListCardsSkeleton, StatCardsSkeleton } from '@/components/LoadingUI';
import { showAppToast } from '@/components/AppToast';
import { api, errorMessage } from '@/lib/api-client';
import type { PatientView, TokenView } from '@/lib/client-types';
import { formatRs } from '@/lib/money';
import { pkDate } from '@/lib/tz';
import { padToken, TOKEN_STATUS_LABEL, TOKEN_TYPE_LABEL, type TokenStatus } from '@/lib/opd';
import { useSession } from '@/app/_providers/SessionContext';
import { IssueTokenDialog } from '@/features/opd/IssueTokenDialog';
import { TokenBillDialog } from '@/features/opd/TokenBillDialog';
import { printHtml, tokenReceiptHtml } from '@/features/opd/printToken';
import { useBusinessSettings, useDoctors } from '@/features/opd/queries';

const statusColor: Record<TokenStatus, 'warning' | 'info' | 'primary' | 'success' | 'default' | 'error'> = {
  waiting: 'warning',
  called: 'info',
  with_doctor: 'primary',
  done: 'success',
  skipped: 'default',
  cancelled: 'error',
};

function TokensPageInner() {
  const theme = useTheme();
  const router = useRouter();
  const params = useSearchParams();
  const qc = useQueryClient();
  const user = useSession();
  const today = pkDate();
  const [date, setDate] = useState(today);
  const [doctorFilter, setDoctorFilter] = useState('ALL');
  const [issuing, setIssuing] = useState(false);
  const [billId, setBillId] = useState<string | null>(null);
  const { data: business } = useBusinessSettings();
  const { data: doctors = [] } = useDoctors();
  const isDoctor = user.role === 'doctor';
  // Doctor Panel is on (Settings → doctors write prescriptions in CareFlow) and this user may open it.
  const canConsult = user.modules.includes('doctor_panel');

  // /tokens?patient=<id> (from the patient list) opens the issue dialog with that patient.
  const patientParam = params.get('patient');
  const { data: presetPatient } = useQuery({
    queryKey: ['patient-lite', patientParam],
    queryFn: async () => (await api<{ patient: PatientView }>(`/api/patients/${patientParam}`)).patient,
    enabled: Boolean(patientParam),
  });

  const { data: tokens = [], isLoading, isFetching, isError } = useQuery({
    queryKey: ['tokens', date, doctorFilter],
    queryFn: () => api<TokenView[]>(`/api/tokens?date=${date}&doctorId=${doctorFilter}`),
    refetchInterval: date === today ? 10_000 : false,
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: TokenStatus }) => api<TokenView>(`/api/tokens/${id}/status`, { method: 'PATCH', body: { status } }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['tokens'] }),
    onError: (err) => showAppToast({ type: 'error', message: errorMessage(err) }),
  });

  const print = (t: TokenView) => {
    if (!business) return;
    printHtml(tokenReceiptHtml(t, business, user.name));
  };

  const active = tokens.filter((t) => t.status !== 'cancelled');
  const waiting = active.filter((t) => t.status === 'waiting').length;
  const done = active.filter((t) => t.status === 'done').length;
  const collected = active.reduce((s, t) => s + Math.max(0, t.totals.paidNet), 0);
  // Now serving: latest called / with doctor; else the next waiting (priority/emergency first).
  const inRoom = active
      .filter((t) => t.status === 'called' || t.status === 'with_doctor')
      .sort((a, b) => +new Date(b.times.calledAt ?? b.times.startedAt ?? 0) - +new Date(a.times.calledAt ?? a.times.startedAt ?? 0));
  const current = inRoom[0] ?? null;
  const rank = (t: TokenView) => (t.type === 'emergency' ? 0 : t.type === 'priority' ? 1 : 2);
  const nextWaiting = active.filter((t) => t.status === 'waiting').sort((a, b) => rank(a) - rank(b) || a.tokenNumber - b.tokenNumber)[0] ?? null;

  const softCard = { borderRadius: '20px', border: '1px solid', borderColor: 'divider', boxShadow: `0 4px 18px ${alpha(theme.palette.common.black, 0.04)}` } as const;

  const summaryCards = [
    { label: 'Total Tokens', value: active.length, icon: <ConfirmationNumberOutlinedIcon />, color: theme.palette.primary.main },
    { label: 'Waiting', value: waiting, icon: <HourglassEmptyOutlinedIcon />, color: theme.palette.warning.dark },
    { label: 'Completed', value: done, icon: <DoneAllOutlinedIcon />, color: theme.palette.success.dark },
    ...(user.permissions.canViewReports || !isDoctor
      ? [{ label: 'Collected', value: formatRs(collected), icon: <PaymentsOutlinedIcon />, color: theme.palette.secondary.main }]
      : []),
  ];

  return (
    <>
      <Stack spacing={2.5} sx={{ pb: 2 }}>
        {/* Header */}
        <Box sx={{ display: 'flex', alignItems: { sm: 'flex-end' }, flexDirection: { xs: 'column', sm: 'row' }, gap: 2, justifyContent: 'space-between' }}>
          <Box>
            <Typography variant="body2" color="text.secondary" fontWeight={600}>
              Live OPD queue
            </Typography>
            <Typography variant="h4" fontWeight={900} sx={{ letterSpacing: '-0.02em', mt: 0.25 }}>
              Token Queue
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
              Issue, call, bill and complete patient tokens for the day.
            </Typography>
          </Box>
          <Stack direction="row" gap={1.5} alignItems="center" flexWrap="wrap">
            <TextField type="date" size="small" value={date} onChange={(e) => setDate(e.target.value || today)} sx={{ width: 168 }} />
            {user.permissions.canViewReports && (
              <Tooltip title="OPD report">
                <IconButton onClick={() => router.push('/tokens/report')} sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 2 }}>
                  <AssessmentOutlinedIcon />
                </IconButton>
              </Tooltip>
            )}
            <Tooltip title="Open waiting-room TV screen">
              <IconButton onClick={() => window.open('/display', 'careflow-display')} sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 2 }}>
                <TvOutlinedIcon />
              </IconButton>
            </Tooltip>
            {!isDoctor && (
              <Button variant="contained" startIcon={<AddOutlinedIcon />} sx={{ borderRadius: 2, fontWeight: 700, px: 2.25, py: 1 }} onClick={() => setIssuing(true)}>
                Issue Token
              </Button>
            )}
          </Stack>
        </Box>

        {/* Summary */}
        {isLoading ? (
          <StatCardsSkeleton count={4} />
        ) : (
          <Box sx={{ display: 'grid', gap: 1.75, gridTemplateColumns: { xs: '1fr 1fr', md: `repeat(${summaryCards.length}, 1fr)` } }}>
            {summaryCards.map((c) => (
              <Paper key={c.label} elevation={0} sx={{ p: 2.25, borderRadius: '20px', bgcolor: alpha(c.color, 0.1) }}>
                <Stack direction="row" justifyContent="space-between" alignItems="flex-start">
                  <Box>
                    <Typography sx={{ fontSize: 28, fontWeight: 800, color: c.color, lineHeight: 1 }}>{c.value}</Typography>
                    <Typography variant="caption" fontWeight={700} color="text.secondary" sx={{ mt: 0.75, display: 'block' }}>
                      {c.label}
                    </Typography>
                  </Box>
                  <Box sx={{ width: 40, height: 40, borderRadius: 2, display: 'grid', placeItems: 'center', bgcolor: alpha(c.color, 0.15), color: c.color }}>{c.icon}</Box>
                </Stack>
              </Paper>
            ))}
          </Box>
        )}

        <Box sx={{ display: 'grid', gap: 2.5, gridTemplateColumns: { xs: '1fr', lg: 'minmax(0, 1fr) 300px' }, alignItems: 'start' }}>
          <Stack spacing={2} sx={{ minWidth: 0 }}>
            {/* Doctor filter */}
            {!isDoctor && doctors.length > 0 && (
              <Paper elevation={0} sx={{ ...softCard, p: '4px', pl: '16px', borderRadius: 999, overflow: 'hidden' }}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25, minWidth: 0 }}>
                  <Typography variant="caption" color="text.secondary" fontWeight={700} sx={{ flexShrink: 0, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                    Doctor
                  </Typography>
                  <Tabs
                    value={doctorFilter}
                    onChange={(_, v: string) => setDoctorFilter(v)}
                    variant="scrollable"
                    scrollButtons={false}
                    sx={{
                      flex: 1,
                      minHeight: 0,
                      bgcolor: alpha(theme.palette.text.primary, 0.05),
                      borderRadius: 999,
                      p: '4px',
                      '& .MuiTabs-indicator': { height: '100%', borderRadius: 999, bgcolor: 'background.paper', boxShadow: theme.shadows[2], zIndex: 0 },
                      '& .MuiTab-root': { zIndex: 1, minHeight: 0, py: 0.75, px: 2, borderRadius: 999, textTransform: 'none', fontWeight: 600, fontSize: 13.5 },
                    }}
                  >
                    <Tab disableRipple value="ALL" label="All Doctors" />
                    {doctors.map((d) => (
                      <Tab disableRipple key={d._id} value={d._id} label={d.name} />
                    ))}
                  </Tabs>
                </Box>
              </Paper>
            )}

            {isError && <Alert severity="error">Failed to load tokens.</Alert>}

            <Paper elevation={0} sx={{ p: 2.25, ...softCard, position: 'relative' }}>
              <FetchingBar show={isFetching && !isLoading} />
              <Box sx={{ mb: 1.75 }}>
                <Typography fontWeight={800} fontSize={16}>
                  Queue
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {new Date(`${date}T12:00:00+05:00`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Asia/Karachi' })} · {tokens.length} token
                  {tokens.length === 1 ? '' : 's'}
                </Typography>
              </Box>

              {isLoading ? (
                <ListCardsSkeleton count={6} />
              ) : tokens.length === 0 ? (
                <Box sx={{ py: 5, textAlign: 'center' }}>
                  <Box sx={{ width: 64, height: 64, borderRadius: '18px', mx: 'auto', mb: 1.5, display: 'grid', placeItems: 'center', bgcolor: alpha(theme.palette.primary.main, 0.08), color: 'primary.main' }}>
                    <ConfirmationNumberOutlinedIcon sx={{ fontSize: 30 }} />
                  </Box>
                  <Typography fontWeight={700} sx={{ mb: 0.5 }}>
                    No tokens yet
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    {doctors.length === 0 ? 'Add a doctor in Doctors first, then issue tokens.' : 'Issue one to start the queue.'}
                  </Typography>
                  {!isDoctor && doctors.length > 0 && (
                    <Button variant="contained" startIcon={<AddOutlinedIcon />} sx={{ mt: 2, borderRadius: 2, fontWeight: 700 }} onClick={() => setIssuing(true)}>
                      Issue Token
                    </Button>
                  )}
                  {doctors.length === 0 && user.modules.includes('doctors') && (
                    <Button variant="outlined" sx={{ mt: 2, borderRadius: 2 }} onClick={() => router.push('/opd-setup')}>
                      Go to OPD Setup
                    </Button>
                  )}
                </Box>
              ) : (
                <Stack spacing={1} sx={{ maxHeight: { lg: 560 }, overflowY: 'auto', pr: 0.5 }}>
                  {tokens.map((token) => {
                    const finished = token.status === 'done' || token.status === 'skipped' || token.status === 'cancelled';
                    const isCurrent = current?._id === token._id;
                    const color = statusColor[token.status];
                    const paletteColor = color === 'default' ? theme.palette.action.active : theme.palette[color].main;
                    return (
                      <Box
                        key={token._id}
                        sx={{
                          p: 1.5,
                          display: 'flex',
                          alignItems: 'center',
                          gap: 1.75,
                          borderRadius: 1,
                          opacity: finished ? 0.62 : 1,
                          bgcolor: isCurrent ? alpha(theme.palette.primary.main, 0.07) : alpha(theme.palette.primary.main, 0.03),
                          border: '1px solid',
                          borderColor: isCurrent ? alpha(theme.palette.primary.main, 0.28) : theme.palette.divider,
                          borderLeft: '4px solid',
                          borderLeftColor: token.type === 'emergency' ? 'error.main' : token.status === 'waiting' ? 'warning.main' : token.status === 'done' ? 'success.main' : 'divider',
                        }}
                      >
                        <Avatar sx={{ width: 44, height: 44, borderRadius: 1, bgcolor: alpha(paletteColor, 0.12), color: paletteColor, fontWeight: 900, fontSize: 14 }}>
                          {padToken(token.tokenNumber)}
                        </Avatar>
                        <Box sx={{ flex: 1, minWidth: 0 }}>
                          <Stack direction="row" alignItems="center" gap={1}>
                            <Typography fontWeight={700} fontSize={14} noWrap sx={{ textDecoration: token.status === 'cancelled' ? 'line-through' : 'none' }}>
                              {token.patientSnapshot.name}
                            </Typography>
                            {token.type !== 'regular' && (
                              <Chip label={TOKEN_TYPE_LABEL[token.type]} size="small" color={token.type === 'emergency' ? 'error' : token.type === 'priority' ? 'warning' : 'default'} sx={{ height: 18, fontSize: 10, fontWeight: 800, borderRadius: 1 }} />
                            )}
                            {token.payer.type === 'govt_card' && <Chip label={token.payer.scheme ?? 'Govt'} size="small" color="secondary" sx={{ height: 18, fontSize: 10, fontWeight: 800, borderRadius: 1 }} />}
                            {isCurrent && <Chip label="Now" size="small" color="primary" sx={{ height: 18, fontSize: 10, fontWeight: 800, borderRadius: 1 }} />}
                          </Stack>
                          <Typography variant="caption" color="text.secondary" noWrap sx={{ display: 'block' }}>
                            MR {token.patientSnapshot.mrNumber} · {token.doctor?.name ?? `${token.type === 'xray' ? 'X-Ray' : 'Test only'}${token.orderedBy ? ` · by ${token.orderedBy.name}` : ''}`}
                            {token.payer.type === 'govt_card' ? ` · claim ${formatRs(token.totals.schemeDue)}` : ` · ${formatRs(token.totals.patientNet)}`}
                            {token.totals.due > 0 ? ` · due ${formatRs(token.totals.due)}` : ''}
                            {token.totals.onCredit > 0 ? ` · khata ${formatRs(token.totals.onCredit)}` : ''}
                            {token.charges.some((c) => c.kind === 'service') ? ` · ${token.charges.filter((c) => c.kind === 'service').length} test(s)` : ''}
                            {token.charges.some((c) => c.kind === 'pharmacy') ? ' · pharmacy' : ''}
                          </Typography>
                        </Box>
                        <Chip label={TOKEN_STATUS_LABEL[token.status]} color={color} size="small" sx={{ fontWeight: 700, minWidth: 86, borderRadius: 1, display: { xs: 'none', sm: 'inline-flex' } }} />
                        <Stack direction="row" gap={0.25}>
                          {token.status === 'waiting' && (
                            <Tooltip title="Call (shows on TV + announces)">
                              <IconButton size="small" color="info" disabled={statusMutation.isPending} onClick={() => statusMutation.mutate({ id: token._id, status: 'called' })} sx={{ borderRadius: 1 }}>
                                <CampaignOutlinedIcon fontSize="small" />
                              </IconButton>
                            </Tooltip>
                          )}
                          {(token.status === 'waiting' || token.status === 'called' || token.status === 'with_doctor') && (
                            <Tooltip title="Mark Done">
                              <IconButton size="small" color="success" disabled={statusMutation.isPending} onClick={() => statusMutation.mutate({ id: token._id, status: 'done' })} sx={{ borderRadius: 1 }}>
                                <CheckCircleOutlinedIcon fontSize="small" />
                              </IconButton>
                            </Tooltip>
                          )}
                          {(token.status === 'waiting' || token.status === 'called') && (
                            <Tooltip title="Skip">
                              <IconButton size="small" disabled={statusMutation.isPending} onClick={() => statusMutation.mutate({ id: token._id, status: 'skipped' })} sx={{ borderRadius: 1 }}>
                                <SkipNextOutlinedIcon fontSize="small" />
                              </IconButton>
                            </Tooltip>
                          )}
                          {canConsult && token.doctor && token.status !== 'cancelled' && (
                            <Tooltip title={token.status === 'done' ? 'Open prescription (Doctor Panel)' : 'Consult: open in Doctor Panel'}>
                              <IconButton
                                size="small"
                                color="primary"
                                onClick={() => router.push(`/doctor-panel?token=${token._id}&date=${date}&doctor=${token.doctor!.id}`)}
                                sx={{ borderRadius: 1, bgcolor: alpha(theme.palette.primary.main, 0.08) }}
                              >
                                <MedicalServicesOutlinedIcon fontSize="small" />
                              </IconButton>
                            </Tooltip>
                          )}
                          {!isDoctor && (
                            <Tooltip title="Bill, tests, refunds">
                              <IconButton size="small" onClick={() => setBillId(token._id)} sx={{ borderRadius: 1 }}>
                                <ReceiptLongOutlinedIcon fontSize="small" />
                              </IconButton>
                            </Tooltip>
                          )}
                          <Tooltip title="Print token">
                            <IconButton size="small" onClick={() => print(token)} sx={{ borderRadius: 1 }}>
                              <PrintOutlinedIcon fontSize="small" />
                            </IconButton>
                          </Tooltip>
                        </Stack>
                      </Box>
                    );
                  })}
                </Stack>
              )}
            </Paper>
          </Stack>

          {/* Now serving */}
          <Stack spacing={2} sx={{ minWidth: 0 }}>
            <Paper
              elevation={0}
              sx={{
                p: 2.75,
                borderRadius: '24px',
                background:
                  theme.palette.mode === 'dark'
                    ? `linear-gradient(160deg, ${theme.palette.background.paper} 0%, ${alpha(theme.palette.primary.dark, 0.7)} 100%)`
                    : `linear-gradient(160deg, ${theme.palette.primary.dark} 0%, ${darken(theme.palette.primary.main, 0.42)} 100%)`,
                color: theme.palette.common.white,
                boxShadow: `0 12px 28px ${alpha(theme.palette.primary.main, 0.28)}`,
                position: 'relative',
                overflow: 'hidden',
              }}
            >
              <Box sx={{ position: 'absolute', right: -30, top: -30, width: 120, height: 120, borderRadius: '50%', border: `2px solid ${alpha('#fff', 0.12)}` }} />
              <Box sx={{ position: 'absolute', right: 20, bottom: -40, width: 100, height: 100, borderRadius: '50%', bgcolor: alpha('#fff', 0.08) }} />
              <Typography variant="caption" sx={{ opacity: 0.8, fontWeight: 800, letterSpacing: '0.08em', textTransform: 'uppercase' }}>
                {current ? 'Now Serving' : 'Next Up'}
              </Typography>
              {current || nextWaiting ? (
                <>
                  <Typography sx={{ fontSize: 64, fontWeight: 900, lineHeight: 1, mt: 1, letterSpacing: '-0.03em' }}>{padToken((current ?? nextWaiting)!.tokenNumber)}</Typography>
                  <Typography fontWeight={800} fontSize={18} sx={{ mt: 1.5 }}>
                    {(current ?? nextWaiting)!.patientSnapshot.name}
                  </Typography>
                  <Typography variant="body2" sx={{ opacity: 0.88, mt: 0.35 }}>
                    {(current ?? nextWaiting)!.doctor?.name ?? ((current ?? nextWaiting)!.type === 'xray' ? 'X-Ray' : 'Test only')}
                  </Typography>
                  <Stack direction="row" spacing={1} sx={{ mt: 2.5 }}>
                    {current ? (
                      <>
                        <Button fullWidth variant="contained" startIcon={<CheckCircleOutlinedIcon />} loading={statusMutation.isPending} onClick={() => statusMutation.mutate({ id: current._id, status: 'done' })} sx={{ borderRadius: 2, fontWeight: 800, bgcolor: 'common.white', color: 'primary.dark', boxShadow: 'none', '&:hover': { bgcolor: alpha('#fff', 0.9), boxShadow: 'none' } }}>
                          Done
                        </Button>
                        {nextWaiting && (
                          <Button fullWidth variant="outlined" startIcon={<CampaignOutlinedIcon />} loading={statusMutation.isPending} onClick={() => statusMutation.mutate({ id: nextWaiting._id, status: 'called' })} sx={{ borderRadius: 2, fontWeight: 700, borderColor: alpha('#fff', 0.45), color: '#fff', '&:hover': { borderColor: '#fff', bgcolor: alpha('#fff', 0.08) } }}>
                            Call next
                          </Button>
                        )}
                      </>
                    ) : (
                      <Button fullWidth variant="contained" startIcon={<CampaignOutlinedIcon />} loading={statusMutation.isPending} onClick={() => statusMutation.mutate({ id: nextWaiting!._id, status: 'called' })} sx={{ borderRadius: 2, fontWeight: 800, bgcolor: 'common.white', color: 'primary.dark', boxShadow: 'none', '&:hover': { bgcolor: alpha('#fff', 0.9), boxShadow: 'none' } }}>
                        Call
                      </Button>
                    )}
                  </Stack>
                </>
              ) : (
                <Typography sx={{ mt: 2, opacity: 0.85 }}>Nobody waiting.</Typography>
              )}
            </Paper>
            <Paper elevation={0} sx={{ p: 2, ...softCard }}>
              <Typography fontWeight={800} fontSize={13} sx={{ mb: 1.25 }}>
                Queue snapshot
              </Typography>
              <Stack spacing={1}>
                {[
                  { label: 'Waiting', value: waiting },
                  { label: 'Done today', value: done },
                  { label: 'Skipped', value: active.filter((t) => t.status === 'skipped').length },
                  { label: 'Cancelled', value: tokens.length - active.length },
                ].map((row) => (
                  <Stack key={row.label} direction="row" justifyContent="space-between" alignItems="center">
                    <Typography variant="caption" color="text.secondary" fontWeight={600}>
                      {row.label}
                    </Typography>
                    <Typography fontWeight={800} fontSize={14} color="primary.main">
                      {row.value}
                    </Typography>
                  </Stack>
                ))}
              </Stack>
            </Paper>
          </Stack>
        </Box>
      </Stack>

      {(issuing || (patientParam && presetPatient)) && (
        <IssueTokenDialog
          initialPatient={presetPatient ?? null}
          onClose={() => {
            setIssuing(false);
            if (patientParam) router.replace('/tokens');
          }}
          onIssued={(t) => {
            setIssuing(false);
            if (patientParam) router.replace('/tokens');
            showAppToast({ type: 'success', message: `Token #${padToken(t.tokenNumber)} issued` });
            print(t);
          }}
        />
      )}
      {billId && <TokenBillDialog tokenId={billId} onClose={() => setBillId(null)} onPrint={print} />}
    </>
  );
}

export default function TokensPage() {
  // useSearchParams needs a Suspense boundary.
  return (
    <Suspense fallback={<ListCardsSkeleton count={6} />}>
      <TokensPageInner />
    </Suspense>
  );
}
