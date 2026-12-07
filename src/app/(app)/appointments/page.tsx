'use client';

import AddOutlinedIcon from '@mui/icons-material/AddOutlined';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import CheckOutlinedIcon from '@mui/icons-material/CheckOutlined';
import LoginOutlinedIcon from '@mui/icons-material/LoginOutlined';
import EventRepeatOutlinedIcon from '@mui/icons-material/EventRepeatOutlined';
import PersonOffOutlinedIcon from '@mui/icons-material/PersonOffOutlined';
import CloseOutlinedIcon from '@mui/icons-material/CloseOutlined';
import CalendarMonthOutlinedIcon from '@mui/icons-material/CalendarMonthOutlined';
import { useSearchParams } from 'next/navigation';
import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  IconButton,
  Paper,
  Stack,
  Tab,
  Tabs,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Suspense, useState } from 'react';
import { ListCardsSkeleton } from '@/components/LoadingUI';
import { FormDialogTitle, SubmitButton, dialogActionsSx, dialogCancelBtnSx, dialogContentSx, dialogPaperProps } from '@/components/DialogUI';
import { showAppToast } from '@/components/AppToast';
import { api, errorMessage } from '@/lib/api-client';
import type { PatientView, TokenView } from '@/lib/client-types';
import { pkDate } from '@/lib/tz';
import { padToken } from '@/lib/opd';
import { useSession } from '@/app/_providers/SessionContext';
import { useBusinessSettings, useDoctors } from '@/features/opd/queries';
import { IssueTokenDialog } from '@/features/opd/IssueTokenDialog';
import { printHtml, tokenReceiptHtml } from '@/features/opd/printToken';
import { BookAppointmentDialog } from '@/features/appointments/BookAppointmentDialog';
import { APPOINTMENT_STATUS_COLOR, APPOINTMENT_STATUS_LABEL, type AppointmentView, type SlotsView } from '@/features/appointments/types';

function addDays(date: string, n: number): string {
  const d = new Date(`${date}T12:00:00+05:00`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10); // safe: noon PKT is the same calendar day in UTC
}
const dayLabel = (date: string, opts: Intl.DateTimeFormatOptions) =>
  new Date(`${date}T12:00:00+05:00`).toLocaleDateString('en-GB', { ...opts, timeZone: 'Asia/Karachi' });

export default function AppointmentsPage() {
  // useSearchParams needs a Suspense boundary.
  return (
    <Suspense fallback={<ListCardsSkeleton count={6} />}>
      <AppointmentsPageInner />
    </Suspense>
  );
}

