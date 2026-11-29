'use client';

import AddOutlinedIcon from '@mui/icons-material/AddOutlined';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import PrintOutlinedIcon from '@mui/icons-material/PrintOutlined';
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Checkbox,
  Chip,
  FormControlLabel,
  IconButton,
  MenuItem,
  Paper,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { showAppToast } from '@/components/AppToast';
import { useSession } from '@/app/_providers/SessionContext';
import { useBusinessSettings, useServices } from '@/features/opd/queries';
import { printHtml } from '@/features/opd/printToken';
import type { AdmissionDetailView } from '@/features/ipd/types';
import { api, errorMessage } from '@/lib/api-client';
import { FREQUENCIES, FREQUENCY_LABEL, GIVE_STATUSES, INTAKE_ROUTES, OUTPUT_ROUTES, ROUTES, type GiveStatus } from '@/lib/nursing';
import { DOSAGE_PRESETS, DURATION_PRESETS, INSTRUCTION_PRESETS, urduFor } from '@/lib/rx';
import { formatPkDateTime } from '@/lib/tz';
import { consentHtml, dischargeCertificateHtml } from './prints';
import { INDENT_KIND_LABEL, type DischargeMedicineView, type IndentView, type MedicationView, type NursingView, type SlotView } from './types';

const card = { p: 2.25, borderRadius: '20px', border: '1px solid', borderColor: 'divider', bgcolor: 'background.paper' } as const;
const time = (d: string) => new Date(d).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Karachi' });

export const useNursing = (admissionId: string) =>
  useQuery({ queryKey: ['nursing', admissionId], queryFn: () => api<NursingView>(`/api/admissions/${admissionId}/nursing`), refetchInterval: 60_000 });

function useRefresh(admissionId: string) {
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: ['nursing', admissionId] });
    void qc.invalidateQueries({ queryKey: ['admission', admissionId] });
    void qc.invalidateQueries({ queryKey: ['nursing-board'] });
  };
}

/* ── Chart: intake/output, doctor rounds, nursing notes ───── */

