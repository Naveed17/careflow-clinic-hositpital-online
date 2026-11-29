'use client';

import AddOutlinedIcon from '@mui/icons-material/AddOutlined';
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Checkbox,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  FormControlLabel,
  MenuItem,
  Paper,
  Stack,
  Tab,
  Tabs,
  TextField,
  Typography,
} from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { FormDialogTitle, SubmitButton, dialogActionsSx, dialogCancelBtnSx, dialogContentSx, dialogPaperProps } from '@/components/DialogUI';
import { ListCardsSkeleton } from '@/components/LoadingUI';
import { showAppToast } from '@/components/AppToast';
import { useDebounce } from '@/hooks/useDebounce';
import { api, errorMessage } from '@/lib/api-client';
import { formatRs, PAYMENT_METHOD_LABEL } from '@/lib/money';
import { WEEKDAYS } from '@/lib/procedures';
import { pkDate } from '@/lib/tz';

interface Chair {
  _id: string;
  name: string;
}
interface Schedule {
  _id: string;
  patientId: string;
  patientName?: string;
  mrNumber?: number;
  chairId: string;
  chairName?: string;
  days: number[];
  time: string;
  durationMin: number;
  payer: { type: 'cash' | 'govt_card'; cnic?: string };
  note?: string;
}
interface Session {
  _id: string;
  patientName?: string;
  mrNumber?: number;
  chairName?: string;
  date: string;
  time: string;
  status: 'scheduled' | 'done' | 'missed' | 'cancelled';
  preWeight?: number;
  postWeight?: number;
  preBp?: string;
  postBp?: string;
  ufVolumeMl?: number;
  dialyzerId?: string;
  dialyzerUse?: number;
  kit?: string;
  notes?: string;
  reason?: string;
  tokenLabel?: string;
  doneByName?: string;
  last: { dialyzerId?: string; dialyzerUse?: number; postWeight?: number; date: string } | null;
}
interface DayView {
  date: string;
  chairs: Chair[];
  schedules: Schedule[];
  sessions: Session[];
  sessionPrice: number | null;
}
type PatientHit = { _id: string; name: string; mrNumber: number; phone?: string };

function PatientSearch({ value, onChange }: { value: PatientHit | null; onChange: (p: PatientHit | null) => void }) {
  const [q, setQ] = useState('');
  const dq = useDebounce(q, 300);
  const { data = [] } = useQuery({ queryKey: ['patients', dq], queryFn: () => api<PatientHit[]>(`/api/patients?q=${encodeURIComponent(dq)}`), enabled: dq.trim().length >= 2 });
  return (
    <Autocomplete
      options={data}
      value={value}
      onChange={(_, v) => onChange(v)}
      onInputChange={(_, v) => setQ(v)}
      filterOptions={(x) => x}
      getOptionLabel={(p) => `${p.name} · MR ${p.mrNumber}${p.phone ? ` · ${p.phone}` : ''}`}
      isOptionEqualToValue={(a, b) => a._id === b._id}
      renderInput={(p) => <TextField {...p} label="Patient (name, MR or phone)" />}
    />
  );
}

