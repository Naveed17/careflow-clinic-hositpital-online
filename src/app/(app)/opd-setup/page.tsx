'use client';

import AddOutlinedIcon from '@mui/icons-material/AddOutlined';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  FormControlLabel,
  IconButton,
  MenuItem,
  Paper,
  Stack,
  Switch,
  Tab,
  Tabs,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import {
  FormDialogTitle,
  SubmitButton,
  dialogActionsSx,
  dialogCancelBtnSx,
  dialogContentSx,
  dialogPaperProps,
} from '@/components/DialogUI';
import { Table, TableBody, TableCell, TableHead, TableRow, actionBtnSx, tableSx } from '@/components/TableUI';
import { TableRowsSkeleton } from '@/components/LoadingUI';
import { DoctorAvatar } from '@/components/DoctorAvatar';
import { showAppToast } from '@/components/AppToast';
import { api, errorMessage } from '@/lib/api-client';
import type { DepartmentView, DoctorView, ServiceView } from '@/lib/client-types';
import { formatRs } from '@/lib/money';
import { REGION_LABEL, looksLikeXray } from '@/lib/opd';
import { COMMISSION_CATEGORIES, COMMISSION_CATEGORY_LABEL, type CommissionCategory } from '@/lib/commission';
import { useDepartments, useDoctors, useServices } from '@/features/opd/queries';
import { useSession } from '@/app/_providers/SessionContext';
import { PhoneField } from '@/components/PkFields';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const softCard = { borderRadius: '20px', border: '1px solid', borderColor: 'divider', overflow: 'hidden' } as const;

/* ── Doctor dialog ───────────────────────────────────────── */