export function ChartTab({ detail }: { detail: AdmissionDetailView }) {
  const id = detail.admission._id;
  const open = detail.admission.status === 'admitted';
  const { data, isLoading } = useNursing(id);
  const refresh = useRefresh(id);
  const [filter, setFilter] = useState<'all' | 'io' | 'round' | 'note'>('all');
  const [io, setIo] = useState({ direction: 'intake' as 'intake' | 'output', route: 'Oral', amountMl: '' });
  const [round, setRound] = useState({ doctorId: detail.admission.doctorId ?? '', text: '' });
  const [note, setNote] = useState({ shift: 'morning', text: '' });
  const add = useMutation({
    mutationFn: (body: Record<string, unknown>) => api(`/api/admissions/${id}/nursing`, { body }),
    onSuccess: (_r, body) => {
      refresh();
      if (body.type === 'io') setIo((x) => ({ ...x, amountMl: '' }));
      if (body.type === 'round') setRound((x) => ({ ...x, text: '' }));
      if (body.type === 'note') setNote((x) => ({ ...x, text: '' }));
      showAppToast({ type: 'success', message: 'Saved' });
    },
  });
  const records = (data?.records ?? []).filter((r) => filter === 'all' || r.type === filter);
  const t = data?.io.today;
  return (
    <Box sx={{ display: 'grid', gap: 2.5, gridTemplateColumns: { xs: '1fr', lg: '1fr 1.3fr' }, alignItems: 'start' }}>
      <Stack spacing={2}>
        {add.isError && <Alert severity="error">{errorMessage(add.error)}</Alert>}
        <Paper elevation={0} sx={card}>
          <Stack direction="row" justifyContent="space-between" alignItems="baseline">
            <Typography fontWeight={800}>Intake / output today</Typography>
            {t && (
              <Typography variant="body2" fontWeight={700} color={t.balance < 0 ? 'error.main' : 'success.main'}>
                In {t.intake} · Out {t.output} · Balance {t.balance > 0 ? '+' : ''}
                {t.balance} ml
              </Typography>
            )}
          </Stack>
          {open && (
            <Stack direction="row" spacing={1} sx={{ mt: 1.5 }} flexWrap="wrap" useFlexGap>
              <TextField select size="small" value={io.direction} onChange={(e) => setIo({ ...io, direction: e.target.value as 'intake' | 'output', route: e.target.value === 'intake' ? 'Oral' : 'Urine' })} sx={{ width: 110 }}>
                <MenuItem value="intake">Intake</MenuItem>
                <MenuItem value="output">Output</MenuItem>
              </TextField>
              <TextField select size="small" value={io.route} onChange={(e) => setIo({ ...io, route: e.target.value })} sx={{ width: 140 }}>
                {(io.direction === 'intake' ? INTAKE_ROUTES : OUTPUT_ROUTES).map((r) => (
                  <MenuItem key={r} value={r}>
                    {r}
                  </MenuItem>
                ))}
              </TextField>
              <TextField size="small" type="number" label="ml" value={io.amountMl} onChange={(e) => setIo({ ...io, amountMl: e.target.value })} sx={{ width: 100 }} />
              <Button variant="contained" disabled={!(Number(io.amountMl) > 0) || add.isPending} onClick={() => add.mutate({ type: 'io', direction: io.direction, route: io.route, amountMl: Number(io.amountMl) })}>
                Add
              </Button>
            </Stack>
          )}
        </Paper>
        {open && (
          <Paper elevation={0} sx={card}>
            <Typography fontWeight={800} sx={{ mb: 1.5 }}>
              Doctor round
            </Typography>
            <Stack spacing={1}>
              <TextField select size="small" label="Doctor" value={round.doctorId} onChange={(e) => setRound({ ...round, doctorId: e.target.value })}>
                {detail.doctors.map((d) => (
                  <MenuItem key={d._id} value={d._id}>
                    {d.name}
                  </MenuItem>
                ))}
              </TextField>
              <TextField size="small" multiline minRows={2} label="Findings and plan" value={round.text} onChange={(e) => setRound({ ...round, text: e.target.value })} />
              <Button variant="outlined" disabled={!round.doctorId || round.text.trim().length < 2 || add.isPending} onClick={() => add.mutate({ type: 'round', ...round })} sx={{ alignSelf: 'flex-end' }}>
                Save round
              </Button>
            </Stack>
          </Paper>
        )}
        {open && (
          <Paper elevation={0} sx={card}>
            <Typography fontWeight={800} sx={{ mb: 1.5 }}>
              Nursing note
            </Typography>
            <Stack spacing={1}>
              <TextField select size="small" label="Shift" value={note.shift} onChange={(e) => setNote({ ...note, shift: e.target.value })}>
                <MenuItem value="morning">Morning</MenuItem>
                <MenuItem value="evening">Evening</MenuItem>
                <MenuItem value="night">Night</MenuItem>
              </TextField>
              <TextField size="small" multiline minRows={2} label="Note / handover" value={note.text} onChange={(e) => setNote({ ...note, text: e.target.value })} />
              <Button variant="outlined" disabled={note.text.trim().length < 2 || add.isPending} onClick={() => add.mutate({ type: 'note', ...note })} sx={{ alignSelf: 'flex-end' }}>
                Save note
              </Button>
            </Stack>
          </Paper>
        )}
      </Stack>
      <Paper elevation={0} sx={card}>
        <Stack direction="row" spacing={1} sx={{ mb: 1.5 }}>
          {(['all', 'io', 'round', 'note'] as const).map((f) => (
            <Chip key={f} size="small" label={{ all: 'All', io: 'Intake / output', round: 'Rounds', note: 'Notes' }[f]} color={filter === f ? 'primary' : 'default'} onClick={() => setFilter(f)} />
          ))}
        </Stack>
        {isLoading && <Typography color="text.secondary">Loading…</Typography>}
        {!isLoading && records.length === 0 && <Typography color="text.secondary">Nothing recorded yet.</Typography>}
        <Stack spacing={1}>
          {records.map((r) => (
            <Box key={r._id} sx={{ py: 1, borderBottom: '1px solid', borderColor: 'divider' }}>
              <Stack direction="row" spacing={1} alignItems="center">
                <Chip size="small" label={r.type === 'io' ? (r.direction === 'intake' ? 'Intake' : 'Output') : r.type === 'round' ? 'Round' : `Note${r.shift ? ` · ${r.shift}` : ''}`} color={r.type === 'round' ? 'primary' : r.type === 'io' ? (r.direction === 'intake' ? 'info' : 'warning') : 'default'} />
                <Typography variant="body2" fontWeight={700} sx={{ flex: 1 }}>
                  {r.type === 'io' ? `${r.route} ${r.amountMl} ml` : r.type === 'round' ? r.doctorName : ''}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {formatPkDateTime(r.at)} · {r.byName}
                </Typography>
              </Stack>
              {r.text && (
                <Typography variant="body2" sx={{ mt: 0.5, whiteSpace: 'pre-wrap' }}>
                  {r.text}
                </Typography>
              )}
            </Box>
          ))}
        </Stack>
      </Paper>
    </Box>
  );
}

