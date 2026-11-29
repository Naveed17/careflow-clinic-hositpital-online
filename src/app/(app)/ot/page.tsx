'use client';

import AddOutlinedIcon from '@mui/icons-material/AddOutlined';
import CheckCircleOutlinedIcon from '@mui/icons-material/CheckCircleOutlined';
import CloseOutlinedIcon from '@mui/icons-material/CloseOutlined';
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  IconButton,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import { FormDialogTitle, SubmitButton, dialogActionsSx, dialogCancelBtnSx, dialogContentSx, dialogPaperProps } from '@/components/DialogUI';
import { TableBody, TableCell, TableHead, TablePageShell, TableRow, actionBtnSx, tableSx } from '@/components/TableUI';
import { TableRowsSkeleton } from '@/components/LoadingUI';
import { useSession } from '@/app/_providers/SessionContext';
import { api, errorMessage } from '@/lib/api-client';
import type { TokenView } from '@/lib/client-types';
import { formatRs } from '@/lib/money';
import { padToken } from '@/lib/opd';
import { TEAM_ROLE_LABEL, UNIT_LABEL } from '@/lib/procedures';
import { formatPkDateTime, pkDate } from '@/lib/tz';
import type { ProcedureView } from '@/features/ipd/types';
import { BookProcedureDialog, CompleteProcedureDialog } from '@/features/procedures/ProcedureDialogs';

const UNITS = ['', 'ot', 'minor_ot', 'cath_lab', 'derm'] as const;
const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const timeOf = (iso: string) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Karachi' });

/** Pick one of today's OPD tokens for a Minor OT / Derm / day case. */
function TokenPicker({ onPick, onClose }: { onPick: (t: TokenView) => void; onClose: () => void }) {
  const today = pkDate();
  const { data = [], isLoading } = useQuery({ queryKey: ['tokens', today], queryFn: () => api<TokenView[]>(`/api/tokens?date=${today}`) });
  const [pick, setPick] = useState<TokenView | null>(null);
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm" PaperProps={dialogPaperProps}>
      <FormDialogTitle title="Procedure from an OPD token" subtitle="Minor OT, Derm or a day case: the charge goes on this token's bill." />
      <DialogContent sx={dialogContentSx}>
        <Autocomplete
          sx={{ pt: 1 }}
          loading={isLoading}
          options={data.filter((t) => t.status !== 'cancelled')}
          getOptionLabel={(t) => `#${padToken(t.tokenNumber)} · ${t.patientSnapshot.name} (MR ${t.patientSnapshot.mrNumber})${t.doctor ? ` · ${t.doctor.name}` : ''}`}
          value={pick}
          onChange={(_, v) => setPick(v)}
          renderInput={(p) => <TextField {...p} label="Today's token" autoFocus />}
        />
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
              const items = rows.filter((r) => (r.roomName ?? '—') === room && pkDate(new Date(r.scheduledAt)) === d);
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

/** OT, Minor OT, Cath Lab and Derm schedule (handover 6.10, phase 8). */
export default function OtPage() {
  const qc = useQueryClient();
  const user = useSession();
  const today = pkDate();
  const [view, setView] = useState<'list' | 'week'>('list');
  const [unit, setUnit] = useState<(typeof UNITS)[number]>('');
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const range = view === 'week' ? { from, to: addDays(from, 6) } : { from, to };
  const [complete, setComplete] = useState<ProcedureView | null>(null);
  const [cancel, setCancel] = useState<ProcedureView | null>(null);
  const [reason, setReason] = useState('');
  const [picking, setPicking] = useState(false);
  const [bookToken, setBookToken] = useState<TokenView | null>(null);
  const { data = [], isLoading, isFetching, isError, error } = useQuery({
    queryKey: ['ot', range.from, range.to, unit],
    queryFn: () => api<ProcedureView[]>(`/api/ot?from=${range.from}&to=${range.to}${unit ? `&unit=${unit}` : ''}`),
    refetchInterval: 60_000,
  });
  const cancelM = useMutation({
    mutationFn: () => api(`/api/ot/${cancel!._id}`, { body: { status: 'cancelled', reason } }),
    onSuccess: () => {
      setCancel(null);
      void qc.invalidateQueries({ queryKey: ['ot'] });
    },
  });

  return (
    <>
      <TablePageShell
        title="OT & procedures"
        subtitle="Book OT from the admission; Minor OT / Derm from an OPD token. Completed bills the surgeon, the team and implants."
        fetching={isFetching && !isLoading}
        action={
          user.modules.includes('tokens') && (
            <Button variant="contained" startIcon={<AddOutlinedIcon />} onClick={() => setPicking(true)}>
              From OPD token
            </Button>
          )
        }
        toolbar={
          <Stack direction="row" spacing={1.5} alignItems="center" flexWrap="wrap" useFlexGap>
            <ToggleButtonGroup exclusive size="small" value={view} onChange={(_, v) => v && setView(v)}>
              <ToggleButton value="list">List</ToggleButton>
              <ToggleButton value="week">Week</ToggleButton>
            </ToggleButtonGroup>
            <TextField size="small" type="date" label={view === 'week' ? 'Week from' : 'From'} value={from} onChange={(e) => setFrom(e.target.value || today)} slotProps={{ inputLabel: { shrink: true } }} />
            {view === 'list' && <TextField size="small" type="date" label="To" value={to} onChange={(e) => setTo(e.target.value || today)} slotProps={{ inputLabel: { shrink: true } }} />}
            {UNITS.map((u) => (
              <Chip key={u || 'all'} label={u ? UNIT_LABEL[u] : 'All'} color={unit === u ? 'primary' : 'default'} onClick={() => setUnit(u)} />
            ))}
          </Stack>
        }
        error={isError ? <Alert severity="error" sx={{ m: 2 }}>{errorMessage(error)}</Alert> : null}
      >
        {view === 'week' ? (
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
              {isLoading ? (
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
                      <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                        {p.admissionLabel}
                      </Typography>
                    </TableCell>
                    <TableCell sx={{ fontWeight: 600 }}>
                      {p.name}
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
                          <Tooltip title="Completed (bills it)">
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
      {cancel && (
        <Dialog open onClose={() => setCancel(null)} fullWidth maxWidth="xs" PaperProps={dialogPaperProps}>
          <FormDialogTitle title="Cancel booking" subtitle={`${cancel.name} · ${cancel.patientName}`} />
          <DialogContent sx={dialogContentSx}>
            {cancelM.isError && <Alert severity="error" sx={{ mb: 1.5 }}>{errorMessage(cancelM.error)}</Alert>}
            <Box sx={{ pt: 1 }}>
              <TextField fullWidth autoFocus label="Reason" value={reason} onChange={(e) => setReason(e.target.value)} />
            </Box>
          </DialogContent>
          <DialogActions sx={dialogActionsSx}>
            <Button onClick={() => setCancel(null)} sx={dialogCancelBtnSx}>
              Back
            </Button>
            <SubmitButton color="error" loading={cancelM.isPending} disabled={reason.trim().length < 3} onClick={() => cancelM.mutate()}>
              Cancel booking
            </SubmitButton>
          </DialogActions>
        </Dialog>
      )}
      {picking && <TokenPicker onClose={() => setPicking(false)} onPick={(t) => (setPicking(false), setBookToken(t))} />}
      {bookToken && <BookProcedureDialog target={{ tokenId: bookToken._id }} title={`Procedure for ${bookToken.patientSnapshot.name} (token #${padToken(bookToken.tokenNumber)})`} onClose={() => setBookToken(null)} />}
    </>
  );
}