function ScheduleDialog({ chairs, onClose }: { chairs: Chair[]; onClose: () => void }) {
  const qc = useQueryClient();
  const [patient, setPatient] = useState<PatientHit | null>(null);
  const [f, setF] = useState({ chairId: chairs[0]?._id ?? '', time: '08:00', duration: '240', payer: 'cash', note: '' });
  const [days, setDays] = useState<number[]>([1, 3, 5]);
  const save = useMutation({
    mutationFn: () => api('/api/dialysis/schedules', { body: { patientId: patient!._id, chairId: f.chairId, days, time: f.time, durationMin: Number(f.duration || 240), payer: { type: f.payer }, note: f.note || undefined } }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['dialysis'] });
      showAppToast({ type: 'success', message: 'Schedule saved' });
      onClose();
    },
  });
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm" PaperProps={dialogPaperProps}>
      <FormDialogTitle title="Dialysis schedule" subtitle="The patient's fixed slot; sessions appear on each of these days." />
      <DialogContent sx={dialogContentSx}>
        <Stack spacing={2} sx={{ pt: 0.5 }}>
          {save.isError && <Alert severity="error">{errorMessage(save.error)}</Alert>}
          <PatientSearch value={patient} onChange={setPatient} />
          <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: '1fr 1fr 1fr' }}>
            <TextField select label="Chair / machine" value={f.chairId} onChange={(e) => setF({ ...f, chairId: e.target.value })}>
              {chairs.map((c) => (
                <MenuItem key={c._id} value={c._id}>
                  {c.name}
                </MenuItem>
              ))}
            </TextField>
            <TextField label="Time" type="time" value={f.time} onChange={(e) => setF({ ...f, time: e.target.value })} slotProps={{ inputLabel: { shrink: true } }} />
            <TextField label="Minutes" type="number" value={f.duration} onChange={(e) => setF({ ...f, duration: e.target.value })} />
          </Box>
          <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap>
            {WEEKDAYS.map((d, i) => (
              <Chip key={d} label={d} color={days.includes(i) ? 'primary' : 'default'} variant={days.includes(i) ? 'filled' : 'outlined'} onClick={() => setDays(days.includes(i) ? days.filter((x) => x !== i) : [...days, i])} />
            ))}
          </Stack>
          <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: '1fr 2fr' }}>
            <TextField select label="Payer" value={f.payer} onChange={(e) => setF({ ...f, payer: e.target.value })}>
              <MenuItem value="cash">Cash</MenuItem>
              <MenuItem value="govt_card">Sehat Card</MenuItem>
            </TextField>
            <TextField label="Note" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
          </Box>
        </Stack>
      </DialogContent>
      <DialogActions sx={dialogActionsSx}>
        <Button onClick={onClose} sx={dialogCancelBtnSx}>
          Cancel
        </Button>
        <SubmitButton loading={save.isPending} disabled={!patient || !f.chairId || days.length === 0} onClick={() => save.mutate()}>
          Save
        </SubmitButton>
      </DialogActions>
    </Dialog>
  );
}