/* ── MAR ─────────────────────────────────────────────────── */

const SLOT_COLOR: Record<SlotView['state'], 'success' | 'default' | 'warning' | 'error' | 'info'> = { done: 'success', held: 'default', due: 'warning', overdue: 'error', upcoming: 'info' };
const GIVE_LABEL: Record<GiveStatus, string> = { given: 'Given', held: 'Held', refused: 'Refused', missed: 'Missed' };

function MedCard({ m, admissionId, open }: { m: MedicationView; admissionId: string; open: boolean }) {
  const refresh = useRefresh(admissionId);
  const [give, setGive] = useState<{ slotAt?: string; status: GiveStatus; note: string } | null>(null);
  const giveM = useMutation({
    mutationFn: () => api(`/api/medications/${m._id}/give`, { body: { status: give!.status, slotAt: give!.slotAt, note: give!.note || undefined } }),
    onSuccess: () => (setGive(null), refresh(), showAppToast({ type: 'success', message: `${m.drug}: dose recorded` })),
  });
  const stop = useMutation({ mutationFn: () => api(`/api/medications/${m._id}/stop`, { body: {} }), onSuccess: refresh });
  const active = m.status === 'active' && open;
  const noSlots = m.frequency === 'STAT' || m.frequency === 'SOS';
  const last = m.administrations.at(-1);
  return (
    <Paper elevation={0} sx={{ ...card, opacity: m.status === 'stopped' ? 0.6 : 1 }}>
      <Stack direction="row" alignItems="flex-start" spacing={1}>
        <Box sx={{ flex: 1 }}>
          <Typography fontWeight={800}>
            {m.drug} <span style={{ fontWeight: 600 }}>{m.dose}</span>
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {m.route} · {m.frequency} ({FREQUENCY_LABEL[m.frequency]}) · from {formatPkDateTime(m.startAt)} by {m.orderedByName}
            {m.status === 'stopped' ? ` · stopped ${m.stopAt ? formatPkDateTime(m.stopAt) : ''} by ${m.stoppedByName ?? ''}` : ''}
            {m.note ? ` · ${m.note}` : ''}
          </Typography>
        </Box>
        {active && (
          <Button size="small" color="error" disabled={stop.isPending} onClick={() => stop.mutate()}>
            Stop
          </Button>
        )}
      </Stack>
      {active && (
        <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap sx={{ mt: 1 }}>
          {m.today.map((s) => (
            <Chip
              key={s.at}
              size="small"
              label={`${time(s.at)} ${s.status ? GIVE_LABEL[s.status] : s.state === 'overdue' ? 'overdue' : s.state === 'due' ? 'due' : ''}`}
              color={SLOT_COLOR[s.state]}
              variant={s.state === 'upcoming' ? 'outlined' : 'filled'}
              onClick={s.status ? undefined : () => setGive({ slotAt: s.at, status: 'given', note: '' })}
            />
          ))}
          {noSlots && (
            <Button size="small" variant="contained" onClick={() => setGive({ status: 'given', note: '' })} disabled={m.frequency === 'STAT' && m.administrations.some((a) => a.status === 'given')}>
              {m.frequency === 'STAT' ? 'Give STAT dose' : 'Give now'}
            </Button>
          )}
          {!noSlots && m.today.length === 0 && (
            <Typography variant="caption" color="text.secondary">
              No more doses today.
            </Typography>
          )}
        </Stack>
      )}
      {give && (
        <Stack direction="row" spacing={1} sx={{ mt: 1.5 }} alignItems="center" flexWrap="wrap" useFlexGap>
          {giveM.isError && <Alert severity="error" sx={{ width: '100%' }}>{errorMessage(giveM.error)}</Alert>}
          <Typography variant="body2" fontWeight={700}>
            {give.slotAt ? `Dose of ${time(give.slotAt)}:` : 'Dose now:'}
          </Typography>
          <TextField select size="small" value={give.status} onChange={(e) => setGive({ ...give, status: e.target.value as GiveStatus })} sx={{ width: 120 }}>
            {GIVE_STATUSES.map((g) => (
              <MenuItem key={g} value={g}>
                {GIVE_LABEL[g]}
              </MenuItem>
            ))}
          </TextField>
          <TextField size="small" label={give.status === 'given' ? 'Note (optional)' : 'Why?'} value={give.note} onChange={(e) => setGive({ ...give, note: e.target.value })} sx={{ flex: 1, minWidth: 160 }} />
          <Button onClick={() => setGive(null)}>Cancel</Button>
          <Button variant="contained" disabled={giveM.isPending || (give.status !== 'given' && !give.note.trim())} onClick={() => giveM.mutate()}>
            Save
          </Button>
        </Stack>
      )}
      {last && (
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>
          Last: {GIVE_LABEL[last.status]} {formatPkDateTime(last.at)} by {last.byName}
          {last.note ? ` (${last.note})` : ''} · {m.administrations.length} record(s)
        </Typography>
      )}
    </Paper>
  );
}