function DoctorDialog({ doctor, departments, onClose }: { doctor: DoctorView | null; departments: DepartmentView[]; onClose: () => void }) {
  const qc = useQueryClient();
  const [form, setForm] = useState({
    name: doctor?.name ?? '',
    departmentId: doctor?.departmentId ?? '',
    specialization: doctor?.specialization ?? '',
    qualification: doctor?.qualification ?? '',
    pmdcNumber: doctor?.pmdcNumber ?? '',
    phone: doctor?.phone ?? '',
    room: doctor?.room ?? '',
    consultationFee: String(doctor?.consultationFee ?? ''),
    isOwner: doctor?.isOwner ?? false,
    shareOnly: doctor?.shareOnly ?? false,
    isActive: doctor?.isActive ?? true,
  });
  const [rules, setRules] = useState<Record<CommissionCategory, { type: 'percent' | 'fixed'; value: string }>>(() =>
    Object.fromEntries(
      COMMISSION_CATEGORIES.map((c) => [c, { type: doctor?.commission?.[c]?.type ?? 'percent', value: doctor?.commission?.[c]?.value ? String(doctor.commission[c]!.value) : '' }]),
    ) as Record<CommissionCategory, { type: 'percent' | 'fixed'; value: string }>,
  );
  // Tests the doctor performs himself (ECG, Echo, ETT, USG…) with his share on each.
  const { data: allServices = [] } = useServices();
  const [tests, setTests] = useState<{ serviceId: string; type: 'percent' | 'fixed'; value: string }[]>(
    () => doctor?.testShares?.map((t) => ({ serviceId: t.serviceId, type: t.type, value: String(t.value) })) ?? [],
  );
  const testOptions = allServices.filter((x) => x.category !== 'procedure').sort((a, b) => Number(b.category === 'other') - Number(a.category === 'other') || a.name.localeCompare(b.name));
  const testsBad = tests.some((t) => t.serviceId && t.type === 'percent' && Number(t.value) > 100);
  // Same hours every selected day (CareFlow's weekly template).
  const firstSlot = doctor?.schedule[0];
  const [days, setDays] = useState<number[]>(doctor?.schedule.map((s) => s.dayOfWeek) ?? [1, 2, 3, 4, 5, 6]);
  const [start, setStart] = useState(firstSlot?.startTime ?? '09:00');
  const [end, setEnd] = useState(firstSlot?.endTime ?? '17:00');
  const set = (k: keyof typeof form, v: string | boolean) => setForm((f) => ({ ...f, [k]: v }));

  const mutation = useMutation({
    mutationFn: () => {
      const body = {
        ...form,
        departmentId: form.departmentId || undefined,
        commission: Object.fromEntries(
          COMMISSION_CATEGORIES.filter((c) => Number(rules[c].value) > 0).map((c) => [c, { type: rules[c].type, value: Number(rules[c].value) }]),
        ),
        consultationFee: Number(form.consultationFee || 0),
        testShares: tests.filter((t) => t.serviceId && Number(t.value) > 0).map((t) => ({ serviceId: t.serviceId, type: t.type, value: Number(t.value) })),
        schedule: days.sort().map((d) => ({ dayOfWeek: d, startTime: start, endTime: end })),
      };
      return doctor ? api(`/api/doctors/${doctor._id}`, { method: 'PATCH', body }) : api('/api/doctors', { body });
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['doctors'] });
      showAppToast({ type: 'success', message: doctor ? 'Doctor updated' : 'Doctor added' });
      onClose();
    },
  });

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm" PaperProps={dialogPaperProps}>
      <FormDialogTitle title={doctor ? 'Edit doctor' : 'Add doctor'} subtitle="Fee, department, room and weekly timings." />
      <DialogContent sx={dialogContentSx}>
        <Stack spacing={2} sx={{ pt: 0.5 }}>
          {mutation.isError && <Alert severity="error">{errorMessage(mutation.error)}</Alert>}
          <TextField label="Name" required autoFocus value={form.name} onChange={(e) => set('name', e.target.value)} placeholder="Dr. Ahmed Khan" />
          <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' } }}>
            <TextField select label="Department" value={form.departmentId} onChange={(e) => set('departmentId', e.target.value)}>
              <MenuItem value="">None</MenuItem>
              {departments.map((d) => (
                <MenuItem key={d._id} value={d._id}>
                  {d.name}
                </MenuItem>
              ))}
            </TextField>
            <TextField label="Consultation fee (Rs)" type="number" value={form.consultationFee} onChange={(e) => set('consultationFee', e.target.value)} />
            <TextField label="Specialization" value={form.specialization} onChange={(e) => set('specialization', e.target.value)} />
            <TextField label="Qualification" value={form.qualification} onChange={(e) => set('qualification', e.target.value)} placeholder="MBBS, FCPS" />
            <TextField label="PMDC number" value={form.pmdcNumber} onChange={(e) => set('pmdcNumber', e.target.value)} />
            <TextField label="Room (for TV and announcement)" value={form.room} onChange={(e) => set('room', e.target.value)} placeholder="Room 3" />
            <PhoneField label="Mobile" value={form.phone} onChange={(v) => set('phone', v)} />
          </Box>
          <Box>
            <Typography variant="caption" color="text.secondary" fontWeight={700}>
              Sits on
            </Typography>
            <Stack direction="row" flexWrap="wrap" gap={0.5} sx={{ mt: 0.5 }}>
              {DAYS.map((d, i) => (
                <Chip
                  key={d}
                  label={d}
                  color={days.includes(i) ? 'primary' : 'default'}
                  variant={days.includes(i) ? 'filled' : 'outlined'}
                  onClick={() => setDays((cur) => (cur.includes(i) ? cur.filter((x) => x !== i) : [...cur, i]))}
                />
              ))}
            </Stack>
            <Stack direction="row" spacing={2} sx={{ mt: 1.5 }}>
              <TextField label="From" type="time" value={start} onChange={(e) => setStart(e.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
              <TextField label="To" type="time" value={end} onChange={(e) => setEnd(e.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
            </Stack>
          </Box>
          <FormControlLabel control={<Checkbox checked={form.isOwner} onChange={(e) => set('isOwner', e.target.checked)} />} label="Owner doctor (earns no commission share)" />
          <FormControlLabel
            control={<Checkbox checked={form.shareOnly} onChange={(e) => set('shareOnly', e.target.checked)} />}
            label="Share partner only, e.g. X-Ray operator (earns test share, not shown as an OPD doctor)"
          />
          {!form.isOwner && (
            <Box>
              <Typography variant="caption" color="text.secondary" fontWeight={700}>
                Commission (doctor&apos;s share of each line; empty = none)
              </Typography>
              <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, mt: 1 }}>
                {COMMISSION_CATEGORIES.map((c) => (
                  <Stack key={c} direction="row" spacing={1}>
                    <TextField
                      size="small"
                      type="number"
                      label={COMMISSION_CATEGORY_LABEL[c]}
                      value={rules[c].value}
                      onChange={(e) => setRules((r) => ({ ...r, [c]: { ...r[c], value: e.target.value } }))}
                      sx={{ flex: 1 }}
                    />
                    <TextField size="small" select value={rules[c].type} onChange={(e) => setRules((r) => ({ ...r, [c]: { ...r[c], type: e.target.value as 'percent' | 'fixed' } }))} sx={{ width: 84 }}>
                      <MenuItem value="percent">%</MenuItem>
                      <MenuItem value="fixed">Rs</MenuItem>
                    </TextField>
                  </Stack>
                ))}
              </Box>
            </Box>
          )}
          {!form.isOwner && !form.shareOnly && (
            <Box>
              <Typography variant="caption" color="text.secondary" fontWeight={700}>
                Tests this doctor performs himself (ECG, Echo, ETT, Ultrasound…) and his share on each
              </Typography>
              <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                When he orders one of these (in his consultation, or as &quot;Ordered by&quot; on a test token at reception), he earns this share; the hospital keeps the rest.
              </Typography>
              <Stack spacing={1} sx={{ mt: 1 }}>
                {tests.map((t, i) => {
                  const svc = allServices.find((x) => x._id === t.serviceId);
                  const hospital = svc && Number(t.value) > 0 ? (t.type === 'percent' ? Math.round(svc.price * (1 - Number(t.value) / 100)) : svc.price - Number(t.value)) : null;
                  return (
                    <Stack key={i} direction="row" spacing={1} alignItems="flex-start">
                      <TextField
                        select
                        size="small"
                        label="Test"
                        value={t.serviceId}
                        onChange={(e) => setTests(tests.map((x, j) => (j === i ? { ...x, serviceId: e.target.value } : x)))}
                        helperText={svc ? `Rs ${svc.price}${hospital !== null ? ` · hospital keeps Rs ${hospital}` : ''}` : ' '}
                        sx={{ flex: 1, minWidth: 0 }}
                      >
                        {testOptions.map((x) => (
                          <MenuItem key={x._id} value={x._id} disabled={tests.some((y, j) => j !== i && y.serviceId === x._id)}>
                            {x.name} · Rs {x.price}
                          </MenuItem>
                        ))}
                      </TextField>
                      <TextField size="small" type="number" label="Share" value={t.value} error={t.type === 'percent' && Number(t.value) > 100} onChange={(e) => setTests(tests.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)))} sx={{ width: 90 }} />
                      <TextField size="small" select value={t.type} onChange={(e) => setTests(tests.map((x, j) => (j === i ? { ...x, type: e.target.value as 'percent' | 'fixed' } : x)))} sx={{ width: 76 }}>
                        <MenuItem value="percent">%</MenuItem>
                        <MenuItem value="fixed">Rs</MenuItem>
                      </TextField>
                      <IconButton size="small" onClick={() => setTests(tests.filter((_, j) => j !== i))} aria-label="Remove test">
                        <DeleteOutlineIcon fontSize="small" />
                      </IconButton>
                    </Stack>
                  );
                })}
                <Button size="small" startIcon={<AddOutlinedIcon />} onClick={() => setTests([...tests, { serviceId: '', type: 'percent', value: '' }])} sx={{ alignSelf: 'flex-start' }}>
                  Add test
                </Button>
                {testOptions.length === 0 && (
                  <Typography variant="caption" color="warning.main">
                    Add the tests first under Tests &amp; services (Type: Other / doctor test).
                  </Typography>
                )}
              </Stack>
            </Box>
          )}
          {doctor && <FormControlLabel control={<Switch checked={form.isActive} onChange={(e) => set('isActive', e.target.checked)} />} label="Active" />}
        </Stack>
      </DialogContent>
      <DialogActions sx={dialogActionsSx}>
        <Button onClick={onClose} sx={dialogCancelBtnSx}>
          Cancel
        </Button>
        <SubmitButton loading={mutation.isPending} disabled={form.name.trim().length < 2 || testsBad} onClick={() => mutation.mutate()}>
          Save
        </SubmitButton>
      </DialogActions>
    </Dialog>
  );
}