function CompleteDialog({ s, price, onClose }: { s: Session; price: number | null; onClose: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ preWeight: '', postWeight: '', preBp: '', postBp: '', uf: '', dialyzerId: s.last?.dialyzerId ?? '', kit: '', notes: '', method: 'cash' });
  const [fresh, setFresh] = useState(!s.last?.dialyzerId);
  const set = (k: keyof typeof f, v: string) => setF((x) => ({ ...x, [k]: v }));
  const save = useMutation({
    mutationFn: () =>
      api(`/api/dialysis/sessions/${s._id}/complete`, {
        body: {
          preWeight: Number(f.preWeight),
          postWeight: Number(f.postWeight),
          preBp: f.preBp,
          postBp: f.postBp,
          ufVolumeMl: f.uf ? Number(f.uf) : undefined,
          dialyzerId: f.dialyzerId,
          newDialyzer: fresh,
          kit: f.kit || undefined,
          notes: f.notes || undefined,
          payment: { method: f.method },
        },
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['dialysis'] });
      showAppToast({ type: 'success', message: 'Session done and billed' });
      onClose();
    },
  });
  const ok = Number(f.preWeight) > 0 && Number(f.postWeight) > 0 && f.preBp.length >= 3 && f.postBp.length >= 3 && f.dialyzerId.trim();
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm" PaperProps={dialogPaperProps}>
      <FormDialogTitle
        title={`Session done: ${s.patientName}`}
        subtitle={`${s.chairName} · ${s.time}${s.last ? ` · last ${s.last.date}: post-weight ${s.last.postWeight ?? '—'} kg, dialyzer ${s.last.dialyzerId ?? '—'} use ${s.last.dialyzerUse ?? '—'}` : ' · first session'}`}
      />
      <DialogContent sx={dialogContentSx}>
        <Stack spacing={2} sx={{ pt: 0.5 }}>
          {save.isError && <Alert severity="error">{errorMessage(save.error)}</Alert>}
          <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: '1fr 1fr' }}>
            <TextField label="Pre weight (kg)" type="number" value={f.preWeight} onChange={(e) => set('preWeight', e.target.value)} autoFocus />
            <TextField label="Post weight (kg)" type="number" value={f.postWeight} onChange={(e) => set('postWeight', e.target.value)} />
            <TextField label="Pre BP" value={f.preBp} onChange={(e) => set('preBp', e.target.value)} placeholder="150/90" />
            <TextField label="Post BP" value={f.postBp} onChange={(e) => set('postBp', e.target.value)} placeholder="130/80" />
            <TextField label="UF volume (ml)" type="number" value={f.uf} onChange={(e) => set('uf', e.target.value)} />
            <TextField label="Kit / consumables" value={f.kit} onChange={(e) => set('kit', e.target.value)} placeholder="AV set, fistula needles" />
          </Box>
          <Stack direction="row" spacing={2} alignItems="center">
            <TextField label="Dialyzer label" value={f.dialyzerId} onChange={(e) => set('dialyzerId', e.target.value)} sx={{ flex: 1 }} />
            <FormControlLabel control={<Checkbox checked={fresh} onChange={(e) => setFresh(e.target.checked)} />} label="New dialyzer" />
          </Stack>
          <TextField label="Notes" value={f.notes} onChange={(e) => set('notes', e.target.value)} />
          <TextField select label="Payment" value={f.method} onChange={(e) => set('method', e.target.value)} helperText={price === null ? 'Add a "Dialysis session" service with its price first (Doctors → Services).' : `Bill: ${formatRs(price)} as an OPD token (Sehat Card patients pay 0).`}>
            {(['cash', 'easypaisa', 'jazzcash', 'credit'] as const).map((m) => (
              <MenuItem key={m} value={m}>
                {PAYMENT_METHOD_LABEL[m]}
              </MenuItem>
            ))}
          </TextField>
        </Stack>
      </DialogContent>
      <DialogActions sx={dialogActionsSx}>
        <Button onClick={onClose} sx={dialogCancelBtnSx}>
          Back
        </Button>
        <SubmitButton loading={save.isPending} disabled={!ok || price === null} onClick={() => save.mutate()}>
          Done & bill
        </SubmitButton>
      </DialogActions>
    </Dialog>
  );
}