export function MarTab({ detail }: { detail: AdmissionDetailView }) {
  const id = detail.admission._id;
  const open = detail.admission.status === 'admitted';
  const { data, isLoading } = useNursing(id);
  const refresh = useRefresh(id);
  const [f, setF] = useState({ drug: '', dose: '', route: 'Oral', frequency: 'TDS', note: '' });
  const order = useMutation({
    mutationFn: () => api(`/api/admissions/${id}/medications`, { body: { ...f, note: f.note || undefined } }),
    onSuccess: () => (setF({ drug: '', dose: '', route: f.route, frequency: f.frequency, note: '' }), refresh(), showAppToast({ type: 'success', message: 'Medicine added to the chart' })),
  });
  const meds = data?.medications ?? [];
  return (
    <Stack spacing={2}>
      {open && (
        <Paper elevation={0} sx={card}>
          <Typography fontWeight={800} sx={{ mb: 1.5 }}>
            Add medicine to the chart
          </Typography>
          {order.isError && <Alert severity="error" sx={{ mb: 1 }}>{errorMessage(order.error)}</Alert>}
          <Box sx={{ display: 'grid', gap: 1, gridTemplateColumns: { xs: '1fr 1fr', md: '2fr 1fr 1fr 1.3fr 2fr auto' }, alignItems: 'center' }}>
            <TextField size="small" label="Medicine" value={f.drug} onChange={(e) => setF({ ...f, drug: e.target.value })} placeholder="Inj. Ceftriaxone" />
            <TextField size="small" label="Dose" value={f.dose} onChange={(e) => setF({ ...f, dose: e.target.value })} placeholder="1 g" />
            <TextField select size="small" label="Route" value={f.route} onChange={(e) => setF({ ...f, route: e.target.value })}>
              {ROUTES.map((r) => (
                <MenuItem key={r} value={r}>
                  {r}
                </MenuItem>
              ))}
            </TextField>
            <TextField select size="small" label="How often" value={f.frequency} onChange={(e) => setF({ ...f, frequency: e.target.value })}>
              {FREQUENCIES.map((x) => (
                <MenuItem key={x} value={x}>
                  {x} · {FREQUENCY_LABEL[x]}
                </MenuItem>
              ))}
            </TextField>
            <TextField size="small" label="Note" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
            <Button variant="contained" disabled={f.drug.trim().length < 2 || !f.dose.trim() || order.isPending} onClick={() => order.mutate()}>
              Add
            </Button>
          </Box>
        </Paper>
      )}
      {isLoading && <Typography color="text.secondary">Loading…</Typography>}
      {!isLoading && meds.length === 0 && <Typography color="text.secondary">No medicines on the chart.</Typography>}
      {meds.map((m) => (
        <MedCard key={m._id} m={m} admissionId={id} open={open} />
      ))}
    </Stack>
  );
}

/* ── Indents ─────────────────────────────────────────────── */

