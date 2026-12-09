'use client';

import AddOutlinedIcon from '@mui/icons-material/AddOutlined';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import KeyboardArrowDownIcon from '@mui/icons-material/KeyboardArrowDown';
import KeyboardArrowUpIcon from '@mui/icons-material/KeyboardArrowUp';
import PaidOutlinedIcon from '@mui/icons-material/PaidOutlined';
import RadioButtonUncheckedIcon from '@mui/icons-material/RadioButtonUnchecked';
import SettingsOutlinedIcon from '@mui/icons-material/SettingsOutlined';
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Checkbox,
  Chip,
  Collapse,
  Dialog,
  DialogActions,
  DialogContent,
  Divider,
  FormControlLabel,
  IconButton,
  ListSubheader,
  Menu,
  MenuItem,
  Paper,
  Stack,
  Switch,
  Tab,
  Table,
  Tabs,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Fragment, useState } from 'react';
import { FormDialogTitle, SubmitButton, dialogActionsSx, dialogCancelBtnSx, dialogContentSx, dialogPaperProps } from '@/components/DialogUI';
import { showAppToast } from '@/components/AppToast';
import { SearchField, TableBody, TableCell, TableHead, TablePageShell, TablePager, TableRow, actionBtnSx, chipSx, tableSx } from '@/components/TableUI';
import { useDebounce } from '@/hooks/useDebounce';
import { api, errorMessage } from '@/lib/api-client';
import { splitCheque, type TaxType } from '@/lib/dialysis';
import { formatRs } from '@/lib/money';
import { formatPkDateTime, pkDate } from '@/lib/tz';

type Relation = 'S/O' | 'D/O' | 'W/O' | 'B/O';
type Stage = 'not_scanned' | 'scanned' | 'submitted' | 'released';
type StatusField = 'docsScanned' | 'docsSubmitted' | 'chequeReleased';
interface Unit {
  _id: string;
  name: string;
  isActive: boolean;
}
interface Entry {
  _id: string;
  srNo: number;
  unitId?: string;
  unitName?: string;
  visitingId?: string;
  patientId?: string;
  mrNumber?: string;
  admittedAt: string;
  patientName: string;
  guardianRelation?: Relation;
  guardianName?: string;
  age?: string;
  address?: string;
  cnic?: string;
  phone?: string;
  vitals?: string;
  nextOfKinName?: string;
  nextOfKinRelation?: string;
  procedure?: string;
  payerType: 'ssp' | 'private';
  dischargedAt?: string;
  finalDiagnosis?: string;
  signedBy?: string;
  sessions?: number;
  docsScanned?: boolean;
  docsSubmitted?: boolean;
  chequeReleased?: boolean;
  clearanceId?: string;
  govtGross?: number;
  govtTax?: number;
  govtNet?: number;
}
interface ListResult {
  rows: Entry[];
  total: number;
  stageCounts: Record<Stage, number>;
}
interface Clearance {
  _id: string;
  grossAmount: number;
  taxType: TaxType;
  taxValue: number;
  taxAmount: number;
  netAmount: number;
  totalSessions?: number;
  perSessionNet?: number;
  chequeNo?: string;
  chequeDate?: string;
  bank?: string;
  note?: string;
  entries: { srNo: number; patientName: string; mrNumber?: string; unitName?: string; admittedAt: string; sessions: number; gross: number; tax: number; net: number }[];
  createdByName?: string;
  createdAt: string;
}
type PatientHit = {
  _id: string;
  name: string;
  mrNumber: number;
  phone?: string;
  cnic?: string;
  address?: string;
  age?: number;
  ageUnit?: string;
  guardianRelation?: Relation;
  guardianName?: string;
  emergencyContact?: { name?: string };
};

const PAGE_SIZE = 50;
const PK_OFFSET = 5 * 3600 * 1000;
/** Date → "YYYY-MM-DDTHH:mm" in Pakistan time, for datetime-local inputs. */
const toPkInput = (d: Date | string) => new Date(new Date(d).getTime() + PK_OFFSET).toISOString().slice(0, 16);
const RELATIONS: Relation[] = ['S/O', 'D/O', 'W/O', 'B/O'];
const STAGE_LABEL: Record<Stage, string> = { not_scanned: 'Docs not scanned', scanned: 'Scanned, not submitted', submitted: 'Submitted, cheque pending', released: 'Cheque released' };
const FIELD_LABEL: Record<StatusField, string> = { docsScanned: 'Docs scanned', docsSubmitted: 'Docs submitted', chequeReleased: 'Cheque released' };
const dash = (v?: string) => v || '—';
const sessionsOf = (e: Entry) => e.sessions ?? 1;

function useUnits() {
  return useQuery({ queryKey: ['dialysis', 'units'], queryFn: () => api<Unit[]>('/api/dialysis/units') });
}

function Tick({ on }: { on?: boolean }) {
  return on ? <CheckCircleIcon fontSize="small" color="success" /> : <RadioButtonUncheckedIcon fontSize="small" sx={{ color: 'text.disabled' }} />;
}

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
      renderInput={(p) => <TextField {...p} label="Fill from a registered patient (optional)" placeholder="Name, MR or phone" />}
    />
  );
}

// ── Units ────────────────────────────────────────────────────────────────

