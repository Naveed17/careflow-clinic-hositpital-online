'use client';

import AddOutlinedIcon from '@mui/icons-material/AddOutlined';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import PrintOutlinedIcon from '@mui/icons-material/PrintOutlined';
import { Alert, Box, Button, Chip, Dialog, DialogActions, DialogContent, IconButton, MenuItem, Stack, Switch, FormControlLabel, TextField, Tooltip, Typography } from '@mui/material';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { FormDialogTitle, SubmitButton, dialogActionsSx, dialogCancelBtnSx, dialogContentSx, dialogPaperProps } from '@/components/DialogUI';
import { TableBody, TableCell, TableHead, TablePageShell, TableRow, actionBtnSx, tableSx } from '@/components/TableUI';
import { TableRowsSkeleton } from '@/components/LoadingUI';
import { showAppToast } from '@/components/AppToast';
import { useBusinessSettings } from '@/features/opd/queries';
import { printHtml } from '@/features/opd/printToken';
import { api, errorMessage } from '@/lib/api-client';
import { ATTENDANCE_STATUSES, DUTY_SHIFTS, DUTY_SHIFT_LABEL, LEAVE_TYPES, type AttendanceStatus, type DutyShift } from '@/lib/hr';
import { formatRs, PAYMENT_METHOD_LABEL, type PaymentMethod } from '@/lib/money';
import { pkDate } from '@/lib/tz';
import { salarySlipHtml } from './printSalarySlip';
import { DevicesDialog, MarkFromPunchesDialog } from './DevicesDialog';
import type { AdvanceView, AttendanceRow, LeaveView, PayrollView, RosterView, StaffView } from './types';
import { PhoneField, CnicField } from '@/components/PkFields';

const METHODS = ['cash', 'bank', 'easypaisa', 'jazzcash', 'cheque'] as const;
const STATUS_LABEL: Record<AttendanceStatus, string> = { present: 'Present', late: 'Late', half_day: 'Half day', absent: 'Absent', leave: 'Leave' };
const STATUS_COLOR: Record<AttendanceStatus, 'success' | 'warning' | 'info' | 'error' | 'secondary'> = {
  present: 'success',
  late: 'warning',
  half_day: 'info',
  absent: 'error',
  leave: 'secondary',
};
const emptyRow = (cols: number, text: string) => (
  <TableRow>
    <TableCell colSpan={cols} align="center" sx={{ py: 5, color: 'text.secondary' }}>
      {text}
    </TableCell>
  </TableRow>
);
export const useStaffList = () => useQuery({ queryKey: ['staff'], queryFn: () => api<StaffView[]>('/api/staff?all=1') });

/* ── Staff records ───────────────────────────────────────── */

function StaffDialog({ staff, onClose }: { staff: StaffView | null; onClose: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState({
    name: staff?.name ?? '',
    designation: staff?.designation ?? '',
    phone: staff?.phone ?? '',
    cnic: staff?.cnic ?? '',
    address: staff?.address ?? '',
    joinDate: staff?.joinDate ?? '',
    salary: staff ? String(staff.salary) : '',
    defaultShift: staff?.defaultShift ?? 'morning',
    deviceUserId: staff?.deviceUserId ?? '',
    overtimeRate: staff?.overtimeRate ? String(staff.overtimeRate) : '',
    isActive: staff?.isActive ?? true,
  });
  const save = useMutation({
    mutationFn: () => {
      const body = { ...f, salary: Number(f.salary || 0), joinDate: f.joinDate || undefined, deviceUserId: f.deviceUserId.trim(), overtimeRate: Number(f.overtimeRate || 0) };
      return staff ? api(`/api/staff/${staff._id}`, { method: 'PATCH', body }) : api('/api/staff', { body });
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['staff'] });
      showAppToast({ type: 'success', message: staff ? 'Staff updated' : 'Staff added' });
      onClose();
    },
  });
  const set = (k: keyof typeof f, v: string | boolean) => setF((x) => ({ ...x, [k]: v }));
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm" PaperProps={dialogPaperProps}>
      <FormDialogTitle title={staff ? 'Edit staff' : 'Add staff'} subtitle="Salary is monthly. Logins are made on the Users page." />
      <DialogContent sx={dialogContentSx}>
        <Stack spacing={2} sx={{ pt: 0.5 }}>
          {save.isError && <Alert severity="error">{errorMessage(save.error)}</Alert>}
          <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' } }}>
            <TextField label="Name" required autoFocus value={f.name} onChange={(e) => set('name', e.target.value)} />
            <TextField label="Designation" value={f.designation} onChange={(e) => set('designation', e.target.value)} placeholder="Staff nurse" />
            <TextField label="Monthly salary (Rs)" type="number" value={f.salary} onChange={(e) => set('salary', e.target.value)} />
            <TextField select label="Usual shift" value={f.defaultShift} onChange={(e) => set('defaultShift', e.target.value)}>
              {DUTY_SHIFTS.map((s) => (
                <MenuItem key={s} value={s}>
                  {DUTY_SHIFT_LABEL[s]}
                </MenuItem>
              ))}
            </TextField>
            <PhoneField label="Phone" value={f.phone} onChange={(v) => set('phone', v)} />
            <CnicField label="CNIC" value={f.cnic} onChange={(v) => set('cnic', v)} />
            <TextField label="Joined on" type="date" value={f.joinDate} onChange={(e) => set('joinDate', e.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
            <TextField label="Address" value={f.address} onChange={(e) => set('address', e.target.value)} />
            <TextField label="Device no. (biometric)" value={f.deviceUserId} onChange={(e) => set('deviceUserId', e.target.value.replace(/\D/g, ''))} helperText="Enrolment number on the attendance machine" />
            <TextField label="Overtime Rs / hour" type="number" value={f.overtimeRate} onChange={(e) => set('overtimeRate', e.target.value)} helperText="0 = overtime not paid" />
          </Box>
          {staff && <FormControlLabel control={<Switch checked={f.isActive} onChange={(e) => set('isActive', e.target.checked)} />} label="Active" />}
        </Stack>
      </DialogContent>
      <DialogActions sx={dialogActionsSx}>
        <Button onClick={onClose} sx={dialogCancelBtnSx}>
          Cancel
        </Button>
        <SubmitButton loading={save.isPending} disabled={f.name.trim().length < 2} onClick={() => save.mutate()}>
          Save
        </SubmitButton>
      </DialogActions>
    </Dialog>
  );
}

