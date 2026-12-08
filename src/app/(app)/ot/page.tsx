'use client';

import AddOutlinedIcon from '@mui/icons-material/AddOutlined';
import CheckCircleOutlinedIcon from '@mui/icons-material/CheckCircleOutlined';
import CloseOutlinedIcon from '@mui/icons-material/CloseOutlined';
import EventAvailableOutlinedIcon from '@mui/icons-material/EventAvailableOutlined';
import EventRepeatOutlinedIcon from '@mui/icons-material/EventRepeatOutlined';
import HotelOutlinedIcon from '@mui/icons-material/HotelOutlined';
import SearchOutlinedIcon from '@mui/icons-material/SearchOutlined';
import {
  Alert,
  Badge,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  IconButton,
  InputAdornment,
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
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { FormDialogTitle, SubmitButton, dialogActionsSx, dialogCancelBtnSx, dialogContentSx, dialogPaperProps } from '@/components/DialogUI';
import { TableBody, TableCell, TableHead, TablePageShell, TableRow, actionBtnSx, tableSx } from '@/components/TableUI';
import { TableRowsSkeleton } from '@/components/LoadingUI';
import { useSession } from '@/app/_providers/SessionContext';
import { api, errorMessage } from '@/lib/api-client';
import type { PatientView } from '@/lib/client-types';
import { formatRs } from '@/lib/money';
import { TEAM_ROLE_LABEL, UNIT_LABEL } from '@/lib/procedures';
import { formatPkDateTime, pkDate } from '@/lib/tz';
import type { ProcedureView } from '@/features/ipd/types';
import { AdmitDialog } from '@/features/ipd/AdmitDialogs';
import { PatientPicker } from '@/features/patients/PatientPicker';
import { BookProcedureDialog, CompleteProcedureDialog, RescheduleDialog, useBillTargets } from '@/features/procedures/ProcedureDialogs';

const UNITS = ['', 'ot', 'minor_ot', 'cath_lab', 'derm'] as const;
const AWAITING = 'Awaiting admission';
const URGENCY_COLOR = { emergency: 'error', urgent: 'warning', elective: 'default' } as const;
const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const timeOf = (iso: string) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Karachi' });
const matches = (p: ProcedureView, q: string) => !q || [p.patientName, p.name, p.surgeonName, p.admissionLabel, p.request?.doctorName].some((x) => x?.toLowerCase().includes(q));
const awaitingAdmission = (p: ProcedureView) => p.status === 'booked' && !p.admissionId && !p.tokenId;

/** Search any patient by name, phone, MR or CNIC, then book (bill to admission / token / admit later). */
function PatientSearchDialog({ onPick, onClose }: { onPick: (p: PatientView) => void; onClose: () => void }) {
  const [pick, setPick] = useState<PatientView | null>(null);
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm" PaperProps={dialogPaperProps}>
      <FormDialogTitle title="Book OT / procedure" subtitle="Find the patient by name, phone, MR number or CNIC. Next, choose what to bill to: their admission, an OPD token, or book before admission." />
      <DialogContent sx={dialogContentSx}>
        <Box sx={{ pt: 1 }}>
          <PatientPicker value={pick} onChange={setPick} autoFocus />
        </Box>
      </DialogContent>
      <DialogActions sx={dialogActionsSx}>
        <Button onClick={onClose} sx={dialogCancelBtnSx}>
          Cancel
        </Button>
        <SubmitButton disabled={!pick} onClick={() => pick && onPick(pick)}>
          Next
        </SubmitButton>
      </DialogActions>
    </Dialog>
  );
}

/** "Admit for surgery": opens the admit form with the patient, surgeon and procedure filled in. */
function AdmitForSurgery({ p, onClose }: { p: ProcedureView; onClose: () => void }) {
  const router = useRouter();
  const { data, isError, error } = useBillTargets(p.patientId);
  if (isError) {
    return (
      <Dialog open onClose={onClose} fullWidth maxWidth="xs" PaperProps={dialogPaperProps}>
        <DialogContent>
          <Alert severity="error">{errorMessage(error)}</Alert>
        </DialogContent>
      </Dialog>
    );
  }
  if (!data) return null;
  if (data.admission) {
    return (
      <Dialog open onClose={onClose} fullWidth maxWidth="xs" PaperProps={dialogPaperProps}>
        <FormDialogTitle title="Already admitted" subtitle={`${p.patientName} · ${data.admission.label}`} />
        <DialogContent sx={dialogContentSx}>
          <Typography variant="body2">This case bills to that admission automatically when it is marked completed.</Typography>
        </DialogContent>
        <DialogActions sx={dialogActionsSx}>
          <Button onClick={onClose} sx={dialogCancelBtnSx}>
            Close
          </Button>
          <Button variant="contained" component={Link} href={`/admissions/${data.admission._id}`}>
            Open admission
          </Button>
        </DialogActions>
      </Dialog>
    );
  }
  return <AdmitDialog initialPatient={data.patient} initialDoctorId={p.surgeonId} initialComplaint={`For ${p.name}`} onClose={onClose} onDone={(a) => router.push(`/admissions/${a._id}?print=slip`)} />;
}