function UnitsDialog({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const { data: units = [] } = useUnits();
  const [names, setNames] = useState<Record<string, string>>({});
  const [newName, setNewName] = useState('');
  const save = useMutation({
    mutationFn: (v: { id?: string; name: string; isActive: boolean }) => api(v.id ? `/api/dialysis/units/${v.id}` : '/api/dialysis/units', { method: v.id ? 'PATCH' : 'POST', body: { name: v.name, isActive: v.isActive } }),
    onSuccess: (_, v) => {
      void qc.invalidateQueries({ queryKey: ['dialysis'] });
      if (!v.id) setNewName('');
      showAppToast({ type: 'success', message: 'Unit saved' });
    },
    onError: (e) => showAppToast({ type: 'error', message: errorMessage(e) }),
  });
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs" PaperProps={dialogPaperProps}>
      <FormDialogTitle title="Dialysis units" subtitle="Add, rename or turn off units. Turned-off units stay on old entries." />
      <DialogContent sx={dialogContentSx}>
        <Stack spacing={1.5} sx={{ pt: 0.5 }}>
          {units.map((u) => {
            const name = names[u._id] ?? u.name;
            return (
              <Stack key={u._id} direction="row" spacing={1} alignItems="center">
                <TextField size="small" value={name} onChange={(e) => setNames({ ...names, [u._id]: e.target.value })} sx={{ flex: 1 }} />
                {name.trim() !== u.name && (
                  <Button size="small" disabled={!name.trim() || save.isPending} onClick={() => save.mutate({ id: u._id, name: name.trim(), isActive: u.isActive })}>
                    Save
                  </Button>
                )}
                <Tooltip title={u.isActive ? 'In use' : 'Turned off'}>
                  <Switch checked={u.isActive} disabled={save.isPending} onChange={(e) => save.mutate({ id: u._id, name: u.name, isActive: e.target.checked })} />
                </Tooltip>
              </Stack>
            );
          })}
          <Divider />
          <Stack direction="row" spacing={1}>
            <TextField size="small" label="New unit" placeholder="Unit 3" value={newName} onChange={(e) => setNewName(e.target.value)} sx={{ flex: 1 }} />
            <Button variant="contained" disabled={!newName.trim() || save.isPending} onClick={() => save.mutate({ name: newName.trim(), isActive: true })}>
              Add
            </Button>
          </Stack>
        </Stack>
      </DialogContent>
      <DialogActions sx={dialogActionsSx}>
        <Button onClick={onClose} sx={dialogCancelBtnSx}>
          Close
        </Button>
      </DialogActions>
    </Dialog>
  );
}

// ── Entry form ───────────────────────────────────────────────────────────

function blankForm(e: Entry | undefined, defaultUnit: string) {
  return {
    unitId: e?.unitId ?? defaultUnit,
    patientId: e?.patientId ?? '',
    visitingId: e?.visitingId ?? '',
    mrNumber: e?.mrNumber ?? '',
    admittedAt: toPkInput(e?.admittedAt ?? new Date()),
    patientName: e?.patientName ?? '',
    guardianRelation: (e?.guardianRelation ?? '') as Relation | '',
    guardianName: e?.guardianName ?? '',
    age: e?.age ?? '',
    address: e?.address ?? '',
    cnic: e?.cnic ?? '',
    phone: e?.phone ?? '',
    vitals: e?.vitals ?? '',
    nextOfKinName: e?.nextOfKinName ?? '',
    nextOfKinRelation: e?.nextOfKinRelation ?? '',
    procedure: e?.procedure ?? '',
    payerType: e?.payerType ?? 'ssp',
    dischargedAt: e?.dischargedAt ? toPkInput(e.dischargedAt) : '',
    finalDiagnosis: e?.finalDiagnosis ?? '',
    signedBy: e?.signedBy ?? '',
    sessions: String(e?.sessions ?? 1),
  };
}