/* ── Department dialog ───────────────────────────────────── */

function DepartmentDialog({ department, onClose }: { department: DepartmentView | null; onClose: () => void }) {
  const qc = useQueryClient();
  const [name, setName] = useState(department?.name ?? '');
  const [govt, setGovt] = useState(department?.govtCard.enabled ?? false);
  const [regions, setRegions] = useState<string[]>(department?.govtCard.regions ?? []);
  const [active, setActive] = useState(department?.isActive ?? true);
  const mutation = useMutation({
    mutationFn: () => {
      const body = { name, govtCardEnabled: govt, govtCardRegions: regions, isActive: active };
      return department ? api(`/api/departments/${department._id}`, { method: 'PATCH', body }) : api('/api/departments', { body });
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['departments'] });
      onClose();
    },
  });
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs" PaperProps={dialogPaperProps}>
      <FormDialogTitle title={department ? 'Edit department' : 'Add department'} />
      <DialogContent sx={dialogContentSx}>
        <Stack spacing={2} sx={{ pt: 0.5 }}>
          {mutation.isError && <Alert severity="error">{errorMessage(mutation.error)}</Alert>}
          <TextField label="Name" autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Medicine, Gynae, Children…" />
          <FormControlLabel control={<Switch checked={govt} onChange={(e) => setGovt(e.target.checked)} />} label="Accepts govt card (Sehat Card) in OPD" />
          {govt && (
            <Box>
              <Typography variant="caption" color="text.secondary" fontWeight={700}>
                Covered regions (none selected = all Pakistan)
              </Typography>
              <Stack direction="row" flexWrap="wrap" gap={0.5} sx={{ mt: 0.5 }}>
                {Object.entries(REGION_LABEL).map(([key, label]) => (
                  <Chip
                    key={key}
                    label={label}
                    size="small"
                    color={regions.includes(key) ? 'primary' : 'default'}
                    variant={regions.includes(key) ? 'filled' : 'outlined'}
                    onClick={() => setRegions((cur) => (cur.includes(key) ? cur.filter((r) => r !== key) : [...cur, key]))}
                  />
                ))}
              </Stack>
            </Box>
          )}
          {department && <FormControlLabel control={<Switch checked={active} onChange={(e) => setActive(e.target.checked)} />} label="Active" />}
        </Stack>
      </DialogContent>
      <DialogActions sx={dialogActionsSx}>
        <Button onClick={onClose} sx={dialogCancelBtnSx}>
          Cancel
        </Button>
        <SubmitButton loading={mutation.isPending} disabled={name.trim().length < 2} onClick={() => mutation.mutate()}>
          Save
        </SubmitButton>
      </DialogActions>
    </Dialog>
  );
}