function WeekCalendar({ from, rows }: { from: string; rows: ProcedureView[] }) {
  const theme = useTheme();
  const days = Array.from({ length: 7 }, (_, i) => addDays(from, i));
  const rooms = [...new Set(rows.map((r) => r.roomName ?? '—'))].sort();
  const color = (s: string) => (s === 'completed' ? theme.palette.success.main : s === 'cancelled' ? theme.palette.grey[500] : theme.palette.info.main);
  if (rows.length === 0) return <Typography color="text.secondary">Nothing booked this week.</Typography>;
  return (
    <Box sx={{ overflowX: 'auto' }}>
      <Box sx={{ display: 'grid', gridTemplateColumns: `120px repeat(7, minmax(130px, 1fr))`, gap: 0.5, minWidth: 1050 }}>
        <Box />
        {days.map((d) => (
          <Typography key={d} variant="caption" fontWeight={800} sx={{ textAlign: 'center', py: 0.5, color: d === pkDate() ? 'primary.main' : 'text.secondary' }}>
            {new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })}
          </Typography>
        ))}
        {rooms.map((room) => (
          <Box key={room} sx={{ display: 'contents' }}>
            <Typography fontWeight={800} fontSize={13} sx={{ py: 1 }}>
              {room}
            </Typography>
            {days.map((d) => {
              const items = rows.filter((r) => (r.roomName ?? '—') === room && r.scheduledAt && pkDate(new Date(r.scheduledAt)) === d);
              return (
                <Stack key={d} spacing={0.5} sx={{ minHeight: 48, p: 0.5, borderRadius: 2, bgcolor: alpha(theme.palette.text.primary, 0.03) }}>
                  {items.map((p) => (
                    <Box key={p._id} sx={{ px: 1, py: 0.5, borderRadius: 1.5, borderLeft: '3px solid', borderColor: color(p.status), bgcolor: alpha(color(p.status), 0.1), opacity: p.status === 'cancelled' ? 0.6 : 1 }}>
                      <Typography fontSize={11.5} fontWeight={800}>
                        {timeOf(p.scheduledAt)} · {p.durationMin}m
                      </Typography>
                      <Typography fontSize={12} fontWeight={700} noWrap>
                        {p.name}
                      </Typography>
                      <Typography fontSize={11} color="text.secondary" noWrap>
                        {p.patientName} · {p.surgeonName}
                      </Typography>
                    </Box>
                  ))}
                </Stack>
              );
            })}
          </Box>
        ))}
      </Box>
    </Box>
  );
}

