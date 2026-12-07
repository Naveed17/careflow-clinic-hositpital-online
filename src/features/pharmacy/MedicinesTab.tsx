'use client';

import AddOutlinedIcon from '@mui/icons-material/AddOutlined';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import InventoryOutlinedIcon from '@mui/icons-material/Inventory2Outlined';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import FileUploadOutlinedIcon from '@mui/icons-material/FileUploadOutlined';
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
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { FormDialogTitle, SubmitButton, dialogActionsSx, dialogCancelBtnSx, dialogContentSx, dialogPaperProps } from '@/components/DialogUI';
import { SearchField, TableBody, TableCell, TableHead, TablePageShell, TableRow, actionBtnSx, tableSx } from '@/components/TableUI';
import { TableRowsSkeleton } from '@/components/LoadingUI';
import { showAppToast } from '@/components/AppToast';
import { useDebounce } from '@/hooks/useDebounce';
import { useSession } from '@/app/_providers/SessionContext';
import { useBusinessSettings } from '@/features/opd/queries';
import { api, errorMessage } from '@/lib/api-client';
import { formatRs } from '@/lib/money';
import { PHARMACY_CATEGORIES, STOCK_OUT_REASONS } from '@/lib/pharmacy';
import type { ProductView, SupplierView } from './types';
import { StockSummaryStrip } from './StockSummary';
import { ExportMedicinesButton, ImportMedicinesDialog } from './MedicinesCsv';

const FORMS = ['Tablet', 'Capsule', 'Syrup', 'Suspension', 'Injection', 'Drip', 'Drops', 'Cream', 'Ointment', 'Sachet', 'Inhaler', 'Suppository', 'Device', 'Other'];

