'use client';

import AddOutlinedIcon from '@mui/icons-material/AddOutlined';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import ReceiptLongOutlinedIcon from '@mui/icons-material/ReceiptLongOutlined';
import PaymentsOutlinedIcon from '@mui/icons-material/PaymentsOutlined';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  IconButton,
  MenuItem,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from '@mui/material';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { FormDialogTitle, SubmitButton, dialogActionsSx, dialogCancelBtnSx, dialogContentSx, dialogPaperProps } from '@/components/DialogUI';
import { TableBody, TableCell, TableHead, TablePageShell, TableRow, actionBtnSx, tableSx } from '@/components/TableUI';
import { TableRowsSkeleton } from '@/components/LoadingUI';
import { showAppToast } from '@/components/AppToast';
import { api, errorMessage } from '@/lib/api-client';
import { formatRs, PAYMENT_METHOD_LABEL, type PaymentMethod } from '@/lib/money';
import { formatPkDateTime, pkDate } from '@/lib/tz';
import { purchaseNo, type ProductView, type PurchaseView, type SupplierView } from './types';
import { PhoneField } from '@/components/PkFields';
import { useSession } from '@/app/_providers/SessionContext';

const PAY_METHODS = ['cash', 'easypaisa', 'jazzcash', 'bank', 'cheque'] as const;

interface Line {
  product: ProductView | null;
  batchNumber: string;
  expiry: string;
  packs: string;
  loose: string;
  bonus: string;
  packCost: string;
}
const emptyLine = (): Line => ({ product: null, batchNumber: '', expiry: '', packs: '', loose: '', bonus: '', packCost: '' });

function useSuppliers() {
  return useQuery({ queryKey: ['suppliers'], queryFn: () => api<SupplierView[]>('/api/pharmacy/suppliers') });
}