/* ── Service dialog ──────────────────────────────────────── */

function ServiceDialog({ service, doctors, onClose }: { service: ServiceView | null; doctors: DoctorView[]; onClose: () => void }) {
  const qc = useQueryClient();
  const [form, setForm] = useState({
    name: service?.name ?? '',
    shortName: service?.shortName ?? '',
    category: service?.category ?? 'lab',
    price: String(service?.price ?? ''),
    earningDoctorId: service?.earningDoctorId ?? '',
    shareType: (service?.share?.type ?? 'percent') as 'percent' | 'fixed',
    shareValue: service?.share?.value ? String(service.share.value) : '',
    isActive: service?.isActive ?? true,
  });
  const earner = doctors.find((d) => d._id === form.earningDoctorId);
  const shareTooHigh = form.shareType === 'percent' && Number(form.shareValue) > 100;
  const mutation = useMutation({
    mutationFn: () => {
      const { shareType, shareValue, ...rest } = form;
      const body = {
        ...rest,
        price: Number(rest.price || 0),
        earningDoctorId: rest.earningDoctorId || (service?.earningDoctorId ? null : undefined),
        // This test's own share for the performer; cleared when empty or nobody performs it.
        share: rest.earningDoctorId && Number(shareValue) > 0 ? { type: shareType, value: Number(shareValue) } : service?.share ? null : undefined,
      };
      return service ? api(`/api/services/${service._id}`, { method: 'PATCH', body }) : api('/api/services', { body });
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['services'] });
      onClose();
    },
  });
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs" PaperProps={dialogPaperProps}>
      <FormDialogTitle title={service ? 'Edit test / service' : 'Add test / service'} subtitle="Shown when adding tests to a token." />
      <DialogContent sx={dialogContentSx}>
        <Stack spacing={2} sx={{ pt: 0.5 }}>
          {mutation.isError && <Alert severity="error">{errorMessage(mutation.error)}</Alert>}
          <TextField label="Name" autoFocus value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="CBC, X-Ray Chest, ECG…" />
          <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: '1fr 1fr' }}>
            <TextField
              select
              label="Type"
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value as ServiceView['category'] })}
              error={looksLikeXray(form.name) && form.category !== 'radiology'}
              helperText={looksLikeXray(form.name) && form.category !== 'radiology' ? 'Pick X-Ray / Radiology so it shows on the X-Ray page' : undefined}
            >
              <MenuItem value="lab">Lab test</MenuItem>
              <MenuItem value="radiology">X-Ray / Radiology</MenuItem>
              <MenuItem value="procedure">Procedure</MenuItem>
              <MenuItem value="other">Other / doctor test (ECG, Echo, ETT, USG…)</MenuItem>
            </TextField>
            <TextField label="Price (Rs)" type="number" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} />
          </Box>
          <TextField label="Short name (optional)" value={form.shortName} onChange={(e) => setForm({ ...form, shortName: e.target.value })} />
          <TextField
            select
            label="Performed by / share goes to (optional)"
            value={form.earningDoctorId}
            onChange={(e) => setForm({ ...form, earningDoctorId: e.target.value })}
            helperText="Lab or X-Ray staff who always does this test. For doctor tests (ECG, Echo, ETT, USG) leave this empty and add the test on each doctor (Doctors → Tests this doctor performs): whoever orders it earns his own share."
          >
            <MenuItem value="">None (hospital keeps all)</MenuItem>
            {doctors.map((d) => (
              <MenuItem key={d._id} value={d._id}>
                {d.name}
                {d.shareOnly ? ` (${d.shareDept === 'lab' ? 'Lab' : 'X-Ray'} staff)` : d.specialization ? ` · ${d.specialization}` : ''}
              </MenuItem>
            ))}
          </TextField>
          {earner && (
            <Box>
              <Typography variant="caption" color="text.secondary" fontWeight={700}>
                {earner.name}&apos;s share on this test
              </Typography>
              <Stack direction="row" spacing={1} sx={{ mt: 1 }}>
                <TextField
                  size="small"
                  type="number"
                  label={form.shareType === 'percent' ? 'Percent' : 'Amount (Rs)'}
                  value={form.shareValue}
                  onChange={(e) => setForm({ ...form, shareValue: e.target.value })}
                  error={shareTooHigh}
                  helperText={
                    shareTooHigh
                      ? 'Percent can be at most 100'
                      : form.shareValue
                        ? `Hospital keeps the rest${form.price && form.shareType === 'percent' ? ` (Rs ${Math.round(Number(form.price) * (1 - Number(form.shareValue) / 100))} of Rs ${form.price})` : ''}`
                        : `Empty = ${earner.name}'s general test rate${earner.commission?.diagnostics?.value ? ` (${earner.commission.diagnostics.type === 'percent' ? `${earner.commission.diagnostics.value}%` : `Rs ${earner.commission.diagnostics.value}`})` : ' (none set)'}`
                  }
                  sx={{ flex: 1 }}
                />
                <TextField size="small" select value={form.shareType} onChange={(e) => setForm({ ...form, shareType: e.target.value as 'percent' | 'fixed' })} sx={{ width: 120 }}>
                  <MenuItem value="percent">% percent</MenuItem>
                  <MenuItem value="fixed">Rs fixed</MenuItem>
                </TextField>
              </Stack>
            </Box>
          )}
          {service && <FormControlLabel control={<Switch checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} />} label="Active" />}
        </Stack>
      </DialogContent>
      <DialogActions sx={dialogActionsSx}>
        <Button onClick={onClose} sx={dialogCancelBtnSx}>
          Cancel
        </Button>
        <SubmitButton loading={mutation.isPending} disabled={form.name.trim().length < 2 || form.price === '' || shareTooHigh} onClick={() => mutation.mutate()}>
          Save
        </SubmitButton>
      </DialogActions>
    </Dialog>
  );
}