function EntryDialog({ entry, defaultUnit, onClose }: { entry?: Entry; defaultUnit: string; onClose: () => void }) {
  const qc = useQueryClient();
  const { data: units = [] } = useUnits();
  const [f, setF] = useState(() => blankForm(entry, defaultUnit));
  const [flags, setFlags] = useState({ docsScanned: !!entry?.docsScanned, docsSubmitted: !!entry?.docsSubmitted, chequeReleased: !!entry?.chequeReleased });
  const [patient, setPatient] = useState<PatientHit | null>(null);
  const locked = !!entry?.clearanceId;
  const set = (k: keyof typeof f, v: string) => setF((x) => ({ ...x, [k]: v }));
  const pick = (p: PatientHit | null) => {
    setPatient(p);
    if (!p) return set('patientId', '');
    setF((x) => ({
      ...x,
      patientId: p._id,
      mrNumber: String(p.mrNumber),
      patientName: p.name,
      guardianRelation: p.guardianRelation ?? x.guardianRelation,
      guardianName: p.guardianName ?? x.guardianName,
      age: p.age != null ? `${p.age}${p.ageUnit && p.ageUnit !== 'years' ? ` ${p.ageUnit}` : ''}` : x.age,
      address: p.address ?? x.address,
      cnic: p.cnic ?? x.cnic,
      phone: p.phone ?? x.phone,
      nextOfKinName: p.emergencyContact?.name ?? x.nextOfKinName,
    }));
  };
  const save = useMutation({
    mutationFn: () => {
      const body = { ...Object.fromEntries(Object.entries(f).filter(([, v]) => v !== '')), sessions: Number(f.sessions), ...flags };
      return api(entry ? `/api/dialysis/${entry._id}` : '/api/dialysis', { method: entry ? 'PATCH' : 'POST', body });
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['dialysis'] });
      showAppToast({ type: 'success', message: entry ? 'Entry updated' : 'Entry added to register' });
      onClose();
    },
  });
  const unitOptions = units.filter((u) => u.isActive || u._id === entry?.unitId);
  const grid = { display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr 1fr' } } as const;
  const sessionsOk = Number.isInteger(Number(f.sessions)) && Number(f.sessions) >= 1;
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="md" PaperProps={dialogPaperProps}>
      <FormDialogTitle title={entry ? `Edit entry #${entry.srNo}` : 'New dialysis entry'} subtitle="Same columns as the dialysis register. Sr. No. is given automatically." />
      <DialogContent sx={dialogContentSx}>
        <Stack spacing={2} sx={{ pt: 0.5 }}>
          {save.isError && <Alert severity="error">{errorMessage(save.error)}</Alert>}
          {!entry && <PatientSearch value={patient} onChange={pick} />}
          <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr 1fr 1fr' } }}>
            <TextField select required label="Unit" value={f.unitId} onChange={(e) => set('unitId', e.target.value)}>
              {unitOptions.map((u) => (
                <MenuItem key={u._id} value={u._id}>
                  {u.name}
                  {u.isActive ? '' : ' (off)'}
                </MenuItem>
              ))}
            </TextField>
            <TextField label="Visiting ID" value={f.visitingId} onChange={(e) => set('visitingId', e.target.value)} />
            <TextField label="MR No." value={f.mrNumber} onChange={(e) => set('mrNumber', e.target.value)} />
            <TextField label="Date / time of admission" type="datetime-local" value={f.admittedAt} onChange={(e) => set('admittedAt', e.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
          </Box>
          <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: '2fr 110px 2fr 1fr' } }}>
            <TextField label="Patient name" required value={f.patientName} onChange={(e) => set('patientName', e.target.value)} autoFocus={!!entry} />
            <TextField select label="S/O D/O W/O" value={f.guardianRelation} onChange={(e) => set('guardianRelation', e.target.value)}>
              <MenuItem value="">—</MenuItem>
              {RELATIONS.map((r) => (
                <MenuItem key={r} value={r}>
                  {r}
                </MenuItem>
              ))}
            </TextField>
            <TextField label="Father / husband name" value={f.guardianName} onChange={(e) => set('guardianName', e.target.value)} />
            <TextField label="Age" value={f.age} onChange={(e) => set('age', e.target.value)} />
          </Box>
          <TextField label="Address" value={f.address} onChange={(e) => set('address', e.target.value)} />
          <Box sx={grid}>
            <TextField label="CNIC" value={f.cnic} onChange={(e) => set('cnic', e.target.value)} placeholder="35202-1234567-1" />
            <TextField label="Mobile number" value={f.phone} onChange={(e) => set('phone', e.target.value)} />
            <TextField label="Vital marks" value={f.vitals} onChange={(e) => set('vitals', e.target.value)} placeholder="BP, pulse, weight…" />
          </Box>
          <Box sx={grid}>
            <TextField label="Next of kin name" value={f.nextOfKinName} onChange={(e) => set('nextOfKinName', e.target.value)} />
            <TextField label="Relation" value={f.nextOfKinRelation} onChange={(e) => set('nextOfKinRelation', e.target.value)} />
            <TextField select label="SSP / PVT" value={f.payerType} onChange={(e) => set('payerType', e.target.value)}>
              <MenuItem value="ssp">SSP (govt)</MenuItem>
              <MenuItem value="private">PVT (private)</MenuItem>
            </TextField>
          </Box>
          <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: '3fr 1fr' } }}>
            <TextField label="Any procedure" value={f.procedure} onChange={(e) => set('procedure', e.target.value)} />
            <TextField
              label="Sessions"
              type="number"
              required
              value={f.sessions}
              onChange={(e) => set('sessions', e.target.value)}
              disabled={locked}
              error={!sessionsOk}
              helperText={locked ? 'Locked: on a released cheque' : 'Govt pays per session'}
              slotProps={{ htmlInput: { min: 1 } }}
            />
          </Box>
          <Box sx={grid}>
            <TextField label="Date / time of D/C" type="datetime-local" value={f.dischargedAt} onChange={(e) => set('dischargedAt', e.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
            <TextField label="Final diagnosis" value={f.finalDiagnosis} onChange={(e) => set('finalDiagnosis', e.target.value)} />
            <TextField label="Sign (name)" value={f.signedBy} onChange={(e) => set('signedBy', e.target.value)} helperText={entry ? undefined : 'Empty = your name'} />
          </Box>
          <Paper variant="outlined" sx={{ px: 2, py: 1, borderRadius: 2 }}>
            <Typography variant="caption" color="text.secondary" fontWeight={700}>
              GOVT CLAIM STATUS
            </Typography>
            <Stack direction="row" flexWrap="wrap" columnGap={3}>
              {(Object.keys(FIELD_LABEL) as StatusField[]).map((k) => (
                <FormControlLabel
                  key={k}
                  label={FIELD_LABEL[k]}
                  disabled={k === 'chequeReleased' && locked}
                  control={<Checkbox checked={flags[k]} onChange={(e) => setFlags({ ...flags, [k]: e.target.checked })} />}
                />
              ))}
            </Stack>
            {entry?.clearanceId && entry.govtNet != null && (
              <Typography variant="body2" color="text.secondary" sx={{ pb: 0.5 }}>
                Share of cheque: {formatRs(entry.govtGross)} − tax {formatRs(entry.govtTax)} = <b>{formatRs(entry.govtNet)}</b>
              </Typography>
            )}
          </Paper>
        </Stack>
      </DialogContent>
      <DialogActions sx={dialogActionsSx}>
        <Button onClick={onClose} sx={dialogCancelBtnSx}>
          Cancel
        </Button>
        <SubmitButton loading={save.isPending} disabled={f.patientName.trim().length < 2 || !f.admittedAt || !f.unitId || !sessionsOk} onClick={() => save.mutate()}>
          {entry ? 'Save' : 'Add entry'}
        </SubmitButton>
      </DialogActions>
    </Dialog>
  );
}