function PurchaseDialog({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const suppliers = useSuppliers();
  const products = useQuery({ queryKey: ['products', '', 'all'], queryFn: () => api<ProductView[]>('/api/pharmacy/products?filter=') });
  const [supplier, setSupplier] = useState<SupplierView | string | null>(null);
  const [invoice, setInvoice] = useState('');
  const [date, setDate] = useState(pkDate());
  const [lines, setLines] = useState<Line[]>([emptyLine()]);
  const [discount, setDiscount] = useState('');
  const [tax, setTax] = useState('');
  const [freight, setFreight] = useState('');
  const [paid, setPaid] = useState('');
  const [method, setMethod] = useState<(typeof PAY_METHODS)[number]>('cash');
  const setLine = (i: number, patch: Partial<Line>) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));

  const lineTotal = (l: Line) => {
    const per = l.product?.unitsPerPack ?? 1;
    return Math.round(Number(l.packs || 0) * Number(l.packCost || 0) + (Number(l.loose || 0) * Number(l.packCost || 0)) / per);
  };
  const subtotal = lines.reduce((s, l) => s + lineTotal(l), 0);
  const total = Math.max(0, subtotal - Math.min(subtotal, Number(discount || 0)) + Number(tax || 0) + Number(freight || 0));

  const save = useMutation({
    mutationFn: () =>
      api('/api/pharmacy/purchases', {
        body: {
          supplierId: typeof supplier === 'object' && supplier ? supplier._id : undefined,
          newSupplier: typeof supplier === 'string' && supplier.trim() ? { name: supplier.trim() } : undefined,
          supplierInvoice: invoice || undefined,
          date,
          lines: lines
            .filter((l) => l.product)
            .map((l) => ({ productId: l.product!._id, batchNumber: l.batchNumber, expiry: l.expiry, packs: Number(l.packs || 0), loose: Number(l.loose || 0), bonus: Number(l.bonus || 0), packCost: Number(l.packCost || 0) })),
          discount: Number(discount || 0),
          tax: Number(tax || 0),
          freight: Number(freight || 0),
          paid: paid === '' ? 0 : Number(paid),
          paidMethod: method,
        },
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['purchases'] });
      void qc.invalidateQueries({ queryKey: ['products'] });
      void qc.invalidateQueries({ queryKey: ['suppliers'] });
      void qc.invalidateQueries({ queryKey: ['pos-catalog'] });
      showAppToast({ type: 'success', message: 'Stock received' });
      onClose();
    },
  });

  const ok = Boolean(supplier) && lines.some((l) => l.product) && lines.every((l) => !l.product || (l.batchNumber && l.expiry && (Number(l.packs) > 0 || Number(l.loose) > 0) && l.packCost !== ''));

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="lg" PaperProps={dialogPaperProps}>
      <FormDialogTitle title="Receive stock (purchase)" subtitle="Each line becomes a batch. Expiry as on the box: 03/27 or 2027-03-31." />
      <DialogContent sx={dialogContentSx}>
        <Stack spacing={2} sx={{ pt: 0.5 }}>
          {save.isError && <Alert severity="error">{errorMessage(save.error)}</Alert>}
          <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: '2fr 1fr 1fr' } }}>
            <Autocomplete
              freeSolo
              options={(suppliers.data ?? []).filter((s) => s.isActive)}
              value={supplier}
              onChange={(_, v) => setSupplier(v)}
              onInputChange={(_, v, reason) => reason === 'input' && setSupplier(v)}
              getOptionLabel={(s) => (typeof s === 'string' ? s : `${s.name}${s.balance ? ` (owed ${formatRs(s.balance)})` : ''}`)}
              renderInput={(p) => <TextField {...p} label="Supplier (pick, or type a new name)" autoFocus />}
            />
            <TextField label="Supplier bill #" value={invoice} onChange={(e) => setInvoice(e.target.value)} />
            <TextField label="Date" type="date" value={date} onChange={(e) => setDate(e.target.value)} slotProps={{ htmlInput: { max: pkDate() } }} />
          </Box>
          <Box sx={{ overflowX: 'auto' }}>
            <Stack spacing={1} sx={{ minWidth: 980 }}>
              <Stack direction="row" spacing={1} sx={{ color: 'text.secondary', fontSize: 11, fontWeight: 800, textTransform: 'uppercase', px: 0.5 }}>
                <Box sx={{ width: 260 }}>Medicine</Box>
                <Box sx={{ width: 110 }}>Batch</Box>
                <Box sx={{ width: 100 }}>Expiry</Box>
                <Box sx={{ width: 80 }}>Packs</Box>
                <Box sx={{ width: 80 }}>Loose</Box>
                <Box sx={{ width: 80 }}>Bonus</Box>
                <Box sx={{ width: 100 }}>Cost / pack</Box>
                <Box sx={{ width: 90, textAlign: 'right' }}>Total</Box>
              </Stack>
              {lines.map((l, i) => (
                <Stack key={i} direction="row" spacing={1} alignItems="center">
                  <Autocomplete
                    size="small"
                    options={products.data ?? []}
                    value={l.product}
                    onChange={(_, v) => setLine(i, { product: v, packCost: v?.purchasePrice ? String(Math.round(v.purchasePrice * v.unitsPerPack)) : l.packCost })}
                    getOptionLabel={(p) => `${p.name} (${p.packName} of ${p.unitsPerPack})`}
                    isOptionEqualToValue={(a, b) => a._id === b._id}
                    renderInput={(p) => <TextField {...p} placeholder="Medicine" />}
                    sx={{ width: 260 }}
                  />
                  <TextField size="small" value={l.batchNumber} onChange={(e) => setLine(i, { batchNumber: e.target.value })} sx={{ width: 110 }} />
                  <TextField size="small" placeholder="03/27" value={l.expiry} onChange={(e) => setLine(i, { expiry: e.target.value })} sx={{ width: 100 }} />
                  <TextField size="small" type="number" value={l.packs} onChange={(e) => setLine(i, { packs: e.target.value })} sx={{ width: 80 }} />
                  <TextField size="small" type="number" value={l.loose} onChange={(e) => setLine(i, { loose: e.target.value })} sx={{ width: 80 }} />
                  <TextField size="small" type="number" value={l.bonus} onChange={(e) => setLine(i, { bonus: e.target.value })} sx={{ width: 80 }} />
                  <TextField size="small" type="number" value={l.packCost} onChange={(e) => setLine(i, { packCost: e.target.value })} sx={{ width: 100 }} />
                  <Typography fontWeight={800} sx={{ width: 90, textAlign: 'right' }}>
                    {formatRs(lineTotal(l))}
                  </Typography>
                  <IconButton size="small" onClick={() => setLines((ls) => (ls.length > 1 ? ls.filter((_, j) => j !== i) : [emptyLine()]))}>
                    <DeleteOutlineIcon fontSize="small" />
                  </IconButton>
                </Stack>
              ))}
              <Button size="small" startIcon={<AddOutlinedIcon />} onClick={() => setLines((ls) => [...ls, emptyLine()])} sx={{ alignSelf: 'flex-start' }}>
                Add line
              </Button>
            </Stack>
          </Box>
          <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr 1fr' }, alignItems: 'center' }}>
            <TextField label="Discount (Rs)" type="number" value={discount} onChange={(e) => setDiscount(e.target.value)} />
            <TextField label="Sales tax / GST (Rs)" type="number" value={tax} onChange={(e) => setTax(e.target.value)} />
            <TextField label="Freight / delivery (Rs)" type="number" value={freight} onChange={(e) => setFreight(e.target.value)} />
          </Box>
          <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr 1fr auto' }, alignItems: 'center' }}>
            <Typography variant="body2" color="text.secondary">
              Items {formatRs(subtotal)}
              {Number(discount) > 0 && ` − discount ${formatRs(Number(discount))}`}
              {Number(tax) > 0 && ` + tax ${formatRs(Number(tax))}`}
              {Number(freight) > 0 && ` + freight ${formatRs(Number(freight))}`}
            </Typography>
            <TextField label="Paid now (Rs)" type="number" value={paid} onChange={(e) => setPaid(e.target.value)} helperText={`Rest (${formatRs(Math.max(0, total - Number(paid || 0)))}) is owed to the supplier`} />
            <TextField select label="Paid by" value={method} onChange={(e) => setMethod(e.target.value as typeof method)}>
              {PAY_METHODS.map((m) => (
                <MenuItem key={m} value={m}>
                  {PAYMENT_METHOD_LABEL[m]}
                </MenuItem>
              ))}
            </TextField>
            <Box sx={{ textAlign: 'right' }}>
              <Typography variant="caption" color="text.secondary">
                Bill total
              </Typography>
              <Typography fontWeight={900} fontSize={22}>
                {formatRs(total)}
              </Typography>
            </Box>
          </Box>
        </Stack>
      </DialogContent>
      <DialogActions sx={dialogActionsSx}>
        <Button onClick={onClose} sx={dialogCancelBtnSx}>
          Cancel
        </Button>
        <SubmitButton loading={save.isPending} disabled={!ok} onClick={() => save.mutate()}>
          Receive stock
        </SubmitButton>
      </DialogActions>
    </Dialog>
  );
}

