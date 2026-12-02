'use client';

import AddOutlinedIcon from '@mui/icons-material/AddOutlined';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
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
  IconButton,
  MenuItem,
  Stack,
  Switch,
  Tab,
  Tabs,
  TextField,
  Typography,
} from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { FormDialogTitle, SubmitButton, dialogActionsSx, dialogCancelBtnSx, dialogContentSx, dialogPaperProps } from '@/components/DialogUI';
import { TableBody, TableCell, TableHead, TablePageShell, TableRow, actionBtnSx, tableSx } from '@/components/TableUI';
import { TableRowsSkeleton } from '@/components/LoadingUI';
import { showAppToast } from '@/components/AppToast';
import { useSession } from '@/app/_providers/SessionContext';
import { useServices } from '@/features/opd/queries';
import { usePackages, type PackageView } from '@/features/panels/PackageDialog';
import { usePayers, type PayerView } from '@/features/panels/PanelPicker';
import { api, errorMessage } from '@/lib/api-client';
import { formatRs } from '@/lib/money';
import { CLAIM_STATUS_LABEL, PAYER_KIND_LABEL } from '@/lib/payers';
import { formatPkDateTime } from '@/lib/tz';
import { PhoneField } from '@/components/PkFields';

interface ClaimView {
  _id: string;
  claimNo: string;
  payerId: string;
  payerName?: string;
  sourceType: 'token' | 'admission';
  sourceId: string;
  sourceLabel?: string;
  patientName?: string;
  mrNumber?: number;
  memberNo?: string;
  serviceDate: string;
  amount: number;
  status: 'pending' | 'submitted' | 'approved' | 'partly_approved' | 'rejected' | 'paid';
  payerRef?: string;
  approvedAmount?: number;
  deduction?: number;
  deductionReason?: string;
  paidAmount: number;
  outstanding: number;
  history: { at: string; status: string; note?: string; byName?: string }[];
}
type AgingRow = { payerId: string; payer: string; kind: string; creditDays: number; count: number; pending: number; buckets: Record<string, number>; overdue: number; total: number };

const STATUS_COLOR: Record<ClaimView['status'], 'default' | 'info' | 'success' | 'warning' | 'error'> = {
  pending: 'warning',
  submitted: 'info',
  approved: 'success',
  partly_approved: 'success',
  rejected: 'error',
  paid: 'default',
};

/* ── Claims ──────────────────────────────────────────────── */