function AppointmentsPageInner() {
  const theme = useTheme();
  const qc = useQueryClient();
  const user = useSession();
  const today = pkDate();
  // Dashboard calendar links here with ?date=YYYY-MM-DD.
  const linked = useSearchParams().get('date');
  const [date, setDate] = useState(linked && /^\d{4}-\d{2}-\d{2}$/.test(linked) ? linked : today);
  const [doctorFilter, setDoctorFilter] = useState('ALL');
  // "day" = week strip + one day; "upcoming" = every booking from today on, so nothing gets lost.
  const [view, setView] = useState<'day' | 'upcoming'>('day');
  const [booking, setBooking] = useState<{ doctorId?: string; date?: string; time?: string } | null>(null);
  const [moving, setMoving] = useState<AppointmentView | null>(null);
  const [cancelling, setCancelling] = useState<AppointmentView | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [checkingIn, setCheckingIn] = useState<{ appt: AppointmentView; patient: PatientView } | null>(null);
  const { data: doctors = [] } = useDoctors();
  const { data: business } = useBusinessSettings();

  // Week strip: Monday-start week around the selected day.
  const dow = (new Date(`${date}T12:00:00+05:00`).getUTCDay() + 6) % 7;
  const weekStart = addDays(date, -dow);
  const week = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));

  const weekQuery = useQuery({
    queryKey: ['appointments', weekStart, doctorFilter],
    queryFn: () => api<AppointmentView[]>(`/api/appointments?from=${weekStart}&to=${week[6]}&doctorId=${doctorFilter}`),
    refetchInterval: 30_000,
  });
  const all = weekQuery.data ?? [];
  const upcomingQuery = useQuery({
    queryKey: ['appointments', 'upcoming', today, doctorFilter],
    queryFn: () => api<AppointmentView[]>(`/api/appointments?from=${today}&to=${addDays(today, 366)}&doctorId=${doctorFilter}`),
    enabled: view === 'upcoming',
    refetchInterval: 30_000,
  });
  const upcoming = (upcomingQuery.data ?? []).filter((a) => a.status !== 'cancelled');
  const upcomingDays = [...new Set(upcoming.map((a) => a.date))];
  const openDay = (d: string) => {
    setDate(d);
    setView('day');
  };
  const dayRows = all.filter((a) => a.date === date);
  const slotsDoctor = doctorFilter !== 'ALL' ? doctorFilter : doctors.length === 1 ? doctors[0]._id : null;
  const slots = useQuery({
    queryKey: ['slots', slotsDoctor, date],
    queryFn: () => api<SlotsView>(`/api/appointments/slots?doctorId=${slotsDoctor}&date=${date}`),
    enabled: Boolean(slotsDoctor),
  });

  const status = useMutation({
    mutationFn: ({ id, body }: { id: string; body: unknown }) => api(`/api/appointments/${id}/status`, { body }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['appointments'] });
      void qc.invalidateQueries({ queryKey: ['slots'] });
    },
    onError: (err) => showAppToast({ type: 'error', message: errorMessage(err) }),
  });

  const startCheckIn = async (appt: AppointmentView) => {
    try {
      const { patient } = await api<{ patient: PatientView }>(`/api/patients/${appt.patientId}`);
      setCheckingIn({ appt, patient });
    } catch (err) {
      showAppToast({ type: 'error', message: errorMessage(err) });
    }
  };

  const renderRow = (a: AppointmentView) => {
    const open = a.status === 'scheduled' || a.status === 'confirmed';
    return (
      <Box
        key={a._id}
        sx={{
          p: 1.5,
          display: 'flex',
          alignItems: 'center',
          gap: 1.75,
          borderRadius: 1,
          border: '1px solid',
          borderColor: 'divider',
          borderLeft: '4px solid',
          borderLeftColor: a.status === 'confirmed' ? 'info.main' : a.status === 'checked_in' ? 'primary.main' : a.status === 'completed' ? 'success.main' : 'divider',
          opacity: a.status === 'cancelled' || a.status === 'no_show' ? 0.55 : 1,
        }}
      >
        <Box sx={{ width: 64, textAlign: 'center' }}>
          <Typography fontWeight={900} fontSize={16}>
            {a.time}
          </Typography>
          <Typography variant="caption" color="text.secondary">
            {a.durationMin} min
          </Typography>
        </Box>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography fontWeight={700} fontSize={14} noWrap>
            {a.patientSnapshot.name}
          </Typography>
          <Typography variant="caption" color="text.secondary" noWrap sx={{ display: 'block' }}>
            MR {a.patientSnapshot.mrNumber}
            {a.patientSnapshot.phone ? ` · ${a.patientSnapshot.phone}` : ''} · {a.doctorName}
            {a.reason ? ` · ${a.reason}` : ''}
            {a.cancelReason ? ` · ${a.cancelReason}` : ''}
          </Typography>
        </Box>
        <Chip size="small" label={APPOINTMENT_STATUS_LABEL[a.status]} color={APPOINTMENT_STATUS_COLOR[a.status]} sx={{ fontWeight: 700, borderRadius: 1, display: { xs: 'none', sm: 'inline-flex' } }} />
        <Stack direction="row" gap={0.25}>
          {a.status === 'scheduled' && (
            <Tooltip title="Confirm (patient said yes)">
              <IconButton size="small" color="info" onClick={() => status.mutate({ id: a._id, body: { status: 'confirmed' } })}>
                <CheckOutlinedIcon fontSize="small" />
              </IconButton>
            </Tooltip>
          )}
          {open && a.date === today && canCheckIn && (
            <Tooltip title="Check in: issue OPD token">
              <IconButton size="small" color="primary" onClick={() => void startCheckIn(a)}>
                <LoginOutlinedIcon fontSize="small" />
              </IconButton>
            </Tooltip>
          )}
          {open && (
            <Tooltip title="Reschedule">
              <IconButton size="small" onClick={() => setMoving(a)}>
                <EventRepeatOutlinedIcon fontSize="small" />
              </IconButton>
            </Tooltip>
          )}
          {open && a.date <= today && (
            <Tooltip title="Did not come">
              <IconButton size="small" color="warning" onClick={() => status.mutate({ id: a._id, body: { status: 'no_show' } })}>
                <PersonOffOutlinedIcon fontSize="small" />
              </IconButton>
            </Tooltip>
          )}
          {open && (
            <Tooltip title="Cancel">
              <IconButton size="small" color="error" onClick={() => { setCancelReason(''); setCancelling(a); }}>
                <CloseOutlinedIcon fontSize="small" />
              </IconButton>
            </Tooltip>
          )}
        </Stack>
      </Box>
    );
  };

  const softCard = { borderRadius: '20px', border: '1px solid', borderColor: 'divider', boxShadow: `0 4px 18px ${alpha(theme.palette.common.black, 0.04)}` } as const;
  const canCheckIn = user.modules.includes('tokens') && user.role !== 'doctor';

  return (
    <>
      <Stack spacing={2.5} sx={{ pb: 2 }}>
        <Box sx={{ display: 'flex', alignItems: { sm: 'flex-end' }, flexDirection: { xs: 'column', sm: 'row' }, gap: 2, justifyContent: 'space-between' }}>
          <Box>
            <Typography variant="body2" color="text.secondary" fontWeight={600}>
              Bookings
            </Typography>
            <Typography variant="h4" fontWeight={900} sx={{ letterSpacing: '-0.02em', mt: 0.25 }}>
              Appointments
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
              Book a slot, confirm, and check the patient in to an OPD token when they arrive.
            </Typography>
          </Box>
          <Stack direction="row" gap={1} alignItems="center" flexWrap="wrap">
            <ToggleButtonGroup exclusive size="small" value={view} onChange={(_, v) => v && setView(v)} sx={{ '& .MuiToggleButton-root': { textTransform: 'none', fontWeight: 700, px: 1.75, borderRadius: 2 } }}>
              <ToggleButton value="day">By day</ToggleButton>
              <ToggleButton value="upcoming">All upcoming</ToggleButton>
            </ToggleButtonGroup>
            {view === 'day' && (
              <>
                <IconButton onClick={() => setDate(addDays(date, -7))} aria-label="Previous week" sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 2 }}>
                  <ChevronLeftIcon />
                </IconButton>
                <TextField type="date" size="small" value={date} onChange={(e) => setDate(e.target.value || today)} sx={{ width: 168 }} />
                <IconButton onClick={() => setDate(addDays(date, 7))} aria-label="Next week" sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 2 }}>
                  <ChevronRightIcon />
                </IconButton>
                {date !== today && (
                  <Button onClick={() => setDate(today)} sx={{ borderRadius: 2 }}>
                    Today
                  </Button>
                )}
              </>
            )}
            {user.role !== 'doctor' && (
              <Button variant="contained" startIcon={<AddOutlinedIcon />} sx={{ borderRadius: 2, fontWeight: 700, px: 2.25, py: 1 }} onClick={() => setBooking({ doctorId: slotsDoctor ?? undefined, date })}>
                Book
              </Button>
            )}
          </Stack>
        </Box>

        {/* Week strip */}
        {view === 'day' && (
          <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 1 }}>
            {week.map((d) => {
              const count = all.filter((a) => a.date === d && a.status !== 'cancelled').length;
              const active = d === date;
              return (
                <Paper
                  key={d}
                  elevation={0}
                  onClick={() => setDate(d)}
                  sx={{
                    p: 1.25,
                    textAlign: 'center',
                    cursor: 'pointer',
                    borderRadius: '16px',
                    border: '1px solid',
                    borderColor: active ? 'primary.main' : 'divider',
                    bgcolor: active ? 'primary.main' : d === today ? alpha(theme.palette.primary.main, 0.06) : 'background.paper',
                    color: active ? 'primary.contrastText' : 'text.primary',
                    transition: 'all .15s',
                  }}
                >
                  <Typography variant="caption" fontWeight={700} sx={{ opacity: 0.8 }}>
                    {dayLabel(d, { weekday: 'short' })}
                  </Typography>
                  <Typography fontWeight={900} fontSize={20} lineHeight={1.2}>
                    {dayLabel(d, { day: 'numeric' })}
                  </Typography>
                  <Typography variant="caption" fontWeight={700} sx={{ opacity: count ? 1 : 0.5 }}>
                    {count ? `${count} booked` : '—'}
                  </Typography>
                </Paper>
              );
            })}
          </Box>
        )}

        {user.role !== 'doctor' && doctors.length > 0 && (
          <Paper elevation={0} sx={{ ...softCard, p: '4px', pl: '16px', borderRadius: 999, overflow: 'hidden' }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25 }}>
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

        {view === 'upcoming' && (
          <Paper elevation={0} sx={{ p: 2.25, ...softCard }}>
            <Typography fontWeight={800} fontSize={16}>
              All upcoming appointments
            </Typography>
            <Typography variant="caption" color="text.secondary">
              {upcoming.length} booked from today on{upcomingDays.length ? ` · ${upcomingDays.length} day${upcomingDays.length === 1 ? '' : 's'}` : ''}. Click a day to open it.
            </Typography>
            {upcomingQuery.isError && <Alert severity="error" sx={{ mt: 1.5 }}>{errorMessage(upcomingQuery.error)}</Alert>}
            {upcomingQuery.isLoading ? (
              <ListCardsSkeleton count={4} />
            ) : upcoming.length === 0 ? (
              <Box sx={{ py: 5, textAlign: 'center' }}>
                <Typography fontWeight={700}>No upcoming appointments</Typography>
                <Typography variant="body2" color="text.secondary">
                  Use Book to add one.
                </Typography>
              </Box>
            ) : (
              <Stack spacing={2} sx={{ mt: 1.75 }}>
                {upcomingDays.map((d) => (
                  <Box key={d}>
                    <Button onClick={() => openDay(d)} sx={{ px: 0.5, mb: 0.75, fontWeight: 800, textTransform: 'none', fontSize: 14 }}>
                      {d === today ? 'Today · ' : d === addDays(today, 1) ? 'Tomorrow · ' : ''}
                      {dayLabel(d, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
                    </Button>
                    <Stack spacing={1}>{upcoming.filter((a) => a.date === d).map((a) => renderRow(a))}</Stack>
                  </Box>
                ))}
              </Stack>
            )}
          </Paper>
        )}

        {view === 'day' && (
          <Box sx={{ display: 'grid', gap: 2.5, gridTemplateColumns: { xs: '1fr', lg: slotsDoctor ? 'minmax(0, 1fr) 320px' : '1fr' }, alignItems: 'start' }}>
            {/* Day list */}
            <Paper elevation={0} sx={{ p: 2.25, ...softCard }}>
              <Typography fontWeight={800} fontSize={16}>
                {dayLabel(date, { weekday: 'long', day: 'numeric', month: 'long' })}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {dayRows.length} appointment{dayRows.length === 1 ? '' : 's'}
              </Typography>
              {weekQuery.isError && <Alert severity="error" sx={{ mt: 1.5 }}>{errorMessage(weekQuery.error)}</Alert>}
              {weekQuery.isLoading ? (
                <ListCardsSkeleton count={4} />
              ) : dayRows.length === 0 ? (
                <Box sx={{ py: 5, textAlign: 'center' }}>
                  <Box sx={{ width: 64, height: 64, borderRadius: '18px', mx: 'auto', mb: 1.5, display: 'grid', placeItems: 'center', bgcolor: alpha(theme.palette.primary.main, 0.08), color: 'primary.main' }}>
                    <CalendarMonthOutlinedIcon sx={{ fontSize: 30 }} />
                  </Box>
                  <Typography fontWeight={700}>No appointments</Typography>
                  <Typography variant="body2" color="text.secondary">
                    {slotsDoctor ? 'Pick a free slot on the right to book.' : 'Use Book to add one.'}
                  </Typography>
                </Box>
              ) : (
                <Stack spacing={1} sx={{ mt: 1.75 }}>
                  {dayRows.map((a) => renderRow(a))}
                </Stack>
              )}
            </Paper>

            {/* Slots of the selected doctor */}
            {slotsDoctor && (
              <Paper elevation={0} sx={{ p: 2.25, ...softCard }}>
                <Typography fontWeight={800} fontSize={15}>
                  {doctors.find((d) => d._id === slotsDoctor)?.name} · slots
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  Tap a free slot to book
                </Typography>
                {slots.data && !slots.data.sits ? (
                  <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>
                    Does not sit on this day.
                  </Typography>
                ) : (
                  <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 0.75, mt: 1.5, maxHeight: 520, overflowY: 'auto' }}>
                    {(slots.data?.slots ?? []).map((s) => (
                      <Tooltip key={s.time} title={s.patient ?? (s.past ? 'Passed' : 'Free')}>
                        <span>
                          <Button
                            fullWidth
                            size="small"
                            disabled={!s.free || s.past || user.role === 'doctor'}
                            variant={s.free ? 'outlined' : 'contained'}
                            onClick={() => setBooking({ doctorId: slotsDoctor, date, time: s.time })}
                            sx={{ borderRadius: 1.5, fontWeight: 700, minWidth: 0 }}
                          >
                            {s.time}
                          </Button>
                        </span>
                      </Tooltip>
                    ))}
                  </Box>
                )}
              </Paper>
            )}
          </Box>
        )}
      </Stack>

      {booking && <BookAppointmentDialog initial={booking} onClose={() => setBooking(null)} onSaved={(d) => view === 'day' && setDate(d)} />}
      {moving && <BookAppointmentDialog appointment={moving} onClose={() => setMoving(null)} onSaved={(d) => view === 'day' && setDate(d)} />}

      {cancelling && (
        <Dialog open onClose={() => setCancelling(null)} fullWidth maxWidth="xs" PaperProps={dialogPaperProps}>
          <FormDialogTitle title="Cancel appointment" subtitle={`${cancelling.patientSnapshot.name} · ${cancelling.date} ${cancelling.time}`} />
          <DialogContent sx={dialogContentSx}>
            <TextField fullWidth autoFocus label="Reason" value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} sx={{ mt: 1 }} />
          </DialogContent>
          <DialogActions sx={dialogActionsSx}>
            <Button onClick={() => setCancelling(null)} sx={dialogCancelBtnSx}>
              Back
            </Button>
            <SubmitButton
              color="error"
              loading={status.isPending}
              disabled={cancelReason.trim().length < 3}
              onClick={() =>
                status.mutate({ id: cancelling._id, body: { status: 'cancelled', reason: cancelReason } }, { onSuccess: () => setCancelling(null) })
              }
            >
              Cancel appointment
            </SubmitButton>
          </DialogActions>
        </Dialog>
      )}

      {checkingIn && (
        <IssueTokenDialog
          title={`Check in · ${checkingIn.appt.time} appointment`}
          initialPatient={checkingIn.patient}
          initialDoctorId={String(checkingIn.appt.doctorId)}
          initialType="appointment"
          onClose={() => setCheckingIn(null)}
          onIssued={(token: TokenView) => {
            status.mutate({ id: checkingIn.appt._id, body: { status: 'checked_in', tokenId: token._id } });
            setCheckingIn(null);
            showAppToast({ type: 'success', message: `Checked in · token #${padToken(token.tokenNumber)}` });
            if (business) printHtml(tokenReceiptHtml(token, business, user.name));
          }}
        />
      )}
    </>
  );
}