/** Dialysis unit (handover phase 8): fixed weekly slots, today's chairs, sessions with weights, BP and dialyzer reuse. */
export default function DialysisPage() {
  const theme = useTheme();
  const qc = useQueryClient();
  const today = pkDate();
  const [date, setDate] = useState(today);
  const [tab, setTab] = useState<'day' | 'schedules'>('day');
  const [complete, setComplete] = useState<Session | null>(null);
  const [skip, setSkip] = useState<{ s: Session; status: 'missed' | 'cancelled'; reason: string } | null>(null);
  const [adding, setAdding] = useState(false);
  const { data, isLoading, isError, error } = useQuery({ queryKey: ['dialysis', date], queryFn: () => api<DayView>(`/api/dialysis?date=${date}`), refetchInterval: 60_000 });
  const skipM = useMutation({
    mutationFn: () => api(`/api/dialysis/sessions/${skip!.s._id}/skip`, { body: { status: skip!.status, reason: skip!.reason } }),
    onSuccess: () => (setSkip(null), void qc.invalidateQueries({ queryKey: ['dialysis'] })),
  });
  const stop = useMutation({ mutationFn: (id: string) => api(`/api/dialysis/schedules/${id}/stop`, { body: {} }), onSuccess: () => void qc.invalidateQueries({ queryKey: ['dialysis'] }) });
  const sessions = data?.sessions ?? [];
  const STATUS_COLOR = { scheduled: 'info', done: 'success', missed: 'error', cancelled: 'default' } as const;
  return (
    <Stack spacing={2.5} sx={{ pb: 2 }}>
      <Box sx={{ display: 'flex', alignItems: { sm: 'flex-end' }, flexDirection: { xs: 'column', sm: 'row' }, gap: 2, justifyContent: 'space-between' }}>
        <Box>
          <Typography variant="body2" color="text.secondary" fontWeight={600}>
            {sessions.filter((s) => s.status === 'done').length} done · {sessions.filter((s) => s.status === 'scheduled').length} waiting · {data?.chairs.length ?? 0} chairs
          </Typography>
          <Typography variant="h4" fontWeight={900} sx={{ letterSpacing: '-0.02em', mt: 0.25 }}>
            Dialysis
          </Typography>
        </Box>
        <Stack direction="row" spacing={1.5} alignItems="center">
          <TextField size="small" type="date" label="Day" value={date} onChange={(e) => setDate(e.target.value || today)} slotProps={{ inputLabel: { shrink: true } }} />
          <Button variant="contained" startIcon={<AddOutlinedIcon />} disabled={!data?.chairs.length} onClick={() => setAdding(true)}>
            Schedule
          </Button>
        </Stack>
      </Box>
      {isError && <Alert severity="error">{errorMessage(error)}</Alert>}
      {data && data.chairs.length === 0 && <Alert severity="info">No dialysis chairs yet. Add rooms with unit “Dialysis” in Bed Board → setup.</Alert>}
      {data && data.sessionPrice === null && <Alert severity="warning">Add a service named “Dialysis session” with its price (Doctors → Services) so sessions can be billed.</Alert>}
      <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ minHeight: 0, alignSelf: 'flex-start', bgcolor: alpha(theme.palette.text.primary, 0.05), borderRadius: 99, p: '4px', '& .MuiTabs-indicator': { height: '100%', borderRadius: 99, bgcolor: 'background.paper', boxShadow: theme.shadows[2], zIndex: 0 }, '& .MuiTab-root': { zIndex: 1, minHeight: 0, py: 0.85, px: 2.2, borderRadius: 99, textTransform: 'none', fontWeight: 600 } }}>
        <Tab value="day" disableRipple label={`Sessions (${sessions.length})`} />
        <Tab value="schedules" disableRipple label={`Schedules (${data?.schedules.length ?? 0})`} />
      </Tabs>
      {isLoading ? (
        <ListCardsSkeleton count={3} />
      ) : tab === 'day' ? (
        sessions.length === 0 ? (
          <Paper elevation={0} sx={{ p: 5, textAlign: 'center', borderRadius: '20px', border: '1px dashed', borderColor: 'divider' }}>
            <Typography color="text.secondary">No sessions on this day.</Typography>
          </Paper>
        ) : (
          <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', md: '1fr 1fr', xl: '1fr 1fr 1fr' } }}>
            {sessions.map((s) => (
              <Paper key={s._id} elevation={0} sx={{ p: 2, borderRadius: '20px', border: '1.5px solid', borderColor: s.status === 'scheduled' ? 'info.main' : 'divider' }}>
                <Stack direction="row" justifyContent="space-between">
                  <Box>
                    <Typography fontWeight={900}>
                      {s.time} · {s.chairName}
                    </Typography>
                    <Typography fontWeight={700}>{s.patientName}</Typography>
                    <Typography variant="caption" color="text.secondary">
                      MR {s.mrNumber}
                    </Typography>
                  </Box>
                  <Chip size="small" label={s.status} color={STATUS_COLOR[s.status]} sx={{ textTransform: 'capitalize' }} />
                </Stack>
                {s.status === 'done' ? (
                  <Typography variant="body2" sx={{ mt: 1 }}>
                    Weight {s.preWeight} → {s.postWeight} kg ({((s.preWeight ?? 0) - (s.postWeight ?? 0)).toFixed(1)} kg off) · BP {s.preBp} → {s.postBp}
                    <br />
                    Dialyzer {s.dialyzerId} (use {s.dialyzerUse}){s.ufVolumeMl ? ` · UF ${s.ufVolumeMl} ml` : ''} · {s.tokenLabel} · {s.doneByName}
                  </Typography>
                ) : s.status !== 'scheduled' ? (
                  <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                    {s.reason}
                  </Typography>
                ) : (
                  <>
                    {s.last && (
                      <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                        Last {s.last.date}: dry weight {s.last.postWeight ?? '—'} kg · dialyzer {s.last.dialyzerId} (use {s.last.dialyzerUse})
                      </Typography>
                    )}
                    <Stack direction="row" spacing={1} sx={{ mt: 1.5 }}>
                      <Button size="small" variant="contained" disabled={date > today} onClick={() => setComplete(s)}>
                        Done
                      </Button>
                      <Button size="small" onClick={() => setSkip({ s, status: 'missed', reason: '' })}>
                        Missed
                      </Button>
                      <Button size="small" color="error" onClick={() => setSkip({ s, status: 'cancelled', reason: '' })}>
                        Cancel
                      </Button>
                    </Stack>
                  </>
                )}
              </Paper>
            ))}
          </Box>
        )
      ) : (
        <Stack spacing={1}>
          {(data?.schedules ?? []).length === 0 && <Typography color="text.secondary">No schedules yet.</Typography>}
          {(data?.schedules ?? []).map((sc) => (
            <Paper key={sc._id} elevation={0} sx={{ p: 2, borderRadius: '16px', border: '1px solid', borderColor: 'divider' }}>
              <Stack direction="row" alignItems="center" spacing={2}>
                <Box sx={{ flex: 1 }}>
                  <Typography fontWeight={800}>
                    {sc.patientName} <span style={{ fontWeight: 500 }}>· MR {sc.mrNumber}</span>
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    {sc.days.map((d) => WEEKDAYS[d]).join(', ')} · {sc.time} · {sc.durationMin} min · {sc.chairName} · {sc.payer.type === 'govt_card' ? 'Sehat Card' : 'Cash'}
                    {sc.note ? ` · ${sc.note}` : ''}
                  </Typography>
                </Box>
                <Button size="small" color="error" disabled={stop.isPending} onClick={() => stop.mutate(sc._id)}>
                  Stop
                </Button>
              </Stack>
            </Paper>
          ))}
        </Stack>
      )}
      {adding && data && <ScheduleDialog chairs={data.chairs} onClose={() => setAdding(false)} />}
      {complete && <CompleteDialog s={complete} price={data?.sessionPrice ?? null} onClose={() => setComplete(null)} />}
      {skip && (
        <Dialog open onClose={() => setSkip(null)} fullWidth maxWidth="xs" PaperProps={dialogPaperProps}>
          <FormDialogTitle title={skip.status === 'missed' ? 'Session missed' : 'Cancel session'} subtitle={`${skip.s.patientName} · ${skip.s.time}`} />
          <DialogContent sx={dialogContentSx}>
            {skipM.isError && <Alert severity="error" sx={{ mb: 1 }}>{errorMessage(skipM.error)}</Alert>}
            <Box sx={{ pt: 1 }}>
              <TextField fullWidth autoFocus label="Reason" value={skip.reason} onChange={(e) => setSkip({ ...skip, reason: e.target.value })} />
            </Box>
          </DialogContent>
          <DialogActions sx={dialogActionsSx}>
            <Button onClick={() => setSkip(null)} sx={dialogCancelBtnSx}>
              Back
            </Button>
            <SubmitButton loading={skipM.isPending} disabled={skip.reason.trim().length < 3} onClick={() => skipM.mutate()}>
              Save
            </SubmitButton>
          </DialogActions>
        </Dialog>
      )}
    </Stack>
  );
}