function ClaimDialog({ claim, onClose }: { claim: ClaimView; onClose: () => void }) {
  const qc = useQueryClient();
  const [act, setAct] = useState<'approve' | 'reject' | 'pay' | null>(null);
  const [f, setF] = useState({ approved: String(claim.amount), reason: '', amount: String(claim.outstanding), method: 'bank', ref: '' });
  const m = useMutation({
    mutationFn: () =>
      api(`/api/claims/${claim._id}`, {
        body:
          act === 'approve'
            ? { action: 'approve', approvedAmount: Number(f.approved || 0), reason: f.reason || undefined }
            : act === 'reject'
              ? { action: 'reject', reason: f.reason }
              : { action: 'pay', amount: Number(f.amount || 0), method: f.method, reference: f.ref || undefined },
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['claims'] });
      void qc.invalidateQueries({ queryKey: ['claims-aging'] });
      showAppToast({ type: 'success', message: 'Claim updated' });
      onClose();
    },
  });
  const canDecide = ['pending', 'submitted'].includes(claim.status);
  const canPay = ['submitted', 'approved', 'partly_approved'].includes(claim.status) && claim.outstanding > 0;
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm" PaperProps={dialogPaperProps}>
      <FormDialogTitle title={`${claim.claimNo} · ${claim.payerName}`} subtitle={`${claim.patientName} (MR ${claim.mrNumber ?? '—'}) · ${claim.sourceLabel}${claim.memberNo ? ` · ${claim.memberNo}` : ''}`} />
      <DialogContent sx={dialogContentSx}>
        <Stack spacing={2}>
          {m.isError && <Alert severity="error">{errorMessage(m.error)}</Alert>}
          <Box sx={{ display: 'grid', gap: 1, gridTemplateColumns: 'repeat(4, 1fr)' }}>
            {[
              ['Claimed', formatRs(claim.amount)],
              ['Approved', claim.approvedAmount != null ? formatRs(claim.approvedAmount) : '—'],
              ['Received', formatRs(claim.paidAmount)],
              ['Outstanding', formatRs(claim.outstanding)],
            ].map(([l, v]) => (
              <Box key={l}>
                <Typography variant="caption" color="text.secondary" fontWeight={700}>
                  {l}
                </Typography>
                <Typography fontWeight={800}>{v}</Typography>
              </Box>
            ))}
          </Box>
          {claim.deductionReason && <Alert severity={claim.status === 'rejected' ? 'error' : 'warning'}>{claim.status === 'rejected' ? 'Rejected' : `Deducted ${formatRs(claim.deduction ?? 0)}`}: {claim.deductionReason}</Alert>}
          {act === 'approve' && (
            <Stack spacing={1.5}>
              <TextField label="Approved amount" type="number" value={f.approved} onChange={(e) => setF({ ...f, approved: e.target.value })} helperText="Less than claimed = Partly approved (write the reason)." />
              <TextField label="Deduction reason" value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} />
            </Stack>
          )}
          {act === 'reject' && <TextField label="Why rejected" value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} />}
          {act === 'pay' && (
            <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: '1fr 1fr 1fr' }}>
              <TextField label="Amount received" type="number" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} />
              <TextField select label="By" value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })}>
                {['bank', 'cheque', 'cash', 'easypaisa', 'jazzcash'].map((x) => (
                  <MenuItem key={x} value={x} sx={{ textTransform: 'capitalize' }}>
                    {x}
                  </MenuItem>
                ))}
              </TextField>
              <TextField label="Cheque / TT no." value={f.ref} onChange={(e) => setF({ ...f, ref: e.target.value })} />
            </Box>
          )}
          <Box>
            <Typography variant="caption" color="text.secondary" fontWeight={700}>
              History
            </Typography>
            {claim.history.map((h, i) => (
              <Typography key={i} variant="body2" color="text.secondary">
                {formatPkDateTime(h.at)} · {h.note} {h.byName ? `· ${h.byName}` : ''}
              </Typography>
            ))}
          </Box>
        </Stack>
      </DialogContent>
      <DialogActions sx={dialogActionsSx}>
        <Button onClick={act ? () => setAct(null) : onClose} sx={dialogCancelBtnSx}>
          {act ? 'Back' : 'Close'}
        </Button>
        {!act && canDecide && (
          <>
            <Button color="error" onClick={() => setAct('reject')}>
              Reject
            </Button>
            <Button variant="outlined" onClick={() => setAct('approve')}>
              Approve
            </Button>
          </>
        )}
        {!act && canPay && (
          <Button variant="contained" onClick={() => setAct('pay')}>
            Payment received
          </Button>
        )}
        {act && (
          <SubmitButton loading={m.isPending} color={act === 'reject' ? 'error' : 'primary'} disabled={act === 'reject' && f.reason.trim().length < 3} onClick={() => m.mutate()}>
            Save
          </SubmitButton>
        )}
      </DialogActions>
    </Dialog>
  );
}