/** OT, Minor OT, Cath Lab and Derm: doctors' requests → schedule → completed (handover 6.10, phase 8). */
export default function OtPage() {
  const qc = useQueryClient();
  const user = useSession();
  const today = pkDate();
  const [tab, setTab] = useState<'schedule' | 'requests'>('schedule');
  const [view, setView] = useState<'list' | 'week'>('list');
  const [unit, setUnit] = useState<(typeof UNITS)[number]>('');
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [search, setSearch] = useState('');
  const range = view === 'week' ? { from, to: addDays(from, 6) } : { from, to };
  const [complete, setComplete] = useState<ProcedureView | null>(null);
  const [cancel, setCancel] = useState<ProcedureView | null>(null);
  const [move, setMove] = useState<ProcedureView | null>(null);
  const [admitFor, setAdmitFor] = useState<ProcedureView | null>(null);
  const [scheduleReq, setScheduleReq] = useState<ProcedureView | null>(null);
  const [reason, setReason] = useState('');
  const [picking, setPicking] = useState(false);
  const [bookPatient, setBookPatient] = useState<PatientView | null>(null);
  const q = search.trim().toLowerCase();
  const schedule = useQuery({
    queryKey: ['ot', range.from, range.to, unit],
    queryFn: () => api<ProcedureView[]>(`/api/ot?from=${range.from}&to=${range.to}${unit ? `&unit=${unit}` : ''}`),
    refetchInterval: 60_000,
  });
  const requests = useQuery({ queryKey: ['ot', 'requests'], queryFn: () => api<ProcedureView[]>('/api/ot?view=requests'), refetchInterval: 60_000 });
  const cancelM = useMutation({
    mutationFn: () => api(`/api/ot/${cancel!._id}`, { body: { status: 'cancelled', reason } }),
    onSuccess: () => {
      setCancel(null);
      void qc.invalidateQueries({ queryKey: ['ot'] });
    },
  });
  const active = tab === 'schedule' ? schedule : requests;
  const data = (tab === 'schedule' ? (schedule.data ?? []) : (requests.data ?? []).filter((r) => !unit || r.unit === unit)).filter((p) => matches(p, q));
  const canAdmit = user.modules.includes('admissions');

  return (
    <>
      <TablePageShell
        title="OT & procedures"
        subtitle="Doctors advise from the consultation → OT schedules it under Requests. Book any patient, before or after admission. Completed bills the surgeon, the team and implants."
        fetching={active.isFetching && !active.isLoading}
        action={
          <Button variant="contained" startIcon={<AddOutlinedIcon />} onClick={() => setPicking(true)}>
            Book patient
          </Button>
        }
        toolbar={
          <Stack spacing={1.5}>
            <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ minHeight: 36, '& .MuiTab-root': { minHeight: 36, fontWeight: 700 } }}>
              <Tab value="schedule" label="Schedule" />
              <Tab
                value="requests"
                label={
                  <Badge color="error" badgeContent={requests.data?.length ?? 0} max={99} sx={{ '& .MuiBadge-badge': { right: -14 } }}>
                    Requests
                  </Badge>
                }
              />
            </Tabs>
            <Stack direction="row" spacing={1.5} alignItems="center" flexWrap="wrap" useFlexGap>
              <TextField
                size="small"
                placeholder="Search patient, procedure, surgeon"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                sx={{ minWidth: 240 }}
                slotProps={{ input: { startAdornment: <InputAdornment position="start"><SearchOutlinedIcon fontSize="small" /></InputAdornment> } }}
              />
              {tab === 'schedule' && (
                <>
                  <ToggleButtonGroup exclusive size="small" value={view} onChange={(_, v) => v && setView(v)}>
                    <ToggleButton value="list">List</ToggleButton>
                    <ToggleButton value="week">Week</ToggleButton>
                  </ToggleButtonGroup>
                  <TextField size="small" type="date" label={view === 'week' ? 'Week from' : 'From'} value={from} onChange={(e) => setFrom(e.target.value || today)} slotProps={{ inputLabel: { shrink: true } }} />
                  {view === 'list' && <TextField size="small" type="date" label="To" value={to} onChange={(e) => setTo(e.target.value || today)} slotProps={{ inputLabel: { shrink: true } }} />}
                </>
              )}
              {UNITS.map((u) => (
                <Chip key={u || 'all'} label={u ? UNIT_LABEL[u] : 'All'} color={unit === u ? 'primary' : 'default'} onClick={() => setUnit(u)} />
              ))}
            </Stack>
          </Stack>
        }
        error={active.isError ? <Alert severity="error" sx={{ m: 2 }}>{errorMessage(active.error)}</Alert> : null}
      >
        {tab === 'requests' ? (
          <>
            <TableHead sx={tableSx.head}>
              <TableRow>
                <TableCell>Advised</TableCell>
                <TableCell>Patient</TableCell>
                <TableCell>Procedure</TableCell>
                <TableCell>Urgency</TableCell>
                <TableCell>Preferred</TableCell>
                <TableCell align="right">Estimate</TableCell>
                <TableCell align="right" />
              </TableRow>
            </TableHead>
            <TableBody>
              {requests.isLoading ? (
                <TableRowsSkeleton cols={7} rows={4} />
              ) : data.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} align="center" sx={{ py: 5, color: 'text.secondary' }}>
                    No pending requests. Doctors advise surgery from the consultation screen.
                  </TableCell>
                </TableRow>
              ) : (
                data.map((p) => (
                  <TableRow key={p._id} sx={tableSx.row}>
                    <TableCell sx={{ whiteSpace: 'nowrap' }}>
                      {p.request?.at ? formatPkDateTime(p.request.at) : p.createdAt ? formatPkDateTime(p.createdAt) : ''}
                      <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                        {p.request?.doctorName ?? p.surgeonName}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      <Typography fontWeight={700} fontSize={14}>
                        {p.patientName}
                      </Typography>
                      <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                        {p.admissionLabel}
                      </Typography>
                    </TableCell>
                    <TableCell sx={{ fontWeight: 600 }}>
                      {p.name}
                      <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                        {UNIT_LABEL[p.unit ?? 'ot']} · {p.request?.stay === 'day_case' ? 'Day case' : 'Needs admission'}
                        {p.request?.notes ? ` · ${p.request.notes}` : ''}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      <Chip size="small" label={p.request?.urgency ?? 'elective'} color={URGENCY_COLOR[p.request?.urgency ?? 'elective']} />
                    </TableCell>
                    <TableCell sx={{ whiteSpace: 'nowrap', color: p.request?.preferredDate && p.request.preferredDate < today ? 'error.main' : undefined }}>
                      {p.request?.preferredDate ?? 'Any'}
                    </TableCell>
                    <TableCell align="right" sx={{ fontWeight: 700 }}>
                      {p.request?.estimate !== undefined ? formatRs(p.request.estimate) : '—'}
                    </TableCell>
                    <TableCell align="right">
                      <Stack direction="row" spacing={0.75} justifyContent="flex-end">
                        <Button size="small" variant="contained" startIcon={<EventAvailableOutlinedIcon />} onClick={() => setScheduleReq(p)} sx={{ borderRadius: 2, fontWeight: 700 }}>
                          Schedule
                        </Button>
                        <Tooltip title="Cancel request">
                          <IconButton size="small" sx={actionBtnSx} onClick={() => (setReason(''), setCancel(p))}>
                            <CloseOutlinedIcon fontSize="small" />
                          </IconButton>
                        </Tooltip>
                      </Stack>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </>
        ) : view === 'week' ? (
          <TableBody>
            <TableRow>
              <TableCell sx={{ p: 2 }}>
                <WeekCalendar from={from} rows={data} />
              </TableCell>
            </TableRow>
          </TableBody>
        ) : (
          <>
            <TableHead sx={tableSx.head}>
              <TableRow>
                <TableCell>Time</TableCell>
                <TableCell>Room</TableCell>
                <TableCell>Patient</TableCell>
                <TableCell>Procedure</TableCell>
                <TableCell>Team</TableCell>
                <TableCell align="right">Charge</TableCell>
                <TableCell>Status</TableCell>
                <TableCell align="right" />
              </TableRow>
            </TableHead>
            <TableBody>
              {schedule.isLoading ? (
                <TableRowsSkeleton cols={8} rows={4} />
              ) : data.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={8} align="center" sx={{ py: 5, color: 'text.secondary' }}>
                    Nothing booked for these dates.
                  </TableCell>
                </TableRow>
              ) : (
                data.map((p) => (
                  <TableRow key={p._id} sx={{ ...tableSx.row, opacity: p.status === 'cancelled' ? 0.55 : 1 }}>
                    <TableCell sx={{ whiteSpace: 'nowrap' }}>
                      {formatPkDateTime(p.scheduledAt)}
                      <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                        {p.durationMin} min{p.anaesthesia ? ` · ${p.anaesthesia}` : ''}
                        {(p.reschedules?.length ?? 0) > 0 ? ` · moved ×${p.reschedules!.length}` : ''}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      {p.roomName}
                      <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                        {UNIT_LABEL[p.unit ?? 'ot']}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      {p.admissionId ? (
                        <Typography component={Link} href={`/admissions/${p.admissionId}`} fontWeight={700} fontSize={14} sx={{ color: 'primary.main', textDecoration: 'none' }}>
                          {p.patientName}
                        </Typography>
                      ) : (
                        <Typography fontWeight={700} fontSize={14}>
                          {p.patientName}
                        </Typography>
                      )}
                      {awaitingAdmission(p) ? (
                        <Chip size="small" color="warning" variant="outlined" label={AWAITING} sx={{ mt: 0.25, height: 20, fontSize: 11 }} />
                      ) : (
                        <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                          {p.admissionLabel}
                        </Typography>
                      )}
                    </TableCell>
                    <TableCell sx={{ fontWeight: 600 }}>
                      {p.name}
                      {p.request?.doctorName && (
                        <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                          Advised by {p.request.doctorName}
                        </Typography>
                      )}
                      {(p.implants?.length ?? 0) > 0 && (
                        <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                          {p.implants!.map((i) => `${i.name}${i.serial ? ` S/N ${i.serial}` : ''}${i.lot ? ` Lot ${i.lot}` : ''}`).join('; ')}
                        </Typography>
                      )}
                    </TableCell>
                    <TableCell>
                      <Typography fontSize={13}>{p.surgeonName}</Typography>
                      {(p.team ?? []).map((t, i) => (
                        <Typography key={i} variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                          {TEAM_ROLE_LABEL[t.role ?? 'other']}: {t.name}
                          {t.fee ? ` (${formatRs(t.fee)})` : ''}
                        </Typography>
                      ))}
                    </TableCell>
                    <TableCell align="right" sx={{ fontWeight: 800 }}>
                      {formatRs(p.charge + (p.team ?? []).reduce((s, t) => s + (t.fee ?? 0), 0))}
                    </TableCell>
                    <TableCell>
                      <Chip size="small" label={p.status} color={p.status === 'completed' ? 'success' : p.status === 'cancelled' ? 'default' : 'info'} />
                      {p.cancelReason && (
                        <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                          {p.cancelReason}
                        </Typography>
                      )}
                    </TableCell>
                    <TableCell align="right">
                      {p.status === 'booked' && (
                        <Stack direction="row" spacing={0.75} justifyContent="flex-end">
                          {awaitingAdmission(p) && canAdmit && (
                            <Tooltip title="Admit for surgery">
                              <IconButton size="small" color="warning" sx={actionBtnSx} onClick={() => setAdmitFor(p)}>
                                <HotelOutlinedIcon fontSize="small" />
                              </IconButton>
                            </Tooltip>
                          )}
                          <Tooltip title="Reschedule">
                            <IconButton size="small" sx={actionBtnSx} onClick={() => setMove(p)}>
                              <EventRepeatOutlinedIcon fontSize="small" />
                            </IconButton>
                          </Tooltip>
                          <Tooltip title={awaitingAdmission(p) ? 'Completed (patient must be admitted first)' : 'Completed (bills it)'}>
                            <IconButton size="small" color="success" sx={actionBtnSx} onClick={() => setComplete(p)}>
                              <CheckCircleOutlinedIcon fontSize="small" />
                            </IconButton>
                          </Tooltip>
                          <Tooltip title="Cancel">
                            <IconButton size="small" sx={actionBtnSx} onClick={() => (setReason(''), setCancel(p))}>
                              <CloseOutlinedIcon fontSize="small" />
                            </IconButton>
                          </Tooltip>
                        </Stack>
                      )}
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </>
        )}
      </TablePageShell>
      {complete && <CompleteProcedureDialog p={complete} onClose={() => setComplete(null)} />}
      {move && <RescheduleDialog p={move} onClose={() => setMove(null)} />}
      {admitFor && <AdmitForSurgery p={admitFor} onClose={() => setAdmitFor(null)} />}
      {scheduleReq && <BookProcedureDialog target={{ request: scheduleReq }} title={`Schedule: ${scheduleReq.name} · ${scheduleReq.patientName}`} onClose={() => setScheduleReq(null)} />}
      {cancel && (
        <Dialog open onClose={() => setCancel(null)} fullWidth maxWidth="xs" PaperProps={dialogPaperProps}>
          <FormDialogTitle title={cancel.status === 'requested' ? 'Cancel request' : 'Cancel booking'} subtitle={`${cancel.name} · ${cancel.patientName}`} />
          <DialogContent sx={dialogContentSx}>
            {cancelM.isError && <Alert severity="error" sx={{ mb: 1.5 }}>{errorMessage(cancelM.error)}</Alert>}
            <Box sx={{ pt: 1 }}>
              <TextField fullWidth autoFocus label="Reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Patient declined, not fit, went elsewhere…" />
            </Box>
          </DialogContent>
          <DialogActions sx={dialogActionsSx}>
            <Button onClick={() => setCancel(null)} sx={dialogCancelBtnSx}>
              Back
            </Button>
            <SubmitButton color="error" loading={cancelM.isPending} disabled={reason.trim().length < 3} onClick={() => cancelM.mutate()}>
              {cancel.status === 'requested' ? 'Cancel request' : 'Cancel booking'}
            </SubmitButton>
          </DialogActions>
        </Dialog>
      )}
      {picking && <PatientSearchDialog onClose={() => setPicking(false)} onPick={(pt) => (setPicking(false), setBookPatient(pt))} />}
      {bookPatient && <BookProcedureDialog target={{ patientId: bookPatient._id }} title={`Book OT / procedure: ${bookPatient.name} (MR ${bookPatient.mrNumber})`} onClose={() => setBookPatient(null)} />}
    </>
  );
}