export function IndentRow({ ind, onDone, showPatient }: { ind: IndentView; onDone: () => void; showPatient?: boolean }) {
  const user = useSession();
  const [act, setAct] = useState<{ action: 'fulfil' | 'cancel'; text: string } | null>(null);
  const m = useMutation({
    mutationFn: () => api(`/api/indents/${ind._id}`, { body: { action: act!.action, ...(act!.action === 'cancel' ? { reason: act!.text } : { reference: act!.text || undefined }) } }),
    onSuccess: () => (setAct(null), onDone(), showAppToast({ type: 'success', message: 'Indent updated' })),
  });
  const canFulfil = ind.kind === 'pharmacy' ? user.modules.includes('pharmacy') || user.modules.includes('admissions') : user.modules.includes('lab') || user.modules.includes('admissions');
  return (
    <Box sx={{ py: 1.25, borderBottom: '1px solid', borderColor: 'divider' }}>
      <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
        <Chip size="small" label={INDENT_KIND_LABEL[ind.kind]} color={ind.kind === 'pharmacy' ? 'secondary' : 'primary'} />
        {ind.urgent && <Chip size="small" label="URGENT" color="error" />}
        {showPatient && (
          <Typography fontWeight={800}>
            {ind.admissionLabel} · {ind.patientName} {ind.bed ? `· ${ind.bed}` : ''}
          </Typography>
        )}
        <Typography variant="body2" sx={{ flex: 1, minWidth: 160 }}>
          {ind.items.map((i) => `${i.name}${i.quantity ? ` ×${i.quantity}` : ''}`).join(', ')}
          {ind.note ? ` · ${ind.note}` : ''}
        </Typography>
        <Chip size="small" variant="outlined" label={ind.status} color={ind.status === 'fulfilled' ? 'success' : ind.status === 'cancelled' ? 'default' : 'warning'} sx={{ textTransform: 'capitalize' }} />
        {ind.status === 'requested' && canFulfil && !act && (
          <>
            <Button size="small" color="error" onClick={() => setAct({ action: 'cancel', text: '' })}>
              Cancel
            </Button>
            <Button size="small" variant="contained" onClick={() => setAct({ action: 'fulfil', text: '' })}>
              {ind.kind === 'pharmacy' ? 'Supplied' : 'Accept & bill'}
            </Button>
          </>
        )}
      </Stack>
      <Typography variant="caption" color="text.secondary">
        {formatPkDateTime(ind.createdAt)} by {ind.requestedByName}
        {ind.doneByName ? ` · ${ind.status} by ${ind.doneByName}` : ''}
        {ind.reference ? ` · invoice ${ind.reference}` : ''}
        {ind.cancelReason ? ` · ${ind.cancelReason}` : ''}
      </Typography>
      {act && (
        <Stack direction="row" spacing={1} sx={{ mt: 1 }} alignItems="center">
          {m.isError && <Alert severity="error">{errorMessage(m.error)}</Alert>}
          {(act.action === 'cancel' || ind.kind === 'pharmacy') && (
            <TextField size="small" label={act.action === 'cancel' ? 'Reason' : 'Ward-sale invoice no. (from the POS)'} value={act.text} onChange={(e) => setAct({ ...act, text: e.target.value })} sx={{ flex: 1 }} />
          )}
          {act.action === 'fulfil' && ind.kind !== 'pharmacy' && (
            <Typography variant="body2" sx={{ flex: 1 }}>
              Adds {ind.items.length} test(s) to the bill and the lab queue.
            </Typography>
          )}
          <Button onClick={() => setAct(null)}>Back</Button>
          <Button variant="contained" color={act.action === 'cancel' ? 'error' : 'primary'} disabled={m.isPending || ((act.action === 'cancel' || ind.kind === 'pharmacy') && !act.text.trim())} onClick={() => m.mutate()}>
            Confirm
          </Button>
        </Stack>
      )}
    </Box>
  );
}