function ClaimsTab() {
  const qc = useQueryClient();
  const { data: payers = [] } = usePayers(true);
  const [status, setStatus] = useState('open');
  const [payerId, setPayerId] = useState('');
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [open, setOpen] = useState<ClaimView | null>(null);
  const [ref, setRef] = useState('');
  const { data = [], isLoading, isFetching, isError, error } = useQuery({
    queryKey: ['claims', status, payerId, q],
    queryFn: () => api<ClaimView[]>(`/api/claims?status=${status}${payerId ? `&payerId=${payerId}` : ''}${q ? `&q=${encodeURIComponent(q)}` : ''}`),
  });
  const submit = useMutation({
    mutationFn: () => api<{ submitted: number }>('/api/claims/submit', { body: { ids: picked, payerRef: ref || undefined } }),
    onSuccess: (r) => {
      setPicked([]);
      setRef('');
      void qc.invalidateQueries({ queryKey: ['claims'] });
      showAppToast({ type: 'success', message: `${r.submitted} claim(s) submitted` });
    },
  });
  const pendingRows = data.filter((c) => c.status === 'pending');
  return (
    <>
      <TablePageShell
        title="Claims"
        subtitle={`${data.length} claims · outstanding ${formatRs(data.reduce((s, c) => s + c.outstanding, 0))}`}
        fetching={isFetching && !isLoading}
        toolbar={
          <Stack direction="row" spacing={1.5} alignItems="center" flexWrap="wrap" useFlexGap>
            <TextField size="small" select label="Status" value={status} onChange={(e) => (setStatus(e.target.value), setPicked([]))} sx={{ minWidth: 150 }}>
              <MenuItem value="open">Open (not paid)</MenuItem>
              <MenuItem value="">All</MenuItem>
              {Object.entries(CLAIM_STATUS_LABEL).map(([k, v]) => (
                <MenuItem key={k} value={k}>
                  {v}
                </MenuItem>
              ))}
            </TextField>
            <TextField size="small" select label="Payer" value={payerId} onChange={(e) => setPayerId(e.target.value)} sx={{ minWidth: 170 }}>
              <MenuItem value="">All payers</MenuItem>
              {payers.map((p) => (
                <MenuItem key={p._id} value={p._id}>
                  {p.name}
                </MenuItem>
              ))}
            </TextField>
            <TextField size="small" label="Patient, MR, claim no." value={q} onChange={(e) => setQ(e.target.value)} />
            {picked.length > 0 && (
              <>
                <TextField size="small" label="Batch / payer ref" value={ref} onChange={(e) => setRef(e.target.value)} />
                <Button variant="contained" disabled={submit.isPending} onClick={() => submit.mutate()}>
                  Submit {picked.length}
                </Button>
              </>
            )}
          </Stack>
        }
        error={isError || submit.isError ? <Alert severity="error" sx={{ m: 2 }}>{errorMessage(error ?? submit.error)}</Alert> : null}
      >
        <TableHead sx={tableSx.head}>
          <TableRow>
            <TableCell padding="checkbox">
              <Checkbox size="small" disabled={pendingRows.length === 0} checked={pendingRows.length > 0 && picked.length === pendingRows.length} onChange={(e) => setPicked(e.target.checked ? pendingRows.map((c) => c._id) : [])} />
            </TableCell>
            <TableCell>Claim</TableCell>
            <TableCell>Patient</TableCell>
            <TableCell>Payer</TableCell>
            <TableCell>Service</TableCell>
            <TableCell align="right">Claimed</TableCell>
            <TableCell align="right">Outstanding</TableCell>
            <TableCell>Status</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {isLoading ? (
            <TableRowsSkeleton cols={8} rows={4} />
          ) : data.length === 0 ? (
            <TableRow>
              <TableCell colSpan={8} align="center" sx={{ py: 5, color: 'text.secondary' }}>
                No claims.
              </TableCell>
            </TableRow>
          ) : (
            data.map((c) => (
              <TableRow key={c._id} hover sx={{ ...tableSx.row, cursor: 'pointer' }} onClick={() => setOpen(c)}>
                <TableCell padding="checkbox" onClick={(e) => e.stopPropagation()}>
                  {c.status === 'pending' && <Checkbox size="small" checked={picked.includes(c._id)} onChange={(e) => setPicked(e.target.checked ? [...picked, c._id] : picked.filter((x) => x !== c._id))} />}
                </TableCell>
                <TableCell sx={{ fontWeight: 800, whiteSpace: 'nowrap' }}>{c.claimNo}</TableCell>
                <TableCell>
                  <Typography fontWeight={700} fontSize={14}>
                    {c.patientName}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    MR {c.mrNumber}
                    {c.memberNo ? ` · ${c.memberNo}` : ''}
                  </Typography>
                </TableCell>
                <TableCell>{c.payerName}</TableCell>
                <TableCell>
                  {c.sourceLabel}
                  <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                    {formatPkDateTime(c.serviceDate)}
                  </Typography>
                </TableCell>
                <TableCell align="right">{formatRs(c.amount)}</TableCell>
                <TableCell align="right" sx={{ fontWeight: 800 }}>
                  {formatRs(c.outstanding)}
                </TableCell>
                <TableCell>
                  <Chip size="small" color={STATUS_COLOR[c.status]} label={CLAIM_STATUS_LABEL[c.status]} />
                </TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </TablePageShell>
      {open && <ClaimDialog claim={open} onClose={() => setOpen(null)} />}
    </>
  );
}

function AgingTab() {
  const { data, isLoading, isError, error } = useQuery({ queryKey: ['claims-aging'], queryFn: () => api<{ rows: AgingRow[]; total: number }>('/api/claims/aging') });
  const rows = data?.rows ?? [];
  return (
    <TablePageShell title="Claims aging" subtitle={`Outstanding ${formatRs(data?.total ?? 0)} · days since the service; overdue = past the payer's credit days`} error={isError ? <Alert severity="error" sx={{ m: 2 }}>{errorMessage(error)}</Alert> : null}>
      <TableHead sx={tableSx.head}>
        <TableRow>
          <TableCell>Payer</TableCell>
          <TableCell align="right">Claims</TableCell>
          <TableCell align="right">Not submitted</TableCell>
          <TableCell align="right">0–30</TableCell>
          <TableCell align="right">31–60</TableCell>
          <TableCell align="right">61–90</TableCell>
          <TableCell align="right">90+</TableCell>
          <TableCell align="right">Overdue</TableCell>
          <TableCell align="right">Total</TableCell>
        </TableRow>
      </TableHead>
      <TableBody>
        {isLoading ? (
          <TableRowsSkeleton cols={9} rows={3} />
        ) : rows.length === 0 ? (
          <TableRow>
            <TableCell colSpan={9} align="center" sx={{ py: 5, color: 'text.secondary' }}>
              Nothing outstanding.
            </TableCell>
          </TableRow>
        ) : (
          rows.map((r) => (
            <TableRow key={r.payerId} sx={tableSx.row}>
              <TableCell sx={{ fontWeight: 800 }}>
                {r.payer}
                <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                  {PAYER_KIND_LABEL[r.kind] ?? r.kind} · {r.creditDays} credit days
                </Typography>
              </TableCell>
              <TableCell align="right">{r.count}</TableCell>
              <TableCell align="right">{formatRs(r.pending)}</TableCell>
              {['0-30', '31-60', '61-90', '90+'].map((b) => (
                <TableCell key={b} align="right">
                  {formatRs(r.buckets[b] ?? 0)}
                </TableCell>
              ))}
              <TableCell align="right" sx={{ color: r.overdue > 0 ? 'error.main' : undefined, fontWeight: 800 }}>
                {formatRs(r.overdue)}
              </TableCell>
              <TableCell align="right" sx={{ fontWeight: 900 }}>
                {formatRs(r.total)}
              </TableCell>
            </TableRow>
          ))
        )}
      </TableBody>
    </TablePageShell>
  );
}

/* ── Payers ──────────────────────────────────────────────── */

function PayerDialog({ payer, onClose }: { payer: PayerView | null; onClose: () => void }) {
  const qc = useQueryClient();
  const { data: services = [] } = useServices();
  const [f, setF] = useState({
    name: payer?.name ?? '',
    kind: payer?.kind ?? 'panel',
    code: payer?.code ?? '',
    contactName: payer?.contactName ?? '',
    phone: payer?.phone ?? '',
    coPayPercent: String(payer?.coPayPercent ?? 0),
    creditDays: String(payer?.creditDays ?? 30),
    discountPercent: String(payer?.discountPercent ?? 0),
    consultationFee: payer?.consultationFee != null ? String(payer.consultationFee) : '',
    opd: payer?.opd ?? true,
    ipd: payer?.ipd ?? true,
    isActive: payer?.isActive ?? true,
  });
  const [rates, setRates] = useState<{ serviceId: string; name: string; price: string }[]>((payer?.rateCard ?? []).map((r) => ({ serviceId: r.serviceId, name: r.name ?? '', price: String(r.price) })));
  const set = (k: keyof typeof f, v: string | boolean) => setF((x) => ({ ...x, [k]: v }));
  const save = useMutation({
    mutationFn: () => {
      const body = {
        ...f,
        code: f.code || undefined,
        contactName: f.contactName || undefined,
        phone: f.phone || undefined,
        coPayPercent: Number(f.coPayPercent || 0),
        creditDays: Number(f.creditDays || 0),
        discountPercent: Number(f.discountPercent || 0),
        consultationFee: f.consultationFee === '' ? undefined : Number(f.consultationFee),
        rateCard: rates.filter((r) => r.serviceId).map((r) => ({ serviceId: r.serviceId, name: r.name, price: Number(r.price || 0) })),
      };
      return payer ? api(`/api/payers/${payer._id}`, { method: 'PATCH', body }) : api('/api/payers', { body });
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['payers'] });
      showAppToast({ type: 'success', message: 'Saved' });
      onClose();
    },
  });
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="md" PaperProps={dialogPaperProps}>
      <FormDialogTitle title={payer ? `Edit ${payer.name}` : 'New panel / insurance'} subtitle="Rate card prices win; other items get the discount. Patient pays the co-pay, the rest is claimed." />
      <DialogContent sx={dialogContentSx}>
        <Stack spacing={2} sx={{ pt: 0.5 }}>
          {save.isError && <Alert severity="error">{errorMessage(save.error)}</Alert>}
          <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: '2fr 1fr 1fr' } }}>
            <TextField label="Name" autoFocus value={f.name} onChange={(e) => set('name', e.target.value)} placeholder="PTCL panel, Jubilee Health…" />
            <TextField select label="Type" value={f.kind} onChange={(e) => set('kind', e.target.value)}>
              {Object.entries(PAYER_KIND_LABEL).map(([k, v]) => (
                <MenuItem key={k} value={k}>
                  {v}
                </MenuItem>
              ))}
            </TextField>
            <TextField label="Code" value={f.code} onChange={(e) => set('code', e.target.value)} />
            <TextField label="Contact person" value={f.contactName} onChange={(e) => set('contactName', e.target.value)} />
            <PhoneField kind="phone" label="Phone" value={f.phone} onChange={(v) => set('phone', v)} />
            <TextField label="Credit days" type="number" value={f.creditDays} onChange={(e) => set('creditDays', e.target.value)} />
            <TextField label="Patient co-pay %" type="number" value={f.coPayPercent} onChange={(e) => set('coPayPercent', e.target.value)} />
            <TextField label="Discount % (items not on rate card)" type="number" value={f.discountPercent} onChange={(e) => set('discountPercent', e.target.value)} />
            <TextField label="Consultation fee (empty = doctor's fee)" type="number" value={f.consultationFee} onChange={(e) => set('consultationFee', e.target.value)} />
          </Box>
          <Stack direction="row" spacing={2}>
            <FormControlLabel control={<Switch checked={f.opd} onChange={(e) => set('opd', e.target.checked)} />} label="OPD" />
            <FormControlLabel control={<Switch checked={f.ipd} onChange={(e) => set('ipd', e.target.checked)} />} label="Admissions" />
            {payer && <FormControlLabel control={<Switch checked={f.isActive} onChange={(e) => set('isActive', e.target.checked)} />} label="Active" />}
          </Stack>
          <Box>
            <Typography variant="caption" color="text.secondary" fontWeight={700}>
              Rate card ({rates.length})
            </Typography>
            <Stack spacing={1} sx={{ mt: 1 }}>
              {rates.map((r, i) => (
                <Stack key={i} direction="row" spacing={1} alignItems="center">
                  <Autocomplete
                    size="small"
                    sx={{ flex: 1 }}
                    options={services}
                    getOptionLabel={(s) => `${s.name} (normal ${formatRs(s.price)})`}
                    value={services.find((s) => s._id === r.serviceId) ?? null}
                    onChange={(_, s) => setRates(rates.map((x, j) => (j === i ? { ...x, serviceId: s?._id ?? '', name: s?.name ?? '' } : x)))}
                    renderInput={(p) => <TextField {...p} label="Test / service" />}
                  />
                  <TextField size="small" type="number" label="Panel price" value={r.price} onChange={(e) => setRates(rates.map((x, j) => (j === i ? { ...x, price: e.target.value } : x)))} sx={{ width: 130 }} />
                  <IconButton onClick={() => setRates(rates.filter((_, j) => j !== i))}>
                    <DeleteOutlineIcon fontSize="small" />
                  </IconButton>
                </Stack>
              ))}
              <Button size="small" startIcon={<AddOutlinedIcon />} onClick={() => setRates([...rates, { serviceId: '', name: '', price: '' }])} sx={{ alignSelf: 'flex-start' }}>
                Rate
              </Button>
            </Stack>
          </Box>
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