function ProductDialog({ product, onClose }: { product: ProductView | null; onClose: () => void }) {
  const qc = useQueryClient();
  const { data: business } = useBusinessSettings();
  const [f, setF] = useState({
    name: product?.name ?? '',
    genericName: product?.genericName ?? '',
    company: product?.company ?? '',
    category: product?.category ?? '',
    form: product?.form ?? 'Tablet',
    barcode: product?.barcode ?? '',
    unit: product?.unit ?? 'Tablet',
    packName: product?.packName ?? 'Strip',
    unitsPerPack: String(product?.unitsPerPack ?? 10),
    salePrice: String(product?.salePrice ?? ''),
    packSalePrice: product?.packSalePrice != null ? String(product.packSalePrice) : '',
    lowStockThreshold: String(product?.lowStockThreshold ?? business?.settings.lowStockThreshold ?? 10),
    rackLocation: product?.rackLocation ?? '',
    urduName: product?.urduName ?? '',
    prescriptionRequired: product?.prescriptionRequired ?? false,
    isActive: product?.isActive ?? true,
  });
  const set = (k: keyof typeof f, v: string | boolean) => setF((x) => ({ ...x, [k]: v }));
  const save = useMutation({
    mutationFn: () => {
      const body = {
        ...f,
        unitsPerPack: Number(f.unitsPerPack || 1),
        salePrice: Number(f.salePrice || 0),
        packSalePrice: f.packSalePrice === '' ? undefined : Number(f.packSalePrice),
        lowStockThreshold: Number(f.lowStockThreshold || 0),
      };
      return product ? api(`/api/pharmacy/products/${product._id}`, { method: 'PATCH', body }) : api('/api/pharmacy/products', { body });
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['products'] });
      void qc.invalidateQueries({ queryKey: ['pos-catalog'] });
      showAppToast({ type: 'success', message: product ? 'Medicine updated' : 'Medicine added' });
      onClose();
    },
  });
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm" PaperProps={dialogPaperProps}>
      <FormDialogTitle title={product ? `Edit ${product.name}` : 'Add medicine'} subtitle="Prices are per base unit (one tablet, one bottle). Stock comes in through Purchases." />
      <DialogContent sx={dialogContentSx}>
        <Stack spacing={2} sx={{ pt: 0.5 }}>
          {save.isError && <Alert severity="error">{errorMessage(save.error)}</Alert>}
          <TextField label="Name & strength" autoFocus value={f.name} onChange={(e) => set('name', e.target.value)} placeholder="Panadol 500mg" />
          <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' } }}>
            <TextField label="Generic" value={f.genericName} onChange={(e) => set('genericName', e.target.value)} placeholder="Paracetamol" />
            <TextField label="Company" value={f.company} onChange={(e) => set('company', e.target.value)} />
            <TextField select label="Form" value={f.form} onChange={(e) => set('form', e.target.value)}>
              {FORMS.map((x) => (
                <MenuItem key={x} value={x}>
                  {x}
                </MenuItem>
              ))}
            </TextField>
            <TextField label="Barcode (scan into here)" value={f.barcode} onChange={(e) => set('barcode', e.target.value)} />
            <TextField label="Base unit" value={f.unit} onChange={(e) => set('unit', e.target.value)} helperText="Tablet, Bottle, Ampoule…" />
            <Stack direction="row" spacing={1}>
              <TextField label="Pack" value={f.packName} onChange={(e) => set('packName', e.target.value)} sx={{ flex: 1 }} />
              <TextField label="Units / pack" type="number" value={f.unitsPerPack} onChange={(e) => set('unitsPerPack', e.target.value)} sx={{ width: 110 }} />
            </Stack>
            <TextField label={`Sale price per ${f.unit || 'unit'} (Rs)`} type="number" value={f.salePrice} onChange={(e) => set('salePrice', e.target.value)} />
            <TextField label={`Price per ${f.packName || 'pack'} (optional)`} type="number" value={f.packSalePrice} onChange={(e) => set('packSalePrice', e.target.value)} helperText={`Empty = ${f.unitsPerPack || 1} × unit price`} />
            <TextField label="Low-stock alert at (units)" type="number" value={f.lowStockThreshold} onChange={(e) => set('lowStockThreshold', e.target.value)} />
            <TextField label="Rack" value={f.rackLocation} onChange={(e) => set('rackLocation', e.target.value)} />
            <Autocomplete
              freeSolo
              options={PHARMACY_CATEGORIES}
              value={f.category}
              onInputChange={(_, v) => set('category', v)}
              renderInput={(p) => <TextField {...p} label="Category" />}
            />
            <TextField label="Urdu name" value={f.urduName} onChange={(e) => set('urduName', e.target.value)} slotProps={{ htmlInput: { dir: 'auto' } }} />
          </Box>
          <FormControlLabel control={<Checkbox checked={f.prescriptionRequired} onChange={(e) => set('prescriptionRequired', e.target.checked)} />} label="Prescription required" />
          {product && <FormControlLabel control={<Checkbox checked={f.isActive} onChange={(e) => set('isActive', e.target.checked)} />} label="Active (can be sold)" />}
        </Stack>
      </DialogContent>
      <DialogActions sx={dialogActionsSx}>
        <Button onClick={onClose} sx={dialogCancelBtnSx}>
          Cancel
        </Button>
        <SubmitButton loading={save.isPending} disabled={f.name.trim().length < 2 || f.salePrice === ''} onClick={() => save.mutate()}>
          Save
        </SubmitButton>
      </DialogActions>
    </Dialog>
  );
}