export function IndentsTab({ detail }: { detail: AdmissionDetailView }) {
  const id = detail.admission._id;
  const open = detail.admission.status === 'admitted';
  const { data } = useNursing(id);
  const { data: services = [] } = useServices();
  const refresh = useRefresh(id);
  const [kind, setKind] = useState<'lab' | 'radiology' | 'pharmacy'>('lab');
  const [tests, setTests] = useState<{ _id: string; name: string }[]>([]);
  const [meds, setMeds] = useState<{ name: string; quantity: string }[]>([{ name: '', quantity: '' }]);
  const [urgent, setUrgent] = useState(false);
  const [note, setNote] = useState('');
  const create = useMutation({
    mutationFn: () =>
      api(`/api/admissions/${id}/indents`, {
        body: {
          kind,
          urgent,
          note: note || undefined,
          items: kind === 'pharmacy' ? meds.filter((x) => x.name.trim()).map((x) => ({ name: x.name, quantity: Number(x.quantity) || undefined })) : tests.map((t) => ({ name: t.name, serviceId: t._id })),
        },
      }),
    onSuccess: () => {
      setTests([]);
      setMeds([{ name: '', quantity: '' }]);
      setUrgent(false);
      setNote('');
      refresh();
      showAppToast({ type: 'success', message: 'Indent sent' });
    },
  });
  const options = services.filter((s) => s.isActive !== false && (kind === 'lab' ? s.category === 'lab' : s.category === 'radiology' || s.category === 'procedure'));
  const ready = kind === 'pharmacy' ? meds.some((x) => x.name.trim()) : tests.length > 0;
  return (
    <Box sx={{ display: 'grid', gap: 2.5, gridTemplateColumns: { xs: '1fr', lg: '1fr 1.3fr' }, alignItems: 'start' }}>
      {open ? (
        <Paper elevation={0} sx={card}>
          <Typography fontWeight={800} sx={{ mb: 1.5 }}>
            New indent
          </Typography>
          {create.isError && <Alert severity="error" sx={{ mb: 1 }}>{errorMessage(create.error)}</Alert>}
          <Stack spacing={1.25}>
            <TextField select size="small" label="To" value={kind} onChange={(e) => (setKind(e.target.value as typeof kind), setTests([]))}>
              <MenuItem value="lab">Lab</MenuItem>
              <MenuItem value="radiology">X-ray / scan</MenuItem>
              <MenuItem value="pharmacy">Pharmacy (ward medicines)</MenuItem>
            </TextField>
            {kind === 'pharmacy' ? (
              <>
                {meds.map((x, i) => (
                  <Stack key={i} direction="row" spacing={1}>
                    <TextField size="small" label="Medicine" value={x.name} onChange={(e) => setMeds(meds.map((y, j) => (j === i ? { ...y, name: e.target.value } : y)))} sx={{ flex: 1 }} />
                    <TextField size="small" type="number" label="Qty" value={x.quantity} onChange={(e) => setMeds(meds.map((y, j) => (j === i ? { ...y, quantity: e.target.value } : y)))} sx={{ width: 90 }} />
                    <IconButton onClick={() => setMeds(meds.length > 1 ? meds.filter((_, j) => j !== i) : [{ name: '', quantity: '' }])}>
                      <DeleteOutlineIcon fontSize="small" />
                    </IconButton>
                  </Stack>
                ))}
                <Button size="small" startIcon={<AddOutlinedIcon />} onClick={() => setMeds([...meds, { name: '', quantity: '' }])} sx={{ alignSelf: 'flex-start' }}>
                  Medicine
                </Button>
              </>
            ) : (
              <Autocomplete
                multiple
                size="small"
                options={options.map((s) => ({ _id: s._id, name: s.name }))}
                getOptionLabel={(o) => o.name}
                isOptionEqualToValue={(a, b) => a._id === b._id}
                value={tests}
                onChange={(_, v) => setTests(v)}
                renderInput={(p) => <TextField {...p} label="Tests" />}
              />
            )}
            <TextField size="small" label="Note" value={note} onChange={(e) => setNote(e.target.value)} />
            <FormControlLabel control={<Checkbox checked={urgent} onChange={(e) => setUrgent(e.target.checked)} />} label="Urgent" />
            <Button variant="contained" disabled={!ready || create.isPending} onClick={() => create.mutate()} sx={{ alignSelf: 'flex-end' }}>
              Send indent
            </Button>
          </Stack>
        </Paper>
      ) : (
        <Box />
      )}
      <Paper elevation={0} sx={card}>
        <Typography fontWeight={800} sx={{ mb: 1 }}>
          Indents
        </Typography>
        {(data?.indents ?? []).length === 0 && <Typography color="text.secondary">No indents.</Typography>}
        {(data?.indents ?? []).map((ind) => (
          <IndentRow key={ind._id} ind={ind} onDone={refresh} />
        ))}
      </Paper>
    </Box>
  );
}