export function StaffListTab() {
  const { data = [], isLoading, isFetching, isError, error } = useStaffList();
  const [dlg, setDlg] = useState<StaffView | null | 'new'>(null);
  const active = data.filter((s) => s.isActive);
  return (
    <>
      <TablePageShell
        title="Staff"
        subtitle={`${active.length} active · monthly salaries ${formatRs(active.reduce((s, x) => s + x.salary, 0))}`}
        fetching={isFetching && !isLoading}
        action={
          <Button variant="contained" startIcon={<AddOutlinedIcon />} onClick={() => setDlg('new')}>
            Add staff
          </Button>
        }
        error={isError ? <Alert severity="error" sx={{ m: 2 }}>{errorMessage(error)}</Alert> : null}
      >
        <TableHead sx={tableSx.head}>
          <TableRow>
            <TableCell>Name</TableCell>
            <TableCell>Designation</TableCell>
            <TableCell>Phone</TableCell>
            <TableCell>Usual shift</TableCell>
            <TableCell align="right">Salary</TableCell>
            <TableCell align="right" />
          </TableRow>
        </TableHead>
        <TableBody>
          {isLoading
            ? <TableRowsSkeleton cols={6} rows={4} />
            : data.length === 0
              ? emptyRow(6, 'No staff yet. Add nurses, ward boys, receptionists…')
              : data.map((s) => (
                  <TableRow key={s._id} hover sx={{ ...tableSx.row, opacity: s.isActive ? 1 : 0.5 }}>
                    <TableCell sx={{ fontWeight: 800 }}>{s.name}</TableCell>
                    <TableCell>{s.designation ?? '—'}</TableCell>
                    <TableCell>{s.phone ?? '—'}</TableCell>
                    <TableCell>{DUTY_SHIFT_LABEL[s.defaultShift]}</TableCell>
                    <TableCell align="right" sx={{ fontWeight: 800 }}>
                      {formatRs(s.salary)}
                    </TableCell>
                    <TableCell align="right">
                      <IconButton size="small" sx={actionBtnSx} onClick={() => setDlg(s)}>
                        <EditOutlinedIcon fontSize="small" />
                      </IconButton>
                    </TableCell>
                  </TableRow>
                ))}
        </TableBody>
      </TablePageShell>
      {dlg && <StaffDialog staff={dlg === 'new' ? null : dlg} onClose={() => setDlg(null)} />}
    </>
  );
}

/* ── Attendance ──────────────────────────────────────────── */