/** Batches of one medicine: physical count, write-offs (damage, expiry, theft, store use…) and returns to the supplier. */
function StockDialog({ product, onClose }: { product: ProductView; onClose: () => void }) {
  const qc = useQueryClient();
  const user = useSession();
  const canAdjust = user.permissions.canStockAdjust;
  const canWrite = user.permissions.canWriteOffDamage;
  const [batchId, setBatchId] = useState(product.batches[0]?._id ?? '');
  const [kind, setKind] = useState<string>(product.batches.some((b) => b.expired) && canWrite ? 'expired' : canAdjust ? 'adjust' : 'damage');
  const [qty, setQty] = useState('');
  const [reason, setReason] = useState('');
  const [supplierId, setSupplierId] = useState('');
  const toSupplier = STOCK_OUT_REASONS.find((r) => r.value === kind)?.kind === 'supplier_return';
  const suppliers = useQuery({ queryKey: ['suppliers'], queryFn: () => api<SupplierView[]>('/api/pharmacy/suppliers'), enabled: toSupplier });
  const save = useMutation({
    mutationFn: () => api(`/api/pharmacy/products/${product._id}/adjust`, { body: { batchId, kind, quantity: Number(qty), reason, supplierId: toSupplier && supplierId ? supplierId : undefined } }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['products'] });
      void qc.invalidateQueries({ queryKey: ['pos-catalog'] });
      void qc.invalidateQueries({ queryKey: ['stock-summary'] });
      void qc.invalidateQueries({ queryKey: ['suppliers'] });
      showAppToast({ type: 'success', message: toSupplier ? 'Returned to supplier; their balance is reduced' : 'Stock updated' });
      onClose();
    },
  });
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm" PaperProps={dialogPaperProps}>
      <FormDialogTitle title={`${product.name}: batches`} subtitle={`In stock ${product.stock} ${product.unit}${product.expiredStock ? ` · expired ${product.expiredStock}` : ''}`} />
      <DialogContent sx={dialogContentSx}>
        <Stack spacing={2}>
          {save.isError && <Alert severity="error">{errorMessage(save.error)}</Alert>}
          {product.batches.length === 0 ? (
            <Typography color="text.secondary">No stock. Add it through a purchase.</Typography>
          ) : (
            <Box sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 2 }}>
              {product.batches.map((b) => (
                <Stack key={b._id} direction="row" justifyContent="space-between" sx={{ px: 1.5, py: 1, borderBottom: '1px solid', borderColor: 'divider' }}>
                  <Typography fontWeight={700}>Batch {b.batchNumber}</Typography>
                  <Typography color={b.expired ? 'error.main' : 'text.secondary'}>
                    Exp {b.expiry}
                    {b.expired ? ' (expired)' : ''}
                  </Typography>
                  <Typography fontWeight={800}>{b.quantity}</Typography>
                  {b.purchasePrice != null && <Typography color="text.secondary">cost {formatRs(b.purchasePrice)}</Typography>}
                </Stack>
              ))}
            </Box>
          )}
          {product.batches.length > 0 && (canAdjust || canWrite) && (
            <>
              <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr 110px' } }}>
                <TextField select label="Batch" value={batchId} onChange={(e) => setBatchId(e.target.value)}>
                  {product.batches.map((b) => (
                    <MenuItem key={b._id} value={b._id}>
                      {b.batchNumber} · {b.quantity}
                    </MenuItem>
                  ))}
                </TextField>
                <TextField select label="Action" value={kind} onChange={(e) => setKind(e.target.value)}>
                  {canAdjust && <MenuItem value="adjust">Physical count (set to counted)</MenuItem>}
                  {canWrite &&
                    STOCK_OUT_REASONS.map((r) => (
                      <MenuItem key={r.value} value={r.value}>
                        Stock out: {r.label}
                      </MenuItem>
                    ))}
                </TextField>
                <TextField label={kind === 'adjust' ? 'Counted' : 'Quantity'} type="number" value={qty} onChange={(e) => setQty(e.target.value)} />
              </Box>
              {toSupplier && (
                <TextField select label="Supplier taking it back" value={supplierId} onChange={(e) => setSupplierId(e.target.value)} helperText="Empty = the supplier this batch came from. Their balance goes down by the cost of this stock.">
                  <MenuItem value="">Supplier of this batch</MenuItem>
                  {(suppliers.data ?? []).map((s) => (
                    <MenuItem key={s._id} value={s._id}>
                      {s.name}
                    </MenuItem>
                  ))}
                </TextField>
              )}
              <TextField label={kind === 'theft' ? 'What happened (required)' : 'Reason / note'} value={reason} onChange={(e) => setReason(e.target.value)} />
            </>
          )}
        </Stack>
      </DialogContent>
      <DialogActions sx={dialogActionsSx}>
        <Button onClick={onClose} sx={dialogCancelBtnSx}>
          Close
        </Button>
        {product.batches.length > 0 && (canAdjust || canWrite) && (
          <SubmitButton loading={save.isPending} disabled={!batchId || qty === '' || reason.trim().length < 3} onClick={() => save.mutate()}>
            Save
          </SubmitButton>
        )}
      </DialogActions>
    </Dialog>
  );
}