/* ── Page ────────────────────────────────────────────────── */

export default function DoctorsPage() {
  const theme = useTheme();
  const user = useSession();
  const canEdit = user.role === 'owner' || user.role === 'manager';
  const [tab, setTab] = useState<'doctors' | 'departments' | 'services'>('doctors');
  const doctors = useDoctors(true);
  const rateText = (r?: { type?: string; value?: number } | null) => (r?.value ? (r.type === 'fixed' ? `Rs ${r.value}` : `${r.value}%`) : 'no share');
  const shareText = (sv: ServiceView) => {
    const d = (doctors.data ?? []).find((x) => x._id === sv.earningDoctorId);
    if (!sv.earningDoctorId) return '—';
    return `${d?.name ?? '—'} · ${rateText(sv.share ?? d?.commission?.diagnostics)}${sv.share?.value ? '' : ' (general rate)'}`;
  };
  const departments = useDepartments(true);
  const services = useServices(true);
  const [doctorDlg, setDoctorDlg] = useState<DoctorView | null | 'new'>(null);
  const [deptDlg, setDeptDlg] = useState<DepartmentView | null | 'new'>(null);
  const [svcDlg, setSvcDlg] = useState<ServiceView | null | 'new'>(null);
  const deptName = (id?: string) => departments.data?.find((d) => d._id === id)?.name ?? '—';

  const addLabel = tab === 'doctors' ? 'Add doctor' : tab === 'departments' ? 'Add department' : 'Add test / service';

  return (
    <Stack spacing={2.5}>
      <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'flex-end' }} gap={2}>
        <Box>
          <Typography variant="h4" fontWeight={900} sx={{ letterSpacing: '-0.02em' }}>
            OPD Setup
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
            Doctors, departments and the tests/services price list used on tokens.
          </Typography>
        </Box>
        {canEdit && (
          <Button
            variant="contained"
            startIcon={<AddOutlinedIcon />}
            sx={{ borderRadius: 2, fontWeight: 700 }}
            onClick={() => (tab === 'doctors' ? setDoctorDlg('new') : tab === 'departments' ? setDeptDlg('new') : setSvcDlg('new'))}
          >
            {addLabel}
          </Button>
        )}
      </Stack>

      <Tabs
        value={tab}
        onChange={(_, v) => setTab(v)}
        sx={{
          alignSelf: 'flex-start',
          minHeight: 0,
          bgcolor: alpha(theme.palette.text.primary, 0.05),
          borderRadius: 99,
          p: '4px',
          '& .MuiTabs-indicator': { height: '100%', borderRadius: 99, bgcolor: 'background.paper', boxShadow: theme.shadows[2], zIndex: 0 },
          '& .MuiTab-root': { zIndex: 1, minHeight: 0, py: 0.85, px: 2.2, borderRadius: 99, textTransform: 'none', fontWeight: 600 },
        }}
      >
        <Tab value="doctors" label={`Doctors (${doctors.data?.length ?? 0})`} disableRipple />
        <Tab value="departments" label={`Departments (${departments.data?.length ?? 0})`} disableRipple />
        <Tab value="services" label={`Tests & services (${services.data?.length ?? 0})`} disableRipple />
      </Tabs>

      <Paper elevation={0} sx={softCard}>
        <Box sx={{ px: 2, py: 1.5, overflowX: 'auto' }}>
          <Table sx={{ borderCollapse: 'separate', borderSpacing: '0 6px' }}>
            {tab === 'doctors' && (
              <>
                <TableHead sx={tableSx.head}>
                  <TableRow>
                    <TableCell>Doctor</TableCell>
                    <TableCell>Department</TableCell>
                    <TableCell>Room</TableCell>
                    <TableCell>Days</TableCell>
                    <TableCell align="right">Fee</TableCell>
                    <TableCell align="right" />
                  </TableRow>
                </TableHead>
                <TableBody>
                  {doctors.isLoading ? (
                    <TableRowsSkeleton cols={6} rows={4} />
                  ) : (doctors.data ?? []).length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={6} align="center" sx={{ py: 5, color: 'text.secondary' }}>
                        No doctors yet. Add one to start issuing tokens.
                      </TableCell>
                    </TableRow>
                  ) : (
                    doctors.data!.map((d) => (
                      <TableRow key={d._id} sx={{ ...tableSx.row, opacity: d.isActive ? 1 : 0.5 }}>
                        <TableCell>
                          <Stack direction="row" spacing={1.25} alignItems="center">
                            <DoctorAvatar src={d.avatar} name={d.name} size={34} />
                            <Box>
                              <Typography component="div" fontWeight={700} fontSize={14}>
                                {d.name} {d.isOwner && <Chip label="Owner" size="small" sx={{ ml: 0.5, height: 18, fontSize: 10 }} />}
                                {d.shareOnly && <Chip label="Share only" size="small" color="info" variant="outlined" sx={{ ml: 0.5, height: 18, fontSize: 10 }} />}
                              </Typography>
                              <Typography variant="caption" color="text.secondary">
                                {[d.qualification, d.specialization, d.pmdcNumber && `PMDC ${d.pmdcNumber}`].filter(Boolean).join(' · ') || '—'}
                              </Typography>
                              {(() => {
                                // Tests this person performs, with their share on each (ECG 30%, Echo 50%…).
                                const mine = (services.data ?? []).filter((x) => x.earningDoctorId === d._id && x.isActive);
                                if (!mine.length) return null;
                                return (
                                  <Typography variant="caption" color="primary.main" sx={{ display: 'block', fontWeight: 600 }}>
                                    {mine.length > 6
                                      ? `Share on ${mine.length} tests`
                                      : `Tests: ${mine.map((x) => `${x.name} ${rateText(x.share ?? d.commission?.diagnostics)}`).join(', ')}`}
                                  </Typography>
                                );
                              })()}
                            </Box>
                          </Stack>
                        </TableCell>
                        <TableCell>{deptName(d.departmentId)}</TableCell>
                        <TableCell>{d.room || '—'}</TableCell>
                        <TableCell>
                          {d.schedule.length
                            ? `${d.schedule.map((s) => DAYS[s.dayOfWeek]).join(', ')} · ${d.schedule[0].startTime}–${d.schedule[0].endTime}`
                            : '—'}
                        </TableCell>
                        <TableCell align="right" sx={{ fontWeight: 700 }}>
                          {formatRs(d.consultationFee)}
                        </TableCell>
                        <TableCell align="right">
                          {canEdit && (
                            <Tooltip title="Edit">
                              <IconButton size="small" sx={actionBtnSx} onClick={() => setDoctorDlg(d)}>
                                <EditOutlinedIcon fontSize="small" />
                              </IconButton>
                            </Tooltip>
                          )}
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </>
            )}

            {tab === 'departments' && (
              <>
                <TableHead sx={tableSx.head}>
                  <TableRow>
                    <TableCell>Department</TableCell>
                    <TableCell>Govt card</TableCell>
                    <TableCell align="right" />
                  </TableRow>
                </TableHead>
                <TableBody>
                  {(departments.data ?? []).map((d) => (
                    <TableRow key={d._id} sx={{ ...tableSx.row, opacity: d.isActive ? 1 : 0.5 }}>
                      <TableCell sx={{ fontWeight: 700 }}>{d.name}</TableCell>
                      <TableCell>
                        {d.govtCard.enabled
                          ? d.govtCard.regions.length
                            ? d.govtCard.regions.map((r) => REGION_LABEL[r] ?? r).join(', ')
                            : 'All Pakistan'
                          : 'No'}
                      </TableCell>
                      <TableCell align="right">
                        {canEdit && (
                          <IconButton size="small" sx={actionBtnSx} onClick={() => setDeptDlg(d)}>
                            <EditOutlinedIcon fontSize="small" />
                          </IconButton>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                  {departments.data?.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={3} align="center" sx={{ py: 5, color: 'text.secondary' }}>
                        No departments yet.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </>
            )}

            {tab === 'services' && (
              <>
                <TableHead sx={tableSx.head}>
                  <TableRow>
                    <TableCell>Name</TableCell>
                    <TableCell>Type</TableCell>
                    <TableCell>Performed by · share</TableCell>
                    <TableCell align="right">Price</TableCell>
                    <TableCell align="right" />
                  </TableRow>
                </TableHead>
                <TableBody>
                  {(services.data ?? []).map((s) => (
                    <TableRow key={s._id} sx={{ ...tableSx.row, opacity: s.isActive ? 1 : 0.5 }}>
                      <TableCell sx={{ fontWeight: 700 }}>{s.name}</TableCell>
                      <TableCell sx={{ textTransform: 'capitalize' }}>{s.category === 'radiology' ? 'X-Ray / Radiology' : s.category}</TableCell>
                      <TableCell sx={{ fontSize: 13 }}>{shareText(s)}</TableCell>
                      <TableCell align="right" sx={{ fontWeight: 700 }}>
                        {formatRs(s.price)}
                      </TableCell>
                      <TableCell align="right">
                        {canEdit && (
                          <IconButton size="small" sx={actionBtnSx} onClick={() => setSvcDlg(s)}>
                            <EditOutlinedIcon fontSize="small" />
                          </IconButton>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                  {services.data?.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={5} align="center" sx={{ py: 5, color: 'text.secondary' }}>
                        No tests or services yet.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </>
            )}
          </Table>
        </Box>
      </Paper>

      {doctorDlg && <DoctorDialog doctor={doctorDlg === 'new' ? null : doctorDlg} departments={(departments.data ?? []).filter((d) => d.isActive)} onClose={() => setDoctorDlg(null)} />}
      {deptDlg && <DepartmentDialog department={deptDlg === 'new' ? null : deptDlg} onClose={() => setDeptDlg(null)} />}
      {svcDlg && <ServiceDialog service={svcDlg === 'new' ? null : svcDlg} doctors={doctors.data ?? []} onClose={() => setSvcDlg(null)} />}
    </Stack>
  );
}