function PayersTab() {
  const user = useSession();
  const canEdit = ['owner', 'manager'].includes(user.role);
  const { data = [], isLoading } = usePayers(true);
  const [dlg, setDlg] = useState<PayerView | null | 'new'>(null);
  return (
    <>
      <TablePageShell
        title="Payers"
        subtitle="Govt card schemes appear here by themselves once used."
        action={
          canEdit && (
            <Button variant="contained" startIcon={<AddOutlinedIcon />} onClick={() => setDlg('new')}>
              New panel
            </Button>
          )
        }
      >
        <TableHead sx={tableSx.head}>
          <TableRow>
            <TableCell>Name</TableCell>
            <TableCell>Type</TableCell>
            <TableCell align="right">Co-pay</TableCell>
            <TableCell align="right">Discount</TableCell>
            <TableCell align="right">Rates</TableCell>
            <TableCell align="right">Credit days</TableCell>
            <TableCell>Covers</TableCell>
            <TableCell align="right" />
          </TableRow>
        </TableHead>
        <TableBody>
          {isLoading ? (
            <TableRowsSkeleton cols={8} rows={3} />
          ) : (
            data.map((p) => (
              <TableRow key={p._id} sx={{ ...tableSx.row, opacity: p.isActive ? 1 : 0.5 }}>
                <TableCell sx={{ fontWeight: 800 }}>{p.name}</TableCell>
                <TableCell>{PAYER_KIND_LABEL[p.kind]}</TableCell>
                <TableCell align="right">{p.coPayPercent}%</TableCell>
                <TableCell align="right">{p.discountPercent}%</TableCell>
                <TableCell align="right">{p.rateCard.length}</TableCell>
                <TableCell align="right">{p.creditDays}</TableCell>
                <TableCell>{[p.opd ? 'OPD' : '', p.ipd ? 'IPD' : ''].filter(Boolean).join(' + ')}</TableCell>
                <TableCell align="right">
                  {canEdit && p.kind !== 'govt_card' && (
                    <IconButton size="small" sx={actionBtnSx} onClick={() => setDlg(p)}>
                      <EditOutlinedIcon fontSize="small" />
                    </IconButton>
                  )}
                </TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </TablePageShell>
      {dlg && <PayerDialog payer={dlg === 'new' ? null : dlg} onClose={() => setDlg(null)} />}
    </>
  );
}

/* ── Packages ────────────────────────────────────────────── */

function PackageEditDialog({ pkg, onClose }: { pkg: PackageView | null; onClose: () => void }) {
  const qc = useQueryClient();
  const { data: services = [] } = useServices();
  const [f, setF] = useState({ name: pkg?.name ?? '', price: pkg ? String(pkg.price) : '', roomDays: String(pkg?.roomDays ?? 0), notes: pkg?.notes ?? '', isActive: pkg?.isActive ?? true });
  const [covers, setCovers] = useState(pkg?.covers ?? { visits: true, procedures: true, medicines: false, serviceIds: [] as string[] });
  const save = useMutation({
    mutationFn: () => {
      const body = { name: f.name, price: Number(f.price || 0), roomDays: Number(f.roomDays || 0), notes: f.notes || undefined, isActive: f.isActive, covers };
      return pkg ? api(`/api/packages/${pkg._id}`, { method: 'PATCH', body }) : api('/api/packages', { body });
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['packages'] });
      showAppToast({ type: 'success', message: 'Package saved' });
      onClose();
    },
  });
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm" PaperProps={dialogPaperProps}>
      <FormDialogTitle title={pkg ? `Edit ${pkg.name}` : 'New package'} subtitle="One price for the stay. What it covers is not billed again; anything else is extra." />
      <DialogContent sx={dialogContentSx}>
        <Stack spacing={2} sx={{ pt: 0.5 }}>
          {save.isError && <Alert severity="error">{errorMessage(save.error)}</Alert>}
          <TextField label="Name" autoFocus value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="C-section (2 ward days)" />
          <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: '1fr 1fr' }}>
            <TextField label="Package price (Rs)" type="number" value={f.price} onChange={(e) => setF({ ...f, price: e.target.value })} />
            <TextField label="Ward days included" type="number" value={f.roomDays} onChange={(e) => setF({ ...f, roomDays: e.target.value })} />
          </Box>
          <Stack direction="row" flexWrap="wrap">
            <FormControlLabel control={<Checkbox checked={covers.visits} onChange={(e) => setCovers({ ...covers, visits: e.target.checked })} />} label="Doctor visits" />
            <FormControlLabel control={<Checkbox checked={covers.procedures} onChange={(e) => setCovers({ ...covers, procedures: e.target.checked })} />} label="OT / procedure" />
            <FormControlLabel control={<Checkbox checked={covers.medicines} onChange={(e) => setCovers({ ...covers, medicines: e.target.checked })} />} label="Medicines" />
          </Stack>
          <Autocomplete
            multiple
            options={services}
            getOptionLabel={(s) => s.name}
            value={services.filter((s) => covers.serviceIds.includes(s._id))}
            onChange={(_, v) => setCovers({ ...covers, serviceIds: v.map((s) => s._id) })}
            renderInput={(p) => <TextField {...p} label="Tests included" />}
          />
          <TextField label="Notes" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} />
          {pkg && <FormControlLabel control={<Switch checked={f.isActive} onChange={(e) => setF({ ...f, isActive: e.target.checked })} />} label="Active" />}
        </Stack>
      </DialogContent>
      <DialogActions sx={dialogActionsSx}>
        <Button onClick={onClose} sx={dialogCancelBtnSx}>
          Cancel
        </Button>
        <SubmitButton loading={save.isPending} disabled={f.name.trim().length < 2 || f.price === ''} onClick={() => save.mutate()}>
          Save
        </SubmitButton>
      </DialogActions>
    </Dialog>
  );
}