export function MedicinesTab() {
  const qc = useQueryClient();
  const user = useSession();
  const [search, setSearch] = useState('');
  const q = useDebounce(search, 300);
  const [filter, setFilter] = useState<'all' | 'low' | 'expiring' | 'expired'>('all');
  const [editing, setEditing] = useState<ProductView | 'new' | null>(null);
  const [stockOf, setStockOf] = useState<ProductView | null>(null);
  const [deleting, setDeleting] = useState<ProductView | null>(null);
  const [reason, setReason] = useState('');
  const [importing, setImporting] = useState(false);
  const { data = [], isLoading, isFetching, isError, error } = useQuery({
    queryKey: ['products', q, filter],
    queryFn: () => api<ProductView[]>(`/api/pharmacy/products?q=${encodeURIComponent(q)}&filter=${filter === 'all' ? '' : filter}`),
  });
  const del = useMutation({
    mutationFn: () => api(`/api/pharmacy/products/${deleting!._id}`, { method: 'DELETE', body: { reason } }),
    onSuccess: () => {
      setDeleting(null);
      void qc.invalidateQueries({ queryKey: ['products'] });
    },
  });
  const showCost = user.permissions.canViewCostPrice;
  const stockValue = showCost ? data.reduce((s, p) => s + p.batches.filter((b) => !b.expired).reduce((x, b) => x + b.quantity * (b.purchasePrice ?? 0), 0), 0) : null;

  return (
    <>
      <StockSummaryStrip onFilter={setFilter} />
      <TablePageShell
        title="Medicines"
        subtitle={`Stock in this branch, oldest expiry first.${stockValue != null ? ` Stock value at cost: ${formatRs(stockValue)}.` : ''}`}
        fetching={isFetching && !isLoading}
        action={
          <Stack direction="row" spacing={1}>
            <ExportMedicinesButton />
            {user.permissions.canStockAdjust && (
              <Button variant="outlined" startIcon={<FileUploadOutlinedIcon />} onClick={() => setImporting(true)} sx={{ borderRadius: 2, fontWeight: 700 }}>
                Import CSV
              </Button>
            )}
            <Button variant="contained" startIcon={<AddOutlinedIcon />} onClick={() => setEditing('new')} sx={{ borderRadius: 2, fontWeight: 700 }}>
              Add medicine
            </Button>
          </Stack>
        }
        toolbar={
          <Stack direction="row" spacing={1.5} alignItems="center" flexWrap="wrap" useFlexGap sx={{ width: '100%' }}>
            <SearchField value={search} onChange={setSearch} placeholder="Name, generic, company, barcode" sx={{ width: { xs: '100%', sm: 300 } }} />
            {(['all', 'low', 'expiring', 'expired'] as const).map((x) => (
              <Chip key={x} label={x === 'all' ? 'All' : x === 'low' ? 'Low stock' : x === 'expiring' ? 'Expiring soon' : 'Expired'} color={filter === x ? (x === 'expired' ? 'error' : x === 'all' ? 'primary' : 'warning') : 'default'} variant={filter === x ? 'filled' : 'outlined'} onClick={() => setFilter(x)} sx={{ fontWeight: 700 }} />
            ))}
          </Stack>
        }
        error={isError ? <Alert severity="error" sx={{ m: 2 }}>{errorMessage(error)}</Alert> : null}
      >
        <TableHead sx={tableSx.head}>
          <TableRow>
            <TableCell>Medicine</TableCell>
            <TableCell>Pack</TableCell>
            <TableCell align="right">Price</TableCell>
            {showCost && <TableCell align="right">Cost</TableCell>}
            <TableCell align="right">Stock</TableCell>
            <TableCell>Next expiry</TableCell>
            <TableCell align="right" />
          </TableRow>
        </TableHead>
        <TableBody>
          {isLoading ? (
            <TableRowsSkeleton cols={7} rows={6} />
          ) : data.length === 0 ? (
            <TableRow>
              <TableCell colSpan={7} align="center" sx={{ py: 5, color: 'text.secondary' }}>
                {filter === 'all' ? 'No medicines yet. Add them, then receive stock in Purchases.' : 'Nothing here.'}
              </TableCell>
            </TableRow>
          ) : (
            data.map((p) => (
              <TableRow key={p._id} sx={{ ...tableSx.row, opacity: p.isActive ? 1 : 0.5 }}>
                <TableCell>
                  <Typography fontWeight={700} fontSize={14}>
                    {p.name} {p.prescriptionRequired && <Chip size="small" label="Rx" color="warning" sx={{ height: 16, fontSize: 10 }} />}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    {[p.genericName, p.company, p.rackLocation && `Rack ${p.rackLocation}`, p.barcode].filter(Boolean).join(' · ')}
                  </Typography>
                </TableCell>
                <TableCell>
                  {p.packName} of {p.unitsPerPack} {p.unit}
                </TableCell>
                <TableCell align="right" sx={{ fontWeight: 700 }}>
                  {formatRs(p.salePrice)}
                </TableCell>
                {showCost && <TableCell align="right">{p.purchasePrice != null ? formatRs(p.purchasePrice) : '—'}</TableCell>}
                <TableCell align="right">
                  <Typography fontWeight={800} color={p.low ? 'warning.dark' : 'text.primary'}>
                    {p.stock}
                  </Typography>
                  {p.expiredStock > 0 && (
                    <Typography variant="caption" color="error.main">
                      +{p.expiredStock} expired
                    </Typography>
                  )}
                </TableCell>
                <TableCell>
                  <Typography color={p.expiringSoon ? 'warning.dark' : 'text.secondary'} fontWeight={p.expiringSoon ? 700 : 400}>
                    {p.nextExpiry ?? '—'}
                  </Typography>
                </TableCell>
                <TableCell align="right">
                  <Stack direction="row" spacing={0.75} justifyContent="flex-end">
                    <Tooltip title="Batches, count, write-off">
                      <IconButton size="small" sx={actionBtnSx} onClick={() => setStockOf(p)}>
                        <InventoryOutlinedIcon fontSize="small" />
                      </IconButton>
                    </Tooltip>
                    <Tooltip title="Edit">
                      <IconButton size="small" sx={actionBtnSx} onClick={() => setEditing(p)}>
                        <EditOutlinedIcon fontSize="small" />
                      </IconButton>
                    </Tooltip>
                    {user.permissions.canStockAdjust && (
                      <Tooltip title="Delete">
                        <IconButton size="small" sx={actionBtnSx} onClick={() => { setReason(''); setDeleting(p); }}>
                          <DeleteOutlineIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                    )}
                  </Stack>
                </TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </TablePageShell>
      {editing && <ProductDialog product={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
      {stockOf && <StockDialog product={stockOf} onClose={() => setStockOf(null)} />}
      {importing && <ImportMedicinesDialog onClose={() => setImporting(false)} />}
      {deleting && (
        <Dialog open onClose={() => setDeleting(null)} fullWidth maxWidth="xs" PaperProps={dialogPaperProps}>
          <FormDialogTitle title={`Delete ${deleting.name}?`} subtitle="It disappears from sale and lists. Past sales keep it." />
          <DialogContent sx={dialogContentSx}>
            {del.isError && <Alert severity="error" sx={{ mb: 1.5 }}>{errorMessage(del.error)}</Alert>}
            <TextField fullWidth autoFocus label="Reason" value={reason} onChange={(e) => setReason(e.target.value)} sx={{ mt: 1 }} />
          </DialogContent>
          <DialogActions sx={dialogActionsSx}>
            <Button onClick={() => setDeleting(null)} sx={dialogCancelBtnSx}>
              Back
            </Button>
            <SubmitButton color="error" loading={del.isPending} disabled={reason.trim().length < 3} onClick={() => del.mutate()}>
              Delete
            </SubmitButton>
          </DialogActions>
        </Dialog>
      )}
    </>
  );
}