export function AttendanceTab() {
  const qc = useQueryClient();
  const today = pkDate();
  const [date, setDate] = useState(today);
  const { data = [], isLoading, isError, error } = useQuery({ queryKey: ['attendance', date], queryFn: () => api<AttendanceRow[]>(`/api/staff/attendance?date=${date}`) });
  const [edits, setEdits] = useState<Record<string, AttendanceStatus>>({});
  const statusOf = (r: AttendanceRow) => edits[r.staffId] ?? r.status;
  const [importing, setImporting] = useState(false);
  const [machines, setMachines] = useState(false);
  const [marking, setMarking] = useState(false);
  const save = useMutation({
    mutationFn: (all: boolean) =>
      api('/api/staff/attendance', {
        body: {
          date,
          entries: data
            .filter((r) => all || edits[r.staffId])
            .map((r) => ({ staffId: r.staffId, status: all ? (statusOf(r) ?? 'present') : edits[r.staffId] })),
        },
      }),
    onSuccess: () => {
      setEdits({});
      void qc.invalidateQueries({ queryKey: ['attendance', date] });
      showAppToast({ type: 'success', message: 'Attendance saved' });
    },
  });
  const counts = ATTENDANCE_STATUSES.map((s) => [s, data.filter((r) => statusOf(r) === s).length] as const);
  return (
    <>
    {importing && <PunchImportDialog onClose={() => setImporting(false)} onDone={() => void qc.invalidateQueries({ queryKey: ['attendance'] })} />}
    {machines && <DevicesDialog onClose={() => setMachines(false)} />}
    {marking && <MarkFromPunchesDialog onClose={() => setMarking(false)} onDone={() => void qc.invalidateQueries({ queryKey: ['attendance'] })} />}
    <TablePageShell
      title="Attendance"
      subtitle={counts.map(([s, n]) => `${STATUS_LABEL[s]} ${n}`).join(' · ')}
      toolbar={
        <Stack direction="row" spacing={1.5} alignItems="center" flexWrap="wrap" useFlexGap>
          <TextField size="small" type="date" label="Date" value={date} onChange={(e) => (setDate(e.target.value || today), setEdits({}))} slotProps={{ inputLabel: { shrink: true }, htmlInput: { max: today } }} />
          <Button variant="outlined" disabled={save.isPending || data.length === 0} onClick={() => save.mutate(true)}>
            Save all (unmarked = present)
          </Button>
          <Button variant="outlined" onClick={() => setImporting(true)}>
            Import from device
          </Button>
          <Button variant="outlined" onClick={() => setMarking(true)}>
            Mark from punches
          </Button>
          <Button variant="outlined" onClick={() => setMachines(true)}>
            Machines (live)
          </Button>
          {Object.keys(edits).length > 0 && (
            <Button variant="contained" disabled={save.isPending} onClick={() => save.mutate(false)}>
              Save {Object.keys(edits).length} change(s)
            </Button>
          )}
        </Stack>
      }
      error={isError || save.isError ? <Alert severity="error" sx={{ m: 2 }}>{errorMessage(error ?? save.error)}</Alert> : null}
    >
      <TableHead sx={tableSx.head}>
        <TableRow>
          <TableCell>Staff</TableCell>
          <TableCell>Duty</TableCell>
          <TableCell>Status</TableCell>
        </TableRow>
      </TableHead>
      <TableBody>
        {isLoading
          ? <TableRowsSkeleton cols={3} rows={4} />
          : data.length === 0
            ? emptyRow(3, 'Add staff first.')
            : data.map((r) => (
                <TableRow key={r.staffId} sx={tableSx.row}>
                  <TableCell>
                    <Typography fontWeight={800}>{r.name}</Typography>
                    <Typography variant="caption" color="text.secondary">
                      {r.designation}
                    </Typography>
                  </TableCell>
                  <TableCell>
                    {DUTY_SHIFT_LABEL[r.shift]}
                    {(r.timeIn || r.timeOut) && (
                      <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                        {r.timeIn ?? '—'} → {r.timeOut ?? '—'}
                        {r.lateMinutes ? ` · ${r.lateMinutes} min late` : ''}
                        {r.overtimeMinutes ? ` · OT ${r.overtimeMinutes} min` : ''}
                        {r.source === 'biometric' ? ' · device' : ''}
                      </Typography>
                    )}
                  </TableCell>
                  <TableCell>
                    <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap>
                      {ATTENDANCE_STATUSES.map((s) => (
                        <Chip
                          key={s}
                          size="small"
                          label={STATUS_LABEL[s]}
                          color={statusOf(r) === s ? STATUS_COLOR[s] : 'default'}
                          variant={statusOf(r) === s ? 'filled' : 'outlined'}
                          onClick={() => setEdits((e) => ({ ...e, [r.staffId]: s }))}
                        />
                      ))}
                      {!statusOf(r) && <Typography variant="caption" color="text.secondary" sx={{ alignSelf: 'center' }}>not marked</Typography>}
                    </Stack>
                  </TableCell>
                </TableRow>
              ))}
      </TableBody>
    </TablePageShell>
    </>
  );
}

/* ── Biometric import (phase 11) ─────────────────────────── */

type ImportResult = { punches: number; saved: number; duplicates: number; skippedLines: number; unknownDeviceIds: string[]; from: string; to: string };
type ApplyResult = { present: number; late: number; half_day: number; absent: number; kept: number; off: number; pending: number };