// ── Cheque released (amount + tax, shared by sessions) ──────────────────

function ChequeDialog({ entries, onClose, onDone }: { entries: Entry[]; onClose: () => void; onDone: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ gross: '', taxValue: '', chequeNo: '', chequeDate: pkDate(), bank: '', note: '' });
  const [taxType, setTaxType] = useState<TaxType>('percent');
  const set = (k: keyof typeof f, v: string) => setF((x) => ({ ...x, [k]: v }));
  const sorted = [...entries].sort((a, b) => a.srNo - b.srNo);
  const gross = Number(f.gross) || 0;
  const taxValue = Number(f.taxValue) || 0;
  const split = splitCheque(sorted.map((e) => ({ id: e._id, sessions: sessionsOf(e) })), gross, taxType, taxValue);
  const taxBad = taxType === 'percent' ? taxValue > 100 : taxValue > gross && gross > 0;
  const notSubmitted = sorted.filter((e) => !e.docsSubmitted).length;
  const save = useMutation({
    mutationFn: () =>
      api('/api/dialysis/clearances', {
        body: {
          entryIds: sorted.map((e) => e._id),
          grossAmount: gross,
          taxType,
          taxValue,
          chequeNo: f.chequeNo || undefined,
          chequeDate: f.chequeDate || undefined,
          bank: f.bank || undefined,
          note: f.note || undefined,
        },
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['dialysis'] });
      showAppToast({ type: 'success', message: `Cheque recorded for ${entries.length} patients` });
      onDone();
    },
  });
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="md" PaperProps={dialogPaperProps}>
      <FormDialogTitle title="Cheque released by govt" subtitle={`${entries.length} patients · ${split.totalSessions} sessions. Amount after tax is shared by each patient's sessions.`} />
      <DialogContent sx={dialogContentSx}>
        <Stack spacing={2} sx={{ pt: 0.5 }}>
          {save.isError && <Alert severity="error">{errorMessage(save.error)}</Alert>}
          {notSubmitted > 0 && <Alert severity="warning">{notSubmitted} selected patient(s) are not marked “Docs submitted”.</Alert>}
          <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: '1fr auto 1fr' }, alignItems: 'start' }}>
            <TextField label="Cheque total (Rs.)" type="number" required autoFocus value={f.gross} onChange={(e) => set('gross', e.target.value)} helperText="Total for all these patients' sessions" />
            <ToggleButtonGroup size="small" exclusive value={taxType} onChange={(_, v) => v && setTaxType(v)} sx={{ mt: 1 }}>
              <ToggleButton value="percent">Tax %</ToggleButton>
              <ToggleButton value="fixed">Tax Rs.</ToggleButton>
            </ToggleButtonGroup>
            <TextField
              label={taxType === 'percent' ? 'Tax (%)' : 'Tax (Rs.)'}
              type="number"
              value={f.taxValue}
              onChange={(e) => set('taxValue', e.target.value)}
              error={taxBad}
              helperText={taxBad ? 'Tax is more than the cheque' : 'Deducted by govt; 0 if none'}
            />
          </Box>
          <Box sx={{ display: 'grid', gap: 1, gridTemplateColumns: { xs: '1fr 1fr', sm: 'repeat(4, 1fr)' } }}>
            {[
              ['Cheque total', formatRs(split.gross)],
              ['Tax deducted', formatRs(split.tax)],
              ['Received (net)', formatRs(split.net)],
              ['Per session (net)', formatRs(split.perSessionNet)],
            ].map(([k, v]) => (
              <Paper key={k} variant="outlined" sx={{ p: 1.25, borderRadius: 2 }}>
                <Typography variant="caption" color="text.secondary">
                  {k}
                </Typography>
                <Typography fontWeight={800}>{v}</Typography>
              </Paper>
            ))}
          </Box>
          <Paper variant="outlined" sx={{ borderRadius: 2, maxHeight: 260, overflow: 'auto' }}>
            <Table size="small" stickyHeader>
              <TableHead>
                <TableRow>
                  {['Sr', 'Patient', 'Unit', 'Sessions', 'Gross', 'Tax', 'Net'].map((h) => (
                    <TableCell key={h} sx={{ fontWeight: 700 }}>
                      {h}
                    </TableCell>
                  ))}
                </TableRow>
              </TableHead>
              <TableBody>
                {sorted.map((e, i) => (
                  <TableRow key={e._id}>
                    <TableCell>{e.srNo}</TableCell>
                    <TableCell>
                      {e.patientName}
                      {e.payerType === 'private' ? ' (PVT)' : ''}
                    </TableCell>
                    <TableCell>{dash(e.unitName)}</TableCell>
                    <TableCell>{sessionsOf(e)}</TableCell>
                    <TableCell>{formatRs(split.rows[i].gross)}</TableCell>
                    <TableCell>{formatRs(split.rows[i].tax)}</TableCell>
                    <TableCell sx={{ fontWeight: 700 }}>{formatRs(split.rows[i].net)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Paper>
          <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr 1fr' } }}>
            <TextField label="Cheque no." value={f.chequeNo} onChange={(e) => set('chequeNo', e.target.value)} />
            <TextField label="Cheque date" type="date" value={f.chequeDate} onChange={(e) => set('chequeDate', e.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
            <TextField label="Bank" value={f.bank} onChange={(e) => set('bank', e.target.value)} />
          </Box>
          <TextField label="Note" value={f.note} onChange={(e) => set('note', e.target.value)} />
        </Stack>
      </DialogContent>
      <DialogActions sx={dialogActionsSx}>
        <Button onClick={onClose} sx={dialogCancelBtnSx}>
          Cancel
        </Button>
        <SubmitButton loading={save.isPending} disabled={!(gross > 0) || taxBad} onClick={() => save.mutate()}>
          Record cheque
        </SubmitButton>
      </DialogActions>
    </Dialog>
  );
}

// ── Register tab ─────────────────────────────────────────────────────────

function RegisterTab() {
  const qc = useQueryClient();
  const { data: units = [] } = useUnits();
  const [q, setQ] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [unitId, setUnitId] = useState('');
  const [stage, setStage] = useState<'all' | Stage>('all');
  const [payer, setPayer] = useState<'all' | 'ssp' | 'private'>('all');
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<Map<string, Entry>>(new Map());
  const [editing, setEditing] = useState<Entry | null>(null);
  const [adding, setAdding] = useState(false);
  const [managing, setManaging] = useState(false);
  const [cheque, setCheque] = useState(false);
  const [menu, setMenu] = useState<HTMLElement | null>(null);
  const params = new URLSearchParams({ q, from, to, unitId, stage, payer, page: String(page), limit: String(PAGE_SIZE) });
  const { data, isFetching, isError, error } = useQuery({
    queryKey: ['dialysis', 'entries', params.toString()],
    queryFn: () => api<ListResult>(`/api/dialysis?${params}`),
    placeholderData: keepPreviousData,
  });
  const del = useMutation({
    mutationFn: (id: string) => api(`/api/dialysis/${id}`, { method: 'DELETE' }),
    onSuccess: () => (void qc.invalidateQueries({ queryKey: ['dialysis'] }), showAppToast({ type: 'success', message: 'Entry deleted' })),
    onError: (e) => showAppToast({ type: 'error', message: errorMessage(e) }),
  });
  const bulk = useMutation({
    mutationFn: (v: { field: StatusField; value: boolean }) => api<{ updated: number; skipped: number }>('/api/dialysis/bulk', { body: { entryIds: [...selected.keys()], ...v } }),
    onSuccess: (r, v) => {
      void qc.invalidateQueries({ queryKey: ['dialysis'] });
      setSelected(new Map());
      showAppToast({
        type: 'success',
        message: `${FIELD_LABEL[v.field]} ${v.value ? 'marked' : 'unmarked'} for ${r.updated} patient(s)${r.skipped ? ` · ${r.skipped} skipped (on a recorded cheque; undo it in Govt cheques)` : ''}`,
      });
    },
    onError: (e) => showAppToast({ type: 'error', message: errorMessage(e) }),
  });
  const rows = data?.rows ?? [];
  const allOnPage = rows.length > 0 && rows.every((r) => selected.has(r._id));
  const toggle = (r: Entry) =>
    setSelected((m) => {
      const n = new Map(m);
      if (n.has(r._id)) n.delete(r._id);
      else n.set(r._id, r);
      return n;
    });
  const toggleAll = () =>
    setSelected((m) => {
      const n = new Map(m);
      rows.forEach((r) => (allOnPage ? n.delete(r._id) : n.set(r._id, r)));
      return n;
    });
  const filter = <T,>(setter: (v: T) => void) => (v: T) => (setter(v), setPage(0));
  const picked = [...selected.values()];
  const pickedReleased = picked.filter((e) => e.chequeReleased).length;
  const doBulk = (field: StatusField, value: boolean) => (setMenu(null), bulk.mutate({ field, value }));
  const counts = data?.stageCounts;

  return (
    <>
      <TablePageShell
        title="Dialysis register"
        subtitle={counts ? `${counts.not_scanned} not scanned · ${counts.scanned} scanned · ${counts.submitted} awaiting cheque · ${counts.released} cheque released` : ' '}
        action={
          <Stack direction="row" spacing={1}>
            <Button variant="outlined" startIcon={<SettingsOutlinedIcon />} onClick={() => setManaging(true)}>
              Units
            </Button>
            <Button variant="contained" startIcon={<AddOutlinedIcon />} onClick={() => setAdding(true)}>
              New entry
            </Button>
          </Stack>
        }
        fetching={isFetching}
        error={isError ? <Alert severity="error" sx={{ m: 2 }}>{errorMessage(error)}</Alert> : null}
        toolbar={
          <>
            <SearchField value={q} onChange={filter(setQ)} placeholder="Name, MR, CNIC, mobile, Sr…" />
            <TextField size="small" select label="Unit" value={unitId} onChange={(e) => filter(setUnitId)(e.target.value)} sx={{ minWidth: 120 }}>
              <MenuItem value="">All units</MenuItem>
              {units.map((u) => (
                <MenuItem key={u._id} value={u._id}>
                  {u.name}
                  {u.isActive ? '' : ' (off)'}
                </MenuItem>
              ))}
            </TextField>
            <TextField size="small" select label="Status" value={stage} onChange={(e) => filter(setStage)(e.target.value as typeof stage)} sx={{ minWidth: 200 }}>
              <MenuItem value="all">All</MenuItem>
              {(Object.keys(STAGE_LABEL) as Stage[]).map((s) => (
                <MenuItem key={s} value={s}>
                  {STAGE_LABEL[s]}
                  {counts ? ` (${counts[s]})` : ''}
                </MenuItem>
              ))}
            </TextField>
            <TextField size="small" select label="SSP / PVT" value={payer} onChange={(e) => filter(setPayer)(e.target.value as typeof payer)} sx={{ minWidth: 110 }}>
              <MenuItem value="all">All</MenuItem>
              <MenuItem value="ssp">SSP</MenuItem>
              <MenuItem value="private">PVT</MenuItem>
            </TextField>
            <TextField size="small" type="date" label="From" value={from} onChange={(e) => filter(setFrom)(e.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
            <TextField size="small" type="date" label="To" value={to} onChange={(e) => filter(setTo)(e.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
            <Box sx={{ flex: 1 }} />
            {selected.size > 0 && (
              <Stack direction="row" spacing={1} alignItems="center">
                <Typography variant="body2" fontWeight={700}>
                  {selected.size} selected · {picked.reduce((s, e) => s + sessionsOf(e), 0)} sessions
                </Typography>
                <Button size="small" onClick={() => setSelected(new Map())}>
                  Clear
                </Button>
                <Button size="small" variant="contained" endIcon={<KeyboardArrowDownIcon />} disabled={bulk.isPending} onClick={(e) => setMenu(e.currentTarget)}>
                  Change status
                </Button>
              </Stack>
            )}
          </>
        }
        pager={<TablePager page={page} rowsPerPage={PAGE_SIZE} total={data?.total ?? 0} onPageChange={setPage} />}
      >
        <TableHead sx={tableSx.head}>
          <TableRow>
            <TableCell padding="checkbox">
              <Tooltip title="Select all on this page">
                <span>
                  <Checkbox size="small" checked={allOnPage} indeterminate={!allOnPage && rows.some((r) => selected.has(r._id))} disabled={rows.length === 0} onChange={toggleAll} />
                </span>
              </Tooltip>
            </TableCell>
            {['Sr', 'Unit', 'Visiting ID', 'MR No.', 'Admitted', 'Patient', 'Age', 'Address', 'CNIC / Mobile', 'Vital marks', 'Next of kin', 'Procedure', 'SSP/PVT', 'Sessions', 'D/C', 'Final diagnosis', 'Sign', 'Scanned', 'Submitted', 'Cheque', ''].map((h) => (
              <TableCell key={h}>{h}</TableCell>
            ))}
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.map((r) => (
            <TableRow key={r._id} sx={tableSx.row} selected={selected.has(r._id)}>
              <TableCell padding="checkbox">
                <Checkbox size="small" checked={selected.has(r._id)} onChange={() => toggle(r)} />
              </TableCell>
              <TableCell sx={{ fontWeight: 800 }}>{r.srNo}</TableCell>
              <TableCell sx={{ whiteSpace: 'nowrap' }}>{dash(r.unitName)}</TableCell>
              <TableCell>{dash(r.visitingId)}</TableCell>
              <TableCell>{dash(r.mrNumber)}</TableCell>
              <TableCell sx={{ whiteSpace: 'nowrap' }}>{formatPkDateTime(r.admittedAt)}</TableCell>
              <TableCell sx={{ minWidth: 160 }}>
                <Typography fontWeight={700} fontSize="inherit">
                  {r.patientName}
                </Typography>
                {r.guardianName && (
                  <Typography variant="caption" color="text.secondary">
                    {r.guardianRelation ?? 'S/O'} {r.guardianName}
                  </Typography>
                )}
              </TableCell>
              <TableCell>{dash(r.age)}</TableCell>
              <TableCell sx={{ minWidth: 140 }}>{dash(r.address)}</TableCell>
              <TableCell sx={{ whiteSpace: 'nowrap' }}>
                {dash(r.cnic)}
                {r.phone && (
                  <Typography variant="caption" color="text.secondary" display="block">
                    {r.phone}
                  </Typography>
                )}
              </TableCell>
              <TableCell sx={{ minWidth: 120 }}>{dash(r.vitals)}</TableCell>
              <TableCell sx={{ minWidth: 120 }}>
                {dash(r.nextOfKinName)}
                {r.nextOfKinRelation && (
                  <Typography variant="caption" color="text.secondary" display="block">
                    {r.nextOfKinRelation}
                  </Typography>
                )}
              </TableCell>
              <TableCell sx={{ minWidth: 120 }}>{dash(r.procedure)}</TableCell>
              <TableCell>
                <Chip size="small" sx={chipSx} label={r.payerType === 'ssp' ? 'SSP' : 'PVT'} color={r.payerType === 'ssp' ? 'primary' : 'default'} />
              </TableCell>
              <TableCell align="center" sx={{ fontWeight: 800 }}>
                {sessionsOf(r)}
              </TableCell>
              <TableCell sx={{ whiteSpace: 'nowrap' }}>{r.dischargedAt ? formatPkDateTime(r.dischargedAt) : '—'}</TableCell>
              <TableCell sx={{ minWidth: 140 }}>{dash(r.finalDiagnosis)}</TableCell>
              <TableCell>{dash(r.signedBy)}</TableCell>
              <TableCell align="center">
                <Tick on={r.docsScanned} />
              </TableCell>
              <TableCell align="center">
                <Tick on={r.docsSubmitted} />
              </TableCell>
              <TableCell sx={{ whiteSpace: 'nowrap' }}>
                <Stack direction="row" spacing={0.75} alignItems="center">
                  <Tick on={r.chequeReleased} />
                  {r.govtNet != null && (
                    <Tooltip title={`Gross ${formatRs(r.govtGross)} − tax ${formatRs(r.govtTax)}`}>
                      <Typography fontSize="inherit" fontWeight={700}>
                        {formatRs(r.govtNet)}
                      </Typography>
                    </Tooltip>
                  )}
                </Stack>
              </TableCell>
              <TableCell sx={{ whiteSpace: 'nowrap' }}>
                <Stack direction="row" spacing={0.75}>
                  <IconButton size="small" sx={actionBtnSx} onClick={() => setEditing(r)}>
                    <EditOutlinedIcon fontSize="small" />
                  </IconButton>
                  <IconButton size="small" sx={actionBtnSx} disabled={!!r.clearanceId || del.isPending} onClick={() => window.confirm(`Delete entry #${r.srNo} (${r.patientName})?`) && del.mutate(r._id)}>
                    <DeleteOutlineIcon fontSize="small" />
                  </IconButton>
                </Stack>
              </TableCell>
            </TableRow>
          ))}
          {rows.length === 0 && !isFetching && (
            <TableRow>
              <TableCell colSpan={22} align="center" sx={{ color: 'text.secondary', py: 5 }}>
                No entries.
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </TablePageShell>
      <Menu anchorEl={menu} open={!!menu} onClose={() => setMenu(null)}>
        <ListSubheader>Docs scanned</ListSubheader>
        <MenuItem onClick={() => doBulk('docsScanned', true)}>Mark scanned</MenuItem>
        <MenuItem onClick={() => doBulk('docsScanned', false)}>Unmark scanned</MenuItem>
        <ListSubheader>Docs submitted</ListSubheader>
        <MenuItem onClick={() => doBulk('docsSubmitted', true)}>Mark submitted</MenuItem>
        <MenuItem onClick={() => doBulk('docsSubmitted', false)}>Unmark submitted</MenuItem>
        <ListSubheader>Cheque released</ListSubheader>
        <MenuItem disabled={pickedReleased > 0} onClick={() => (setMenu(null), setCheque(true))}>
          <PaidOutlinedIcon fontSize="small" sx={{ mr: 1 }} />
          Cheque released… (enter amount & tax)
        </MenuItem>
        {pickedReleased > 0 && (
          <MenuItem disabled sx={{ fontSize: 12, whiteSpace: 'normal', maxWidth: 300 }}>
            {pickedReleased} selected already have a released cheque.
          </MenuItem>
        )}
        <MenuItem onClick={() => doBulk('chequeReleased', true)}>Mark released without amount</MenuItem>
        <MenuItem onClick={() => doBulk('chequeReleased', false)}>Unmark released</MenuItem>
      </Menu>
      {(adding || editing) && <EntryDialog entry={editing ?? undefined} defaultUnit={unitId || units.find((u) => u.isActive)?._id || ''} onClose={() => (setAdding(false), setEditing(null))} />}
      {managing && <UnitsDialog onClose={() => setManaging(false)} />}
      {cheque && <ChequeDialog entries={picked} onClose={() => setCheque(false)} onDone={() => (setCheque(false), setSelected(new Map()))} />}
    </>
  );
}

// ── Govt cheques tab ─────────────────────────────────────────────────────

function ChequesTab() {
  const qc = useQueryClient();
  const [open, setOpen] = useState<string | null>(null);
  const { data = [], isFetching, isError, error } = useQuery({ queryKey: ['dialysis', 'clearances'], queryFn: () => api<Clearance[]>('/api/dialysis/clearances') });
  const undo = useMutation({
    mutationFn: (id: string) => api(`/api/dialysis/clearances/${id}`, { method: 'DELETE' }),
    onSuccess: () => (void qc.invalidateQueries({ queryKey: ['dialysis'] }), showAppToast({ type: 'success', message: 'Cheque undone; patients are back to cheque pending' })),
    onError: (e) => showAppToast({ type: 'error', message: errorMessage(e) }),
  });
  const sum = (k: 'grossAmount' | 'taxAmount' | 'netAmount') => data.reduce((s, c) => s + (c[k] ?? 0), 0);
  const patients = data.reduce((s, c) => s + c.entries.length, 0);
  const COLS = 13;
  return (
    <TablePageShell
      title="Govt cheques"
      subtitle={`${data.length} cheques · ${patients} patients · total ${formatRs(sum('grossAmount'))} − tax ${formatRs(sum('taxAmount'))} = received ${formatRs(sum('netAmount'))}`}
      fetching={isFetching}
      error={isError ? <Alert severity="error" sx={{ m: 2 }}>{errorMessage(error)}</Alert> : null}
    >
      <TableHead sx={tableSx.head}>
        <TableRow>
          {['', 'Recorded', 'Cheque no.', 'Cheque date', 'Bank', 'Patients', 'Sessions', 'Total', 'Tax', 'Received', 'Per session', 'By', ''].map((h, i) => (
            <TableCell key={i}>{h}</TableCell>
          ))}
        </TableRow>
      </TableHead>
      <TableBody>
        {data.map((c) => (
          <Fragment key={c._id}>
            <TableRow sx={tableSx.row}>
              <TableCell padding="checkbox">
                <IconButton size="small" onClick={() => setOpen(open === c._id ? null : c._id)}>
                  {open === c._id ? <KeyboardArrowUpIcon fontSize="small" /> : <KeyboardArrowDownIcon fontSize="small" />}
                </IconButton>
              </TableCell>
              <TableCell sx={{ whiteSpace: 'nowrap' }}>{formatPkDateTime(c.createdAt)}</TableCell>
              <TableCell sx={{ fontWeight: 700 }}>{dash(c.chequeNo)}</TableCell>
              <TableCell>{dash(c.chequeDate)}</TableCell>
              <TableCell>{dash(c.bank)}</TableCell>
              <TableCell>{c.entries.length}</TableCell>
              <TableCell>{c.totalSessions ?? '—'}</TableCell>
              <TableCell sx={{ whiteSpace: 'nowrap' }}>{formatRs(c.grossAmount)}</TableCell>
              <TableCell sx={{ whiteSpace: 'nowrap' }}>
                {formatRs(c.taxAmount)}
                {c.taxType === 'percent' && c.taxValue ? ` (${c.taxValue}%)` : ''}
              </TableCell>
              <TableCell sx={{ fontWeight: 800, whiteSpace: 'nowrap' }}>{formatRs(c.netAmount)}</TableCell>
              <TableCell sx={{ whiteSpace: 'nowrap' }}>{c.perSessionNet != null ? formatRs(c.perSessionNet) : '—'}</TableCell>
              <TableCell>{dash(c.createdByName)}</TableCell>
              <TableCell>
                <Button size="small" color="error" disabled={undo.isPending} onClick={() => window.confirm(`Undo this cheque? ${c.entries.length} patients go back to cheque pending.`) && undo.mutate(c._id)}>
                  Undo
                </Button>
              </TableCell>
            </TableRow>
            <TableRow>
              <TableCell colSpan={COLS} sx={{ p: 0, border: 0 }}>
                <Collapse in={open === c._id} unmountOnExit>
                  <Box sx={{ px: 6, py: 1.5 }}>
                    {c.note && (
                      <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
                        Note: {c.note}
                      </Typography>
                    )}
                    <Table size="small">
                      <TableHead>
                        <TableRow>
                          {['Sr', 'Patient', 'MR', 'Unit', 'Admitted', 'Sessions', 'Gross', 'Tax', 'Net'].map((h) => (
                            <TableCell key={h} sx={{ fontWeight: 700 }}>
                              {h}
                            </TableCell>
                          ))}
                        </TableRow>
                      </TableHead>
                      <TableBody>
                        {c.entries.map((e) => (
                          <TableRow key={e.srNo}>
                            <TableCell>{e.srNo}</TableCell>
                            <TableCell>{e.patientName}</TableCell>
                            <TableCell>{dash(e.mrNumber)}</TableCell>
                            <TableCell>{dash(e.unitName)}</TableCell>
                            <TableCell sx={{ whiteSpace: 'nowrap' }}>{formatPkDateTime(e.admittedAt)}</TableCell>
                            <TableCell>{e.sessions}</TableCell>
                            <TableCell>{formatRs(e.gross)}</TableCell>
                            <TableCell>{formatRs(e.tax)}</TableCell>
                            <TableCell sx={{ fontWeight: 700 }}>{formatRs(e.net)}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </Box>
                </Collapse>
              </TableCell>
            </TableRow>
          </Fragment>
        ))}
        {data.length === 0 && !isFetching && (
          <TableRow>
            <TableCell colSpan={COLS} align="center" sx={{ color: 'text.secondary', py: 5 }}>
              No cheques recorded yet. In the register, select patients → Change status → Cheque released.
            </TableCell>
          </TableRow>
        )}
      </TableBody>
    </TablePageShell>
  );
}

/** Dialysis register (paper register columns), units, govt claim status and cheques. */
export default function DialysisPage() {
  const theme = useTheme();
  const [tab, setTab] = useState<'register' | 'cheques'>('register');
  return (
    <Stack spacing={2} sx={{ pb: 2 }}>
      <Tabs
        value={tab}
        onChange={(_, v) => setTab(v)}
        sx={{
          minHeight: 0,
          alignSelf: 'flex-start',
          bgcolor: alpha(theme.palette.text.primary, 0.05),
          borderRadius: 99,
          p: '4px',
          '& .MuiTabs-indicator': { height: '100%', borderRadius: 99, bgcolor: 'background.paper', boxShadow: theme.shadows[2], zIndex: 0 },
          '& .MuiTab-root': { zIndex: 1, minHeight: 0, py: 0.85, px: 2.2, borderRadius: 99, textTransform: 'none', fontWeight: 600 },
        }}
      >
        <Tab value="register" disableRipple label="Register" />
        <Tab value="cheques" disableRipple label="Govt cheques" />
      </Tabs>
      {tab === 'register' ? <RegisterTab /> : <ChequesTab />}
    </Stack>
  );
}