/* ── Discharge: ward medicines check, take-home medicines, certificate, consent ── */

export function DischargeTab({ detail }: { detail: AdmissionDetailView }) {
  const id = detail.admission._id;
  const open = detail.admission.status === 'admitted';
  const { data } = useNursing(id);
  const { data: business } = useBusinessSettings();
  const refresh = useRefresh(id);
  const [checkNote, setCheckNote] = useState('');
  const [rows, setRows] = useState<DischargeMedicineView[] | null>(null);
  const [procedure, setProcedure] = useState('');
  const check = useMutation({ mutationFn: () => api(`/api/admissions/${id}/ward-meds-check`, { body: { note: checkNote } }), onSuccess: () => (setCheckNote(''), refresh()) });
  const save = useMutation({
    mutationFn: () => api<DischargeMedicineView[]>(`/api/admissions/${id}/discharge-medicines`, { method: 'PUT', body: { medicines: rows!.filter((r) => r.drug.trim()) } }),
    onSuccess: () => (setRows(null), refresh(), showAppToast({ type: 'success', message: 'Discharge medicines saved' })),
  });
  const saved = data?.dischargeMedicines ?? [];
  const editing = rows ?? null;
  const fromChart = () =>
    setRows(
      (data?.medications ?? [])
        .filter((m) => m.status === 'active')
        .map((m) => ({ drug: m.drug, dose: m.dose, frequency: '', duration: '', instructions: '', urdu: '' })),
    );
  const set = (i: number, k: keyof DischargeMedicineView, v: string) => setRows(editing!.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  return (
    <Box sx={{ display: 'grid', gap: 2.5, gridTemplateColumns: { xs: '1fr', lg: '1fr 1.6fr' }, alignItems: 'start' }}>
      <Stack spacing={2}>
        <Paper elevation={0} sx={card}>
          <Typography fontWeight={800}>Unused ward medicines</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
            Return unused medicines to the pharmacy (POS → invoice → Return), then confirm here. Needed before discharge when medicines were issued to this ward.
          </Typography>
          {data?.wardMedsCheck?.at ? (
            <Alert severity="success">
              Checked {formatPkDateTime(data.wardMedsCheck.at)} by {data.wardMedsCheck.byName}: {data.wardMedsCheck.note}
            </Alert>
          ) : open ? (
            <Stack direction="row" spacing={1}>
              {check.isError && <Alert severity="error">{errorMessage(check.error)}</Alert>}
              <TextField size="small" label="What was returned (or 'nothing left')" value={checkNote} onChange={(e) => setCheckNote(e.target.value)} sx={{ flex: 1 }} />
              <Button variant="contained" disabled={checkNote.trim().length < 3 || check.isPending} onClick={() => check.mutate()}>
                Confirm
              </Button>
            </Stack>
          ) : (
            <Typography variant="body2">Not recorded.</Typography>
          )}
        </Paper>
        <Paper elevation={0} sx={card}>
          <Typography fontWeight={800} sx={{ mb: 1 }}>
            Consent forms (English + Urdu)
          </Typography>
          <Stack spacing={1}>
            <Button variant="outlined" startIcon={<PrintOutlinedIcon />} disabled={!business} onClick={() => business && printHtml(consentHtml(detail, business, 'general'))}>
              General consent
            </Button>
            <Stack direction="row" spacing={1}>
              <TextField size="small" label="Procedure (high-risk)" value={procedure} onChange={(e) => setProcedure(e.target.value)} sx={{ flex: 1 }} />
              <Button variant="outlined" startIcon={<PrintOutlinedIcon />} disabled={!business} onClick={() => business && printHtml(consentHtml(detail, business, 'high_risk', procedure))}>
                High-risk
              </Button>
            </Stack>
          </Stack>
        </Paper>
      </Stack>
      <Paper elevation={0} sx={card}>
        <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1.5 }}>
          <Typography fontWeight={800}>Medicines on discharge</Typography>
          <Stack direction="row" spacing={1}>
            {!editing && (
              <Button size="small" onClick={() => setRows(saved.length ? saved.map((m) => ({ ...m })) : [{ drug: '', dose: '', frequency: '', duration: '', instructions: '', urdu: '' }])}>
                Edit
              </Button>
            )}
            <Tooltip title="Print the A4 Discharge Certificate">
              <span>
                <Button size="small" variant="contained" startIcon={<PrintOutlinedIcon />} disabled={!business || Boolean(editing)} onClick={() => business && printHtml(dischargeCertificateHtml(detail, saved, business))}>
                  Certificate
                </Button>
              </span>
            </Tooltip>
          </Stack>
        </Stack>
        {editing ? (
          <Stack spacing={1}>
            {save.isError && <Alert severity="error">{errorMessage(save.error)}</Alert>}
            {editing.map((r, i) => (
              <Box key={i} sx={{ display: 'grid', gap: 1, gridTemplateColumns: { xs: '1fr 1fr', md: '2fr 1fr 1.2fr 1fr 1.2fr auto' }, alignItems: 'center', pb: 1, borderBottom: '1px dashed', borderColor: 'divider' }}>
                <TextField size="small" label="Medicine" value={r.drug} onChange={(e) => set(i, 'drug', e.target.value)} />
                <TextField size="small" label="Dose" value={r.dose ?? ''} onChange={(e) => set(i, 'dose', e.target.value)} />
                <Autocomplete freeSolo size="small" options={DOSAGE_PRESETS} value={r.frequency ?? ''} onInputChange={(_, v) => set(i, 'frequency', v)} renderInput={(p) => <TextField {...p} label="How often" />} />
                <Autocomplete freeSolo size="small" options={DURATION_PRESETS} value={r.duration ?? ''} onInputChange={(_, v) => set(i, 'duration', v)} renderInput={(p) => <TextField {...p} label="For" />} />
                <Autocomplete freeSolo size="small" options={INSTRUCTION_PRESETS} value={r.instructions ?? ''} onInputChange={(_, v) => set(i, 'instructions', v)} renderInput={(p) => <TextField {...p} label="Instructions" />} />
                <IconButton onClick={() => setRows(editing.filter((_, j) => j !== i))}>
                  <DeleteOutlineIcon fontSize="small" />
                </IconButton>
                <TextField
                  size="small"
                  label="اردو ہدایت (auto)"
                  value={r.urdu || ''}
                  placeholder={urduFor({ dosage: r.frequency, instructions: r.instructions, duration: r.duration })}
                  onChange={(e) => set(i, 'urdu', e.target.value)}
                  slotProps={{ htmlInput: { dir: 'rtl' } }}
                  sx={{ gridColumn: '1 / -1' }}
                />
              </Box>
            ))}
            <Stack direction="row" spacing={1}>
              <Button size="small" startIcon={<AddOutlinedIcon />} onClick={() => setRows([...editing, { drug: '', dose: '', frequency: '', duration: '', instructions: '', urdu: '' }])}>
                Medicine
              </Button>
              {(data?.medications ?? []).some((m) => m.status === 'active') && (
                <Button size="small" onClick={fromChart}>
                  Copy from medicine chart
                </Button>
              )}
              <Box sx={{ flex: 1 }} />
              <Button onClick={() => setRows(null)}>Cancel</Button>
              <Button variant="contained" disabled={save.isPending} onClick={() => save.mutate()}>
                Save
              </Button>
            </Stack>
          </Stack>
        ) : saved.length === 0 ? (
          <Typography color="text.secondary">None yet. Press Edit to add the take-home medicines (Urdu line is filled in for you).</Typography>
        ) : (
          <Stack spacing={0.75}>
            {saved.map((m, i) => (
              <Stack key={i} direction="row" spacing={1.5} sx={{ py: 0.75, borderBottom: '1px solid', borderColor: 'divider' }}>
                <Typography fontWeight={700} sx={{ flex: 1 }}>
                  {m.drug} {m.dose}
                  <Typography component="span" variant="body2" color="text.secondary">
                    {' '}
                    · {[m.frequency, m.duration, m.instructions].filter(Boolean).join(' · ')}
                  </Typography>
                </Typography>
                <Typography dir="rtl" sx={{ fontFamily: "'Jameel Noori Nastaleeq', 'Noto Nastaliq Urdu', 'Urdu Typesetting', serif" }}>
                  {m.urdu}
                </Typography>
              </Stack>
            ))}
          </Stack>
        )}
      </Paper>
    </Box>
  );
}