function PunchImportDialog({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [text, setText] = useState('');
  const [result, setResult] = useState<ImportResult | null>(null);
  const [range, setRange] = useState({ from: '', to: '' });
  const [applied, setApplied] = useState<ApplyResult | null>(null);
  const imp = useMutation({
    mutationFn: () => api<ImportResult>('/api/staff/punches/import', { body: { text } }),
    onSuccess: (r) => (setResult(r), setRange({ from: r.from, to: r.to > pkDate() ? pkDate() : r.to })),
  });
  const apply = useMutation({
    mutationFn: () => api<ApplyResult>('/api/staff/punches/apply', { body: range }),
    onSuccess: (r) => (setApplied(r), onDone()),
  });
  const readFile = (file?: File) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setText(String(reader.result ?? ''));
    reader.readAsText(file);
  };
  const err = imp.error ?? apply.error;
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm" PaperProps={dialogPaperProps}>
      <FormDialogTitle title="Import from attendance machine" subtitle="Export the attendance log from the device (USB / software) as text or CSV, then load it here." />
      <DialogContent sx={dialogContentSx}>
        <Stack spacing={2} sx={{ pt: 0.5 }}>
          {err && <Alert severity="error">{errorMessage(err)}</Alert>}
          {!result && (
            <>
              <Button variant="outlined" component="label">
                Choose file
                <input hidden type="file" accept=".txt,.csv,.dat,.log,text/plain" onChange={(e) => readFile(e.target.files?.[0])} />
              </Button>
              <TextField label="…or paste the log" multiline minRows={6} value={text} onChange={(e) => setText(e.target.value)} placeholder={'101\t2026-11-29 08:04:12\n101\t2026-11-29 14:02:40'} slotProps={{ htmlInput: { style: { fontFamily: 'monospace', fontSize: 12 } } }} />
              <Typography variant="caption" color="text.secondary">
                {text ? `${text.split(/\r?\n/).filter(Boolean).length} lines loaded.` : 'Each line: device user number, date and time.'} Staff are matched by their device number (Staff → edit).
              </Typography>
            </>
          )}
          {result && (
            <Alert severity={result.unknownDeviceIds.length ? 'warning' : 'success'}>
              {result.punches} punches ({result.from} → {result.to}): {result.saved} new, {result.duplicates} already imported
              {result.skippedLines ? `, ${result.skippedLines} lines skipped` : ''}.
              {result.unknownDeviceIds.length ? ` Not matched to any staff: device no. ${result.unknownDeviceIds.join(', ')}.` : ''}
            </Alert>
          )}
          {result && !applied && (
            <Stack direction="row" spacing={1.5} alignItems="center">
              <TextField size="small" type="date" label="Mark attendance from" value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} slotProps={{ inputLabel: { shrink: true } }} />
              <TextField size="small" type="date" label="to" value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} slotProps={{ inputLabel: { shrink: true } }} />
            </Stack>
          )}
          {applied && (
            <Alert severity="success">
              Attendance marked: present {applied.present}, late {applied.late}, half day {applied.half_day}, absent {applied.absent}. Kept hand marks / leave {applied.kept}; off days {applied.off}
              {applied.pending ? `; ${applied.pending} duties not finished yet` : ''}.
            </Alert>
          )}
        </Stack>
      </DialogContent>
      <DialogActions sx={dialogActionsSx}>
        <Button onClick={onClose} sx={dialogCancelBtnSx}>
          {applied ? 'Close' : 'Cancel'}
        </Button>
        {!result && (
          <SubmitButton loading={imp.isPending} disabled={text.trim().length < 5} onClick={() => imp.mutate()}>
            Import
          </SubmitButton>
        )}
        {result && !applied && (
          <SubmitButton loading={apply.isPending} disabled={!range.from || !range.to} onClick={() => apply.mutate()}>
            Mark attendance
          </SubmitButton>
        )}
      </DialogActions>
    </Dialog>
  );
}

/* ── Duty roster ─────────────────────────────────────────── */

const SHIFT_SHORT: Record<DutyShift, string> = { morning: 'M', evening: 'E', night: 'N', off: 'Off' };
const SHIFT_COLOR: Record<DutyShift, 'primary' | 'warning' | 'secondary' | 'default'> = { morning: 'primary', evening: 'warning', night: 'secondary', off: 'default' };