export function PurchasesTab() {
  const today = pkDate();
  const [from, setFrom] = useState(today.slice(0, 8) + '01');
  const [to, setTo] = useState(today);
  const [adding, setAdding] = useState(false);
  const { data = [], isLoading, isFetching, isError, error } = useQuery({ queryKey: ['purchases', from, to], queryFn: () => api<PurchaseView[]>(`/api/pharmacy/purchases?from=${from}&to=${to}`) });
  return (
    <>
      <TablePageShell
        title="Purchases"
        subtitle="Stock received from suppliers. Supplier balances change only through purchases, payments, returns and recorded adjustments."
        fetching={isFetching && !isLoading}
        action={
          <Button variant="contained" startIcon={<AddOutlinedIcon />} onClick={() => setAdding(true)} sx={{ borderRadius: 2, fontWeight: 700 }}>
            Receive stock
          </Button>
        }
        toolbar={
          <Stack direction="row" spacing={1.5}>
            <TextField size="small" type="date" label="From" value={from} onChange={(e) => setFrom(e.target.value || today)} slotProps={{ inputLabel: { shrink: true } }} />
            <TextField size="small" type="date" label="To" value={to} onChange={(e) => setTo(e.target.value || today)} slotProps={{ inputLabel: { shrink: true } }} />
          </Stack>
        }
        error={isError ? <Alert severity="error" sx={{ m: 2 }}>{errorMessage(error)}</Alert> : null}
      >
        <TableHead sx={tableSx.head}>
          <TableRow>
            <TableCell>#</TableCell>
            <TableCell>Date</TableCell>
            <TableCell>Supplier</TableCell>
            <TableCell>Items</TableCell>
            <TableCell align="right">Total</TableCell>
            <TableCell align="right">Paid</TableCell>
            <TableCell align="right">Owed</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {isLoading ? (
            <TableRowsSkeleton cols={7} rows={4} />
          ) : data.length === 0 ? (
            <TableRow>
              <TableCell colSpan={7} align="center" sx={{ py: 5, color: 'text.secondary' }}>
                No purchases in these dates.
              </TableCell>
            </TableRow>
          ) : (
            data.map((p) => (
              <TableRow key={p._id} sx={tableSx.row}>
                <TableCell sx={{ fontWeight: 800 }}>{purchaseNo(p.purchaseNumber)}</TableCell>
                <TableCell>{p.date}</TableCell>
                <TableCell>
                  {p.supplierName}
                  {p.supplierInvoice && (
                    <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                      Bill {p.supplierInvoice}
                    </Typography>
                  )}
                </TableCell>
                <TableCell>
                  <Typography variant="body2">{p.lines.map((l) => `${l.name} ×${l.quantity}`).join(', ')}</Typography>
                </TableCell>
                <TableCell align="right" sx={{ fontWeight: 800 }}>
                  {formatRs(p.total)}
                  {(p.tax || p.freight) ? (
                    <Typography variant="caption" color="text.secondary" sx={{ display: 'block', fontWeight: 400 }}>
                      {[p.tax ? `tax ${formatRs(p.tax)}` : '', p.freight ? `freight ${formatRs(p.freight)}` : ''].filter(Boolean).join(' · ')}
                    </Typography>
                  ) : null}
                </TableCell>
                <TableCell align="right">{formatRs(p.paid)}</TableCell>
                <TableCell align="right" sx={{ color: p.owed ? 'warning.dark' : 'text.secondary', fontWeight: 700 }}>
                  {formatRs(p.owed)}
                </TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </TablePageShell>
      {adding && <PurchaseDialog onClose={() => setAdding(false)} />}
    </>
  );
}

/* ── Suppliers ───────────────────────────────────────────── */

function SupplierDialog({ supplier, onClose }: { supplier: SupplierView | null; onClose: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState({
    name: supplier?.name ?? '',
    company: supplier?.company ?? '',
    contactPerson: supplier?.contactPerson ?? '',
    phone: supplier?.phone ?? '',
    email: supplier?.email ?? '',
    address: supplier?.address ?? '',
    notes: supplier?.notes ?? '',
    creditDays: String(supplier?.creditDays ?? 0),
    openingBalance: '',
    isActive: supplier?.isActive ?? true,
  });
  const save = useMutation({
    mutationFn: () => {
      const body = { ...f, creditDays: Number(f.creditDays || 0), openingBalance: !supplier && f.openingBalance !== '' ? Number(f.openingBalance) : undefined };
      return supplier ? api(`/api/pharmacy/suppliers/${supplier._id}`, { method: 'PATCH', body }) : api('/api/pharmacy/suppliers', { body });
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['suppliers'] });
      onClose();
    },
  });
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs" PaperProps={dialogPaperProps}>
      <FormDialogTitle title={supplier ? 'Edit supplier' : 'Add supplier'} subtitle="The balance changes through purchases, payments, returns and recorded adjustments." />
      <DialogContent sx={dialogContentSx}>
        <Stack spacing={2} sx={{ pt: 0.5 }}>
          {save.isError && <Alert severity="error">{errorMessage(save.error)}</Alert>}
          <TextField label="Name" autoFocus value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
          <TextField label="Company / distributor" value={f.company} onChange={(e) => setF({ ...f, company: e.target.value })} />
          <PhoneField kind="phone" label="Phone" value={f.phone} onChange={(v) => setF({ ...f, phone: v })} />
          <TextField label="Contact person" value={f.contactPerson} onChange={(e) => setF({ ...f, contactPerson: e.target.value })} />
          <TextField label="Email" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
          <TextField label="Address" value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} />
          <TextField label="Credit days" type="number" value={f.creditDays} onChange={(e) => setF({ ...f, creditDays: e.target.value })} helperText="Days we get to pay a bill. 0 = cash supplier. Bills older than this show as overdue." />
          {!supplier && (
            <TextField label="Opening balance (Rs)" type="number" value={f.openingBalance} onChange={(e) => setF({ ...f, openingBalance: e.target.value })} helperText="What we already owe them from before this system. Leave empty if nothing." />
          )}
          <TextField label="Notes" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} />
          {supplier && (
            <TextField select label="Status" value={f.isActive ? 'yes' : 'no'} onChange={(e) => setF({ ...f, isActive: e.target.value === 'yes' })}>
              <MenuItem value="yes">Active</MenuItem>
              <MenuItem value="no">Inactive (hidden from new purchases)</MenuItem>
            </TextField>
          )}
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

const LEDGER_KIND: Record<string, string> = { purchase: 'Purchase', payment: 'Payment', purchase_edit: 'Purchase edit', opening: 'Opening balance', return: 'Returned stock', adjustment: 'Adjustment' };

function LedgerDialog({ supplier, onClose }: { supplier: SupplierView; onClose: () => void }) {
  const qc = useQueryClient();
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<(typeof PAY_METHODS)[number]>('cash');
  const [note, setNote] = useState('');
  const user = useSession();
  const canAdjust = user.permissions.canStockAdjust && user.permissions.canViewCostPrice;
  const [adjAmount, setAdjAmount] = useState('');
  const [adjNote, setAdjNote] = useState('');
  const adjust = useMutation({
    mutationFn: () => api(`/api/pharmacy/suppliers/${supplier._id}/adjust`, { body: { amount: Number(adjAmount), note: adjNote } }),
    onSuccess: () => {
      setAdjAmount('');
      setAdjNote('');
      void qc.invalidateQueries({ queryKey: ['supplier-ledger', supplier._id] });
      void qc.invalidateQueries({ queryKey: ['suppliers'] });
      showAppToast({ type: 'success', message: 'Balance adjusted' });
    },
  });
  const ledger = useQuery({
    queryKey: ['supplier-ledger', supplier._id],
    queryFn: () => api<{ supplier: SupplierView; rows: { _id: string; kind: string; amount: number; balanceAfter: number; method?: string; ref?: { label?: string }; note?: string; userName?: string; at: string }[] }>(`/api/pharmacy/suppliers/${supplier._id}`),
  });
  const pay = useMutation({
    mutationFn: () => api(`/api/pharmacy/suppliers/${supplier._id}/pay`, { body: { amount: Number(amount), method, note: note || undefined } }),
    onSuccess: () => {
      setAmount('');
      setNote('');
      void qc.invalidateQueries({ queryKey: ['supplier-ledger', supplier._id] });
      void qc.invalidateQueries({ queryKey: ['suppliers'] });
      showAppToast({ type: 'success', message: 'Payment recorded' });
    },
  });
  const bal = ledger.data?.supplier.balance ?? supplier.balance;
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="md" PaperProps={dialogPaperProps}>
      <FormDialogTitle title={`${supplier.name}: ledger`} subtitle={`We owe ${formatRs(bal)}`} />
      <DialogContent sx={dialogContentSx}>
        <Stack spacing={2}>
          {pay.isError && <Alert severity="error">{errorMessage(pay.error)}</Alert>}
          {adjust.isError && <Alert severity="error">{errorMessage(adjust.error)}</Alert>}
          {(supplier.creditDays ?? 0) > 0 && (
            <Typography variant="body2" color={supplier.overdue ? 'error.main' : 'text.secondary'} fontWeight={supplier.overdue ? 700 : 400}>
              Credit {supplier.creditDays} days{supplier.overdue ? ` · overdue ${formatRs(supplier.overdue)}` : ' · nothing overdue'}
            </Typography>
          )}
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems={{ sm: 'center' }}>
            <TextField size="small" label="Pay (Rs)" type="number" value={amount} onChange={(e) => setAmount(e.target.value)} />
            <ToggleButtonGroup size="small" exclusive value={method} onChange={(_, v) => v && setMethod(v)}>
              {PAY_METHODS.map((m) => (
                <ToggleButton key={m} value={m} sx={{ fontWeight: 700, px: 1 }}>
                  {PAYMENT_METHOD_LABEL[m]}
                </ToggleButton>
              ))}
            </ToggleButtonGroup>
            <TextField size="small" label="Note" value={note} onChange={(e) => setNote(e.target.value)} />
            <SubmitButton size="small" loading={pay.isPending} disabled={!(Number(amount) > 0)} onClick={() => pay.mutate()}>
              Pay
            </SubmitButton>
          </Stack>
          {canAdjust && (
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems={{ sm: 'center' }}>
              <TextField size="small" label="Adjust balance (Rs, − to reduce)" type="number" value={adjAmount} onChange={(e) => setAdjAmount(e.target.value)} sx={{ width: { sm: 220 } }} />
              <TextField size="small" label="Reason (rate difference, claim…)" value={adjNote} onChange={(e) => setAdjNote(e.target.value)} sx={{ flex: 1 }} />
              <SubmitButton size="small" color="inherit" loading={adjust.isPending} disabled={!(Math.abs(Number(adjAmount)) >= 1) || adjNote.trim().length < 3} onClick={() => adjust.mutate()}>
                Adjust
              </SubmitButton>
            </Stack>
          )}
          <Box sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 2, maxHeight: 400, overflowY: 'auto' }}>
            {(ledger.data?.rows ?? []).map((r) => (
              <Stack key={r._id} direction="row" spacing={2} sx={{ px: 1.5, py: 1, borderBottom: '1px solid', borderColor: 'divider' }}>
                <Typography variant="body2" sx={{ width: 160 }} color="text.secondary">
                  {formatPkDateTime(r.at)}
                </Typography>
                <Typography variant="body2" sx={{ flex: 1 }}>
                  {LEDGER_KIND[r.kind] ?? r.kind} {r.ref?.label ?? ''} {r.method ? `· ${PAYMENT_METHOD_LABEL[r.method as PaymentMethod] ?? r.method}` : ''} {r.note ? `· ${r.note}` : ''}
                </Typography>
                <Typography variant="body2" fontWeight={800} color={r.amount < 0 ? 'success.main' : 'warning.dark'}>
                  {r.amount < 0 ? '−' : '+'}
                  {formatRs(Math.abs(r.amount))}
                </Typography>
                <Typography variant="body2" sx={{ width: 100, textAlign: 'right' }}>
                  {formatRs(r.balanceAfter)}
                </Typography>
              </Stack>
            ))}
          </Box>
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

export function SuppliersTab() {
  const { data = [], isLoading, isError, error } = useSuppliers();
  const [dlg, setDlg] = useState<SupplierView | 'new' | null>(null);
  const [ledger, setLedger] = useState<SupplierView | null>(null);
  const totalOwed = data.reduce((s, x) => s + x.balance, 0);
  const totalOverdue = data.reduce((s, x) => s + (x.overdue ?? 0), 0);
  return (
    <>
      <TablePageShell
        title="Suppliers"
        subtitle={`Total owed to suppliers: ${formatRs(totalOwed)}${totalOverdue ? ` · overdue ${formatRs(totalOverdue)}` : ''}`}
        action={
          <Button variant="contained" startIcon={<AddOutlinedIcon />} onClick={() => setDlg('new')} sx={{ borderRadius: 2, fontWeight: 700 }}>
            Add supplier
          </Button>
        }
        error={isError ? <Alert severity="error" sx={{ m: 2 }}>{errorMessage(error)}</Alert> : null}
      >
        <TableHead sx={tableSx.head}>
          <TableRow>
            <TableCell>Supplier</TableCell>
            <TableCell>Phone</TableCell>
            <TableCell>Credit</TableCell>
            <TableCell align="right">We owe</TableCell>
            <TableCell align="right" />
          </TableRow>
        </TableHead>
        <TableBody>
          {isLoading ? (
            <TableRowsSkeleton cols={5} rows={3} />
          ) : (
            data.map((s) => (
              <TableRow key={s._id} sx={{ ...tableSx.row, opacity: s.isActive ? 1 : 0.5 }}>
                <TableCell>
                  <Typography fontWeight={700}>{s.name}</Typography>
                  <Typography variant="caption" color="text.secondary">
                    {[s.company, s.contactPerson].filter(Boolean).join(' · ')}
                  </Typography>
                </TableCell>
                <TableCell>{s.phone ?? '—'}</TableCell>
                <TableCell>{s.creditDays ? `${s.creditDays} days` : 'Cash'}</TableCell>
                <TableCell align="right" sx={{ fontWeight: 800, color: s.balance > 0 ? 'warning.dark' : 'text.secondary' }}>
                  {formatRs(s.balance)}
                  {(s.overdue ?? 0) > 0 && (
                    <Typography variant="caption" color="error.main" sx={{ display: 'block', fontWeight: 700 }}>
                      overdue {formatRs(s.overdue!)}
                    </Typography>
                  )}
                </TableCell>
                <TableCell align="right">
                  <Stack direction="row" spacing={0.75} justifyContent="flex-end">
                    <Tooltip title="Ledger & pay">
                      <IconButton size="small" sx={actionBtnSx} onClick={() => setLedger(s)}>
                        <PaymentsOutlinedIcon fontSize="small" />
                      </IconButton>
                    </Tooltip>
                    <Tooltip title="Edit">
                      <IconButton size="small" sx={actionBtnSx} onClick={() => setDlg(s)}>
                        <EditOutlinedIcon fontSize="small" />
                      </IconButton>
                    </Tooltip>
                  </Stack>
                </TableCell>
              </TableRow>
            ))
          )}
          {!isLoading && data.length === 0 && (
            <TableRow>
              <TableCell colSpan={5} align="center" sx={{ py: 5, color: 'text.secondary' }}>
                <ReceiptLongOutlinedIcon sx={{ verticalAlign: 'middle', mr: 1 }} />
                No suppliers yet. They are also added from a purchase.
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </TablePageShell>
      {dlg && <SupplierDialog supplier={dlg === 'new' ? null : dlg} onClose={() => setDlg(null)} />}
      {ledger && <LedgerDialog supplier={ledger} onClose={() => setLedger(null)} />}
    </>
  );
}