function PackagesTab() {
  const user = useSession();
  const canEdit = ['owner', 'manager'].includes(user.role);
  const { data = [], isLoading } = usePackages(true);
  const [dlg, setDlg] = useState<PackageView | null | 'new'>(null);
  return (
    <>
      <TablePageShell
        title="Packages"
        subtitle="Applied from the patient's admission page (Add package)."
        action={
          canEdit && (
            <Button variant="contained" startIcon={<AddOutlinedIcon />} onClick={() => setDlg('new')}>
              New package
            </Button>
          )
        }
      >
        <TableHead sx={tableSx.head}>
          <TableRow>
            <TableCell>Package</TableCell>
            <TableCell align="right">Price</TableCell>
            <TableCell align="right">Ward days</TableCell>
            <TableCell>Covers</TableCell>
            <TableCell align="right" />
          </TableRow>
        </TableHead>
        <TableBody>
          {isLoading ? (
            <TableRowsSkeleton cols={5} rows={3} />
          ) : data.length === 0 ? (
            <TableRow>
              <TableCell colSpan={5} align="center" sx={{ py: 5, color: 'text.secondary' }}>
                No packages yet.
              </TableCell>
            </TableRow>
          ) : (
            data.map((p) => (
              <TableRow key={p._id} sx={{ ...tableSx.row, opacity: p.isActive ? 1 : 0.5 }}>
                <TableCell sx={{ fontWeight: 800 }}>{p.name}</TableCell>
                <TableCell align="right">{formatRs(p.price)}</TableCell>
                <TableCell align="right">{p.roomDays}</TableCell>
                <TableCell>
                  {[p.covers.visits ? 'visits' : '', p.covers.procedures ? 'OT' : '', p.covers.medicines ? 'medicines' : '', p.covers.serviceIds.length ? `${p.covers.serviceIds.length} test(s)` : ''].filter(Boolean).join(', ') || '—'}
                </TableCell>
                <TableCell align="right">
                  {canEdit && (
                    <IconButton size="small" sx={actionBtnSx} onClick={() => setDlg(p)}>
                      <EditOutlinedIcon fontSize="small" />
                    </IconButton>
                  )}
                </TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </TablePageShell>
      {dlg && <PackageEditDialog pkg={dlg === 'new' ? null : dlg} onClose={() => setDlg(null)} />}
    </>
  );
}

/** Panels & Claims (handover phase 5): payers with rate cards, packages, claims lifecycle and aging. */
export default function PanelsPage() {
  const theme = useTheme();
  const [tab, setTab] = useState<'claims' | 'aging' | 'payers' | 'packages'>('claims');
  return (
    <Stack spacing={2.5} sx={{ pb: 2 }}>
      <Box sx={{ display: 'flex', alignItems: { sm: 'flex-end' }, flexDirection: { xs: 'column', sm: 'row' }, gap: 2, justifyContent: 'space-between' }}>
        <Box>
          <Typography variant="body2" color="text.secondary" fontWeight={600}>
            Govt card, corporate panels and insurance
          </Typography>
          <Typography variant="h4" fontWeight={900} sx={{ letterSpacing: '-0.02em', mt: 0.25 }}>
            Panels & Claims
          </Typography>
        </Box>
        <Tabs
          value={tab}
          onChange={(_, v) => setTab(v)}
          variant="scrollable"
          sx={{
            minHeight: 0,
            bgcolor: alpha(theme.palette.text.primary, 0.05),
            borderRadius: 99,
            p: '4px',
            '& .MuiTabs-indicator': { height: '100%', borderRadius: 99, bgcolor: 'background.paper', boxShadow: theme.shadows[2], zIndex: 0 },
            '& .MuiTab-root': { zIndex: 1, minHeight: 0, py: 0.85, px: 2.2, borderRadius: 99, textTransform: 'none', fontWeight: 600 },
          }}
        >
          <Tab value="claims" disableRipple label="Claims" />
          <Tab value="aging" disableRipple label="Aging" />
          <Tab value="payers" disableRipple label="Payers" />
          <Tab value="packages" disableRipple label="Packages" />
        </Tabs>
      </Box>
      {tab === 'claims' && <ClaimsTab />}
      {tab === 'aging' && <AgingTab />}
      {tab === 'payers' && <PayersTab />}
      {tab === 'packages' && <PackagesTab />}
    </Stack>
  );
}