export function RosterTab() {
  const qc = useQueryClient();
  const [from, setFrom] = useState(pkDate());
  const { data, isLoading, isError, error } = useQuery({ queryKey: ['roster', from], queryFn: () => api<RosterView>(`/api/staff/roster?from=${from}`) });
  const [edits, setEdits] = useState<Record<string, DutyShift>>({});
  const save = useMutation({
    mutationFn: () => api('/api/staff/roster', { body: { entries: Object.entries(edits).map(([k, shift]) => ({ staffId: k.split('|')[0], date: k.split('|')[1], shift })) } }),
    onSuccess: () => {
      setEdits({});
      void qc.invalidateQueries({ queryKey: ['roster'] });
      showAppToast({ type: 'success', message: 'Roster saved' });
    },
  });
  const cycle = (s: DutyShift): DutyShift => DUTY_SHIFTS[(DUTY_SHIFTS.indexOf(s) + 1) % DUTY_SHIFTS.length];
  return (
    <TablePageShell
      title="Duty roster"
      subtitle="Click a cell to change: M morning 8–2 · E evening 2–8 · N night 8pm–8am · Off"
      toolbar={
        <Stack direction="row" spacing={1.5} alignItems="center">
          <TextField size="small" type="date" label="Week from" value={from} onChange={(e) => (setFrom(e.target.value || pkDate()), setEdits({}))} slotProps={{ inputLabel: { shrink: true } }} />
          {Object.keys(edits).length > 0 && (
            <Button variant="contained" disabled={save.isPending} onClick={() => save.mutate()}>
              Save {Object.keys(edits).length} change(s)
            </Button>
          )}
        </Stack>
      }
      error={isError || save.isError ? <Alert severity="error" sx={{ m: 2 }}>{errorMessage(error ?? save.error)}</Alert> : null}
    >
      <TableHead sx={tableSx.head}>
        <TableRow>
          <TableCell>Staff</TableCell>
          {(data?.dates ?? []).map((d) => (
            <TableCell key={d} align="center" sx={{ whiteSpace: 'nowrap' }}>
              {new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', timeZone: 'UTC' })}
            </TableCell>
          ))}
        </TableRow>
      </TableHead>
      <TableBody>
        {isLoading || !data
          ? <TableRowsSkeleton cols={8} rows={4} />
          : data.staff.length === 0
            ? emptyRow(8, 'Add staff first.')
            : data.staff.map((s) => (
                <TableRow key={s.staffId} sx={tableSx.row}>
                  <TableCell sx={{ fontWeight: 800 }}>{s.name}</TableCell>
                  {data.dates.map((d, i) => {
                    const k = `${s.staffId}|${d}`;
                    const v = edits[k] ?? s.shifts[i];
                    return (
                      <TableCell key={d} align="center">
                        <Chip size="small" label={SHIFT_SHORT[v]} color={SHIFT_COLOR[v]} variant={edits[k] ? 'filled' : 'outlined'} onClick={() => setEdits((e) => ({ ...e, [k]: cycle(v) }))} sx={{ minWidth: 44 }} />
                      </TableCell>
                    );
                  })}
                </TableRow>
              ))}
      </TableBody>
    </TablePageShell>
  );
}

/* ── Leave ───────────────────────────────────────────────── */

export function LeaveTab() {
  const qc = useQueryClient();
  const { data: staff = [] } = useStaffList();
  const { data = [], isLoading, error } = useQuery({ queryKey: ['leave'], queryFn: () => api<LeaveView[]>('/api/staff/leave') });
  const [f, setF] = useState<{ staffId: string; from: string; to: string; type: string; reason: string } | null>(null);
  const create = useMutation({
    mutationFn: () => api('/api/staff/leave', { body: { ...f!, reason: f!.reason || undefined } }),
    onSuccess: () => {
      setF(null);
      void qc.invalidateQueries({ queryKey: ['leave'] });
      showAppToast({ type: 'success', message: 'Leave request added' });
    },
  });
  const decide = useMutation({
    mutationFn: ({ id, approve }: { id: string; approve: boolean }) => api(`/api/staff/leave/${id}`, { body: { approve } }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['leave'] });
      void qc.invalidateQueries({ queryKey: ['attendance'] });
    },
  });
  const err = error ?? create.error ?? decide.error;
  return (
    <TablePageShell
      title="Leave"
      subtitle={`${data.filter((l) => l.status === 'pending').length} waiting for approval. Approved days show as Leave in attendance; unpaid leave is cut from salary.`}
      action={
        <Button variant="contained" startIcon={<AddOutlinedIcon />} onClick={() => setF({ staffId: '', from: pkDate(), to: pkDate(), type: 'casual', reason: '' })}>
          Leave request
        </Button>
      }
      toolbar={
        f ? (
          <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: { xs: '1fr', md: '1.4fr 1fr 1fr 1fr 1.4fr auto auto' }, alignItems: 'center', width: '100%' }}>
            <TextField select size="small" label="Staff" value={f.staffId} onChange={(e) => setF({ ...f, staffId: e.target.value })}>
              {staff.filter((s) => s.isActive).map((s) => (
                <MenuItem key={s._id} value={s._id}>
                  {s.name}
                </MenuItem>
              ))}
            </TextField>
            <TextField size="small" type="date" label="From" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} slotProps={{ inputLabel: { shrink: true } }} />
            <TextField size="small" type="date" label="To" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} slotProps={{ inputLabel: { shrink: true } }} />
            <TextField select size="small" label="Type" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })} sx={{ textTransform: 'capitalize' }}>
              {LEAVE_TYPES.map((t) => (
                <MenuItem key={t} value={t} sx={{ textTransform: 'capitalize' }}>
                  {t}
                </MenuItem>
              ))}
            </TextField>
            <TextField size="small" label="Reason" value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} />
            <Button onClick={() => setF(null)}>Cancel</Button>
            <Button variant="contained" disabled={!f.staffId || create.isPending} onClick={() => create.mutate()}>
              Save
            </Button>
          </Box>
        ) : undefined
      }
      error={err ? <Alert severity="error" sx={{ m: 2 }}>{errorMessage(err)}</Alert> : null}
    >
      <TableHead sx={tableSx.head}>
        <TableRow>
          <TableCell>Staff</TableCell>
          <TableCell>Dates</TableCell>
          <TableCell>Type</TableCell>
          <TableCell>Reason</TableCell>
          <TableCell>Status</TableCell>
          <TableCell align="right" />
        </TableRow>
      </TableHead>
      <TableBody>
        {isLoading
          ? <TableRowsSkeleton cols={6} rows={3} />
          : data.length === 0
            ? emptyRow(6, 'No leave requests.')
            : data.map((l) => (
                <TableRow key={l._id} sx={tableSx.row}>
                  <TableCell sx={{ fontWeight: 800 }}>{l.staffName}</TableCell>
                  <TableCell sx={{ whiteSpace: 'nowrap' }}>
                    {l.from} → {l.to} ({l.days}d)
                  </TableCell>
                  <TableCell sx={{ textTransform: 'capitalize' }}>{l.type}</TableCell>
                  <TableCell>{l.reason ?? '—'}</TableCell>
                  <TableCell>
                    <Chip size="small" label={l.status} color={l.status === 'approved' ? 'success' : l.status === 'rejected' ? 'error' : 'warning'} sx={{ textTransform: 'capitalize' }} />
                    {l.decidedByName && (
                      <Typography variant="caption" color="text.secondary" sx={{ ml: 1 }}>
                        by {l.decidedByName}
                      </Typography>
                    )}
                  </TableCell>
                  <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                    {l.status === 'pending' && (
                      <>
                        <Button size="small" color="error" disabled={decide.isPending} onClick={() => decide.mutate({ id: l._id, approve: false })}>
                          Reject
                        </Button>
                        <Button size="small" variant="contained" disabled={decide.isPending} onClick={() => decide.mutate({ id: l._id, approve: true })}>
                          Approve
                        </Button>
                      </>
                    )}
                  </TableCell>
                </TableRow>
              ))}
      </TableBody>
    </TablePageShell>
  );
}

/* ── Advances ────────────────────────────────────────────── */

export function AdvancesTab() {
  const qc = useQueryClient();
  const { data: staff = [] } = useStaffList();
  const { data = [], isLoading, error } = useQuery({ queryKey: ['advances'], queryFn: () => api<AdvanceView[]>('/api/staff/advances') });
  const [f, setF] = useState<{ staffId: string; amount: string; method: string; note: string } | null>(null);
  const give = useMutation({
    mutationFn: () => api('/api/staff/advances', { body: { staffId: f!.staffId, amount: Number(f!.amount), method: f!.method, note: f!.note || undefined } }),
    onSuccess: () => {
      setF(null);
      void qc.invalidateQueries({ queryKey: ['advances'] });
      showAppToast({ type: 'success', message: 'Advance given' });
    },
  });
  const owed = data.reduce((s, a) => s + a.amount - a.recovered, 0);
  const err = error ?? give.error;
  return (
    <TablePageShell
      title="Staff advances"
      subtitle={`Still owed ${formatRs(owed)}. Recovered from salary when payroll is paid. Cash advances come out of the open shift.`}
      action={
        <Button variant="contained" startIcon={<AddOutlinedIcon />} onClick={() => setF({ staffId: '', amount: '', method: 'cash', note: '' })}>
          Give advance
        </Button>
      }
      toolbar={
        f ? (
          <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: { xs: '1fr', md: '1.5fr 1fr 1fr 1.5fr auto auto' }, alignItems: 'center', width: '100%' }}>
            <TextField select size="small" label="Staff" value={f.staffId} onChange={(e) => setF({ ...f, staffId: e.target.value })}>
              {staff.filter((s) => s.isActive).map((s) => (
                <MenuItem key={s._id} value={s._id}>
                  {s.name}
                </MenuItem>
              ))}
            </TextField>
            <TextField size="small" type="number" label="Amount (Rs)" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} />
            <TextField select size="small" label="Paid by" value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })}>
              {METHODS.map((m) => (
                <MenuItem key={m} value={m}>
                  {PAYMENT_METHOD_LABEL[m]}
                </MenuItem>
              ))}
            </TextField>
            <TextField size="small" label="Note" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
            <Button onClick={() => setF(null)}>Cancel</Button>
            <Button variant="contained" disabled={!f.staffId || !(Number(f.amount) > 0) || give.isPending} onClick={() => give.mutate()}>
              Save
            </Button>
          </Box>
        ) : undefined
      }
      error={err ? <Alert severity="error" sx={{ m: 2 }}>{errorMessage(err)}</Alert> : null}
    >
      <TableHead sx={tableSx.head}>
        <TableRow>
          <TableCell>Date</TableCell>
          <TableCell>Staff</TableCell>
          <TableCell>Paid by</TableCell>
          <TableCell>Note</TableCell>
          <TableCell align="right">Amount</TableCell>
          <TableCell align="right">Still owed</TableCell>
        </TableRow>
      </TableHead>
      <TableBody>
        {isLoading
          ? <TableRowsSkeleton cols={6} rows={3} />
          : data.length === 0
            ? emptyRow(6, 'No advances.')
            : data.map((a) => (
                <TableRow key={a._id} sx={tableSx.row}>
                  <TableCell>{a.date}</TableCell>
                  <TableCell sx={{ fontWeight: 800 }}>{a.staffName}</TableCell>
                  <TableCell>{PAYMENT_METHOD_LABEL[a.method as PaymentMethod] ?? a.method}</TableCell>
                  <TableCell>{a.note ?? '—'}</TableCell>
                  <TableCell align="right">{formatRs(a.amount)}</TableCell>
                  <TableCell align="right" sx={{ fontWeight: 800, color: a.amount - a.recovered > 0 ? 'warning.main' : 'success.main' }}>
                    {formatRs(a.amount - a.recovered)}
                  </TableCell>
                </TableRow>
              ))}
      </TableBody>
    </TablePageShell>
  );
}

/* ── Payroll ─────────────────────────────────────────────── */

function PayrollDialog({ p, onClose }: { p: PayrollView; onClose: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ allowance: String(p.allowance || ''), bonus: String(p.bonus || ''), otherDeduction: String(p.otherDeduction || ''), advanceDeduction: String(p.advanceDeduction || ''), note: p.note ?? '' });
  const [method, setMethod] = useState('cash');
  const done = () => void qc.invalidateQueries({ queryKey: ['payroll', p.month] });
  const edit = useMutation({
    mutationFn: () =>
      api<PayrollView>(`/api/staff/payroll/${p._id}`, {
        method: 'PATCH',
        body: { allowance: Number(f.allowance || 0), bonus: Number(f.bonus || 0), otherDeduction: Number(f.otherDeduction || 0), advanceDeduction: Number(f.advanceDeduction || 0), note: f.note || undefined },
      }),
    onSuccess: () => (done(), onClose()),
  });
  const pay = useMutation({
    mutationFn: async () => {
      await edit.mutateAsync();
      return api<PayrollView>(`/api/staff/payroll/${p._id}/pay`, { body: { method } });
    },
    onSuccess: () => {
      done();
      void qc.invalidateQueries({ queryKey: ['advances'] });
      showAppToast({ type: 'success', message: `Salary paid: ${p.staffName}` });
      onClose();
    },
  });
  const err = edit.error ?? pay.error;
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs" PaperProps={dialogPaperProps}>
      <FormDialogTitle title={`${p.staffName} · ${p.month}`} subtitle={`Basic ${formatRs(p.baseSalary)} · unpaid days ${p.unpaidDays} (−${formatRs(p.absentDeduction)})`} />
      <DialogContent sx={dialogContentSx}>
        <Stack spacing={2} sx={{ pt: 0.5 }}>
          {err && <Alert severity="error">{errorMessage(err)}</Alert>}
          <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: '1fr 1fr' }}>
            <TextField size="small" type="number" label="Allowance" value={f.allowance} onChange={(e) => setF({ ...f, allowance: e.target.value })} />
            <TextField size="small" type="number" label="Bonus" value={f.bonus} onChange={(e) => setF({ ...f, bonus: e.target.value })} />
            <TextField size="small" type="number" label="Other deduction" value={f.otherDeduction} onChange={(e) => setF({ ...f, otherDeduction: e.target.value })} />
            <TextField size="small" type="number" label="Advance recovery" value={f.advanceDeduction} onChange={(e) => setF({ ...f, advanceDeduction: e.target.value })} />
          </Box>
          <TextField size="small" label="Note" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
          <TextField size="small" select label="Pay by" value={method} onChange={(e) => setMethod(e.target.value)}>
            {METHODS.map((m) => (
              <MenuItem key={m} value={m}>
                {PAYMENT_METHOD_LABEL[m]}
              </MenuItem>
            ))}
          </TextField>
        </Stack>
      </DialogContent>
      <DialogActions sx={dialogActionsSx}>
        <Button onClick={onClose} sx={dialogCancelBtnSx}>
          Cancel
        </Button>
        <Button variant="outlined" disabled={edit.isPending || pay.isPending} onClick={() => edit.mutate()}>
          Save draft
        </Button>
        <SubmitButton loading={pay.isPending} onClick={() => pay.mutate()}>
          Pay salary
        </SubmitButton>
      </DialogActions>
    </Dialog>
  );
}

export function PayrollTab() {
  const qc = useQueryClient();
  const { data: business } = useBusinessSettings();
  const [month, setMonth] = useState(pkDate().slice(0, 7));
  const [open, setOpen] = useState<PayrollView | null>(null);
  const { data = [], isLoading, isFetching, isError, error } = useQuery({ queryKey: ['payroll', month], queryFn: () => api<PayrollView[]>(`/api/staff/payroll?month=${month}`) });
  const build = useMutation({
    mutationFn: () => api<PayrollView[]>(`/api/staff/payroll?month=${month}`, { body: {} }),
    onSuccess: (rows) => {
      qc.setQueryData(['payroll', month], rows);
      showAppToast({ type: 'success', message: 'Payroll worked out from attendance, leave and advances' });
    },
  });
  const total = data.reduce((s, p) => s + p.net, 0);
  const unpaid = data.filter((p) => p.status === 'draft').reduce((s, p) => s + p.net, 0);
  return (
    <>
      <TablePageShell
        title="Payroll"
        subtitle={`Net ${formatRs(total)} · still to pay ${formatRs(unpaid)}. Days not marked count as present.`}
        fetching={(isFetching && !isLoading) || build.isPending}
        toolbar={
          <Stack direction="row" spacing={1.5} alignItems="center">
            <TextField size="small" type="month" label="Month" value={month} onChange={(e) => setMonth(e.target.value || pkDate().slice(0, 7))} slotProps={{ inputLabel: { shrink: true } }} />
            <Button variant="contained" disabled={build.isPending} onClick={() => build.mutate()}>
              {data.length ? 'Recalculate drafts' : 'Make payroll'}
            </Button>
          </Stack>
        }
        error={isError || build.isError ? <Alert severity="error" sx={{ m: 2 }}>{errorMessage(error ?? build.error)}</Alert> : null}
      >
        <TableHead sx={tableSx.head}>
          <TableRow>
            <TableCell>Staff</TableCell>
            <TableCell align="right">Basic</TableCell>
            <TableCell align="center">P / A / ½ / L / Late</TableCell>
            <TableCell align="right">Deductions</TableCell>
            <TableCell align="right">+ Allow. / bonus / OT</TableCell>
            <TableCell align="right">Net</TableCell>
            <TableCell>Status</TableCell>
            <TableCell align="right" />
          </TableRow>
        </TableHead>
        <TableBody>
          {isLoading
            ? <TableRowsSkeleton cols={8} rows={4} />
            : data.length === 0
              ? emptyRow(8, 'No payroll for this month yet. Press "Make payroll".')
              : data.map((p) => (
                  <TableRow key={p._id} hover sx={tableSx.row}>
                    <TableCell>
                      <Typography fontWeight={800}>{p.staffName}</Typography>
                      <Typography variant="caption" color="text.secondary">
                        {p.designation}
                      </Typography>
                    </TableCell>
                    <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>{formatRs(p.baseSalary)}</TableCell>
                    <TableCell align="center" sx={{ whiteSpace: 'nowrap' }}>
                      {p.present} / {p.absent} / {p.halfDays} / {p.leaveDays} / {p.lateCount ?? 0}
                      {p.lateDays ? ` (−${p.lateDays}d)` : ''}
                    </TableCell>
                    <TableCell align="right" sx={{ color: 'error.main', whiteSpace: 'nowrap' }}>
                      −{formatRs(p.absentDeduction + p.otherDeduction + p.advanceDeduction)}
                    </TableCell>
                    <TableCell align="right">
                      {formatRs(p.allowance + p.bonus + (p.overtimePay ?? 0))}
                      {p.overtimePay ? (
                        <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                          OT {Math.round((p.overtimeMinutes ?? 0) / 6) / 10} h = {formatRs(p.overtimePay)}
                        </Typography>
                      ) : null}
                    </TableCell>
                    <TableCell align="right" sx={{ fontWeight: 900, whiteSpace: 'nowrap' }}>
                      {formatRs(p.net)}
                    </TableCell>
                    <TableCell>
                      <Chip size="small" label={p.status === 'paid' ? `Paid · ${PAYMENT_METHOD_LABEL[p.method as PaymentMethod] ?? p.method}` : 'Draft'} color={p.status === 'paid' ? 'success' : 'default'} />
                    </TableCell>
                    <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                      {business && (
                        <Tooltip title="Salary slip">
                          <IconButton size="small" sx={actionBtnSx} onClick={() => printHtml(salarySlipHtml(p, business))}>
                            <PrintOutlinedIcon fontSize="small" />
                          </IconButton>
                        </Tooltip>
                      )}
                      {p.status === 'draft' && (
                        <Button size="small" variant="contained" sx={{ ml: 1 }} onClick={() => setOpen(p)}>
                          Pay
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
        </TableBody>
      </TablePageShell>
      {open && <PayrollDialog p={open} onClose={() => setOpen(null)} />}
    </>
  );
}
