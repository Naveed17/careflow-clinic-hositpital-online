'use client';

import PrintOutlinedIcon from '@mui/icons-material/PrintOutlined';
import { Alert, Box, Button, Chip, Dialog, DialogActions, DialogContent, MenuItem, Stack, TextField, Typography } from '@mui/material';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { FormDialogTitle, SubmitButton, dialogActionsSx, dialogCancelBtnSx, dialogContentSx, dialogPaperProps } from '@/components/DialogUI';
import { SearchField, TableBody, TableCell, TableHead, TablePageShell, TableRow, tableSx } from '@/components/TableUI';
import { TableRowsSkeleton } from '@/components/LoadingUI';
import { showAppToast } from '@/components/AppToast';
import { useDebounce } from '@/hooks/useDebounce';
import { useSession } from '@/app/_providers/SessionContext';
import { useBusinessSettings } from '@/features/opd/queries';
import { printHtml } from '@/features/opd/printToken';
import { api, errorMessage } from '@/lib/api-client';
import { formatRs, PAYMENT_METHOD_LABEL, type PaymentMethod } from '@/lib/money';
import { formatPkDateTime, pkDate } from '@/lib/tz';
import { saleReceiptHtml } from './printReceipt';
import type { SaleView } from './types';

/** One invoice: reprint, and return items (canRefund). */
export function SaleDialog({ invoice, onClose }: { invoice: string; onClose: () => void }) {
  const qc = useQueryClient();
  const user = useSession();
  const { data: business } = useBusinessSettings();
  const { data, isLoading, isError, error } = useQuery({ queryKey: ['sale', invoice], queryFn: () => api<{ sale: SaleView; returns: SaleView[] }>(`/api/pharmacy/sales/${encodeURIComponent(invoice)}`) });
  const [qty, setQty] = useState<Record<string, string>>({});
  const [reason, setReason] = useState('');
  const [method, setMethod] = useState('cash');
  const ret = useMutation({
    mutationFn: () =>
      api<SaleView>(`/api/pharmacy/sales/${data!.sale._id}/return`, {
        body: { items: Object.entries(qty).filter(([, v]) => Number(v) > 0).map(([itemId, v]) => ({ itemId, quantity: Number(v) })), reason, refundMethod: method },
      }),
    onSuccess: (r) => {
      if (business) printHtml(saleReceiptHtml(r, business));
      setQty({});
      setReason('');
      void qc.invalidateQueries({ queryKey: ['sale', invoice] });
      void qc.invalidateQueries({ queryKey: ['sales'] });
      void qc.invalidateQueries({ queryKey: ['products'] });
      void qc.invalidateQueries({ queryKey: ['pos-catalog'] });
      showAppToast({ type: 'success', message: `Return ${r.invoiceNumber} done` });
    },
  });
  const s = data?.sale;
  const canReturn = s?.type === 'sale' && user.permissions.canRefund;
  const anyQty = Object.values(qty).some((v) => Number(v) > 0);
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm" PaperProps={dialogPaperProps}>
      <FormDialogTitle title={s ? `${s.invoiceNumber}${s.type === 'return' ? ' (return)' : ''}` : invoice} subtitle={s ? `${formatPkDateTime(s.createdAt)} · ${s.cashierName ?? ''}${s.customerName ? ` · ${s.customerName}` : ''}${s.admissionLabel ? ` · ward ${s.admissionLabel}` : ''}` : undefined} />
      <DialogContent sx={dialogContentSx}>
        {isLoading && <Typography sx={{ py: 3 }}>Loading…</Typography>}
        {isError && <Alert severity="error">{errorMessage(error)}</Alert>}
        {s && (
          <Stack spacing={1.5}>
            {ret.isError && <Alert severity="error">{errorMessage(ret.error)}</Alert>}
            {s.items.map((i) => {
              const left = i.quantity - (i.returnedQty ?? 0);
              return (
                <Stack key={i._id} direction="row" alignItems="center" spacing={1.5} sx={{ py: 0.75, borderBottom: '1px solid', borderColor: 'divider' }}>
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Typography fontWeight={700} fontSize={14} noWrap>
                      {i.name}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      {i.displayQty} {i.unitLabel} × {formatRs(i.unitPrice)}
                      {i.discountPct ? ` −${i.discountPct}%` : ''} · batch {i.batches.map((b) => b.batchNumber).join(', ')}
                      {i.returnedQty ? ` · ${i.returnedQty} returned` : ''}
                    </Typography>
                  </Box>
                  <Typography fontWeight={800}>{formatRs(i.lineTotal)}</Typography>
                  {canReturn && left > 0 && (
                    <TextField size="small" type="number" label={`Return (max ${left})`} value={qty[i._id] ?? ''} onChange={(e) => setQty({ ...qty, [i._id]: String(Math.min(left, Math.max(0, Number(e.target.value) || 0))) })} sx={{ width: 120 }} />
                  )}
                </Stack>
              );
            })}
            <Stack direction="row" justifyContent="space-between">
              <Typography fontWeight={800}>Total</Typography>
              <Typography fontWeight={900}>{formatRs(s.grandTotal)}</Typography>
            </Stack>
            <Typography variant="body2" color="text.secondary">
              {s.payments.map((p) => `${PAYMENT_METHOD_LABEL[p.method as PaymentMethod] ?? p.method} ${formatRs(p.amount)}`).join(' · ')}
              {s.returnedAmount ? ` · returned ${formatRs(s.returnedAmount)}` : ''}
            </Typography>
            {(data?.returns ?? []).map((r) => (
              <Chip key={r._id} size="small" label={`${r.invoiceNumber}: ${formatRs(r.grandTotal)} · ${r.reason ?? ''}`} />
            ))}
            {canReturn && anyQty && (
              <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: '1fr 160px' }}>
                <TextField size="small" label="Reason" value={reason} onChange={(e) => setReason(e.target.value)} />
                {!s.admissionLabel && (
                  <TextField size="small" select label="Give back by" value={method} onChange={(e) => setMethod(e.target.value)}>
                    <MenuItem value="cash">Cash</MenuItem>
                    <MenuItem value="easypaisa">Easypaisa</MenuItem>
                    <MenuItem value="jazzcash">JazzCash</MenuItem>
                    {s.customerName && <MenuItem value="credit">Take off khata</MenuItem>}
                  </TextField>
                )}
              </Box>
            )}
          </Stack>
        )}
      </DialogContent>
      <DialogActions sx={dialogActionsSx}>
        {s && business && (
          <Button startIcon={<PrintOutlinedIcon />} onClick={() => printHtml(saleReceiptHtml(s, business))} sx={{ mr: 'auto' }}>
            Reprint
          </Button>
        )}
        <Button onClick={onClose} sx={dialogCancelBtnSx}>
          Close
        </Button>
        {canReturn && anyQty && (
          <SubmitButton color="error" loading={ret.isPending} disabled={reason.trim().length < 3} onClick={() => ret.mutate()}>
            Return & print
          </SubmitButton>
        )}
      </DialogActions>
    </Dialog>
  );
}

export function SalesTab({ onOpen }: { onOpen: (inv: string) => void }) {
  const today = pkDate();
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [search, setSearch] = useState('');
  const q = useDebounce(search, 300);
  const { data = [], isLoading, isFetching, isError, error } = useQuery({ queryKey: ['sales', from, to, q], queryFn: () => api<SaleView[]>(`/api/pharmacy/sales?from=${from}&to=${to}&q=${encodeURIComponent(q)}`) });
  const sales = data.filter((s) => s.type === 'sale');
  const returns = data.filter((s) => s.type === 'return');
  const counter = sales.filter((s) => !s.admissionLabel).reduce((x, s) => x + s.grandTotal, 0);
  const ward = sales.filter((s) => s.admissionLabel).reduce((x, s) => x + s.grandTotal, 0);
  return (
    <TablePageShell
      title="Sales & returns"
      subtitle={`Counter ${formatRs(counter)} · ward ${formatRs(ward)} (billed to IPD) · returns ${formatRs(returns.reduce((x, s) => x + s.grandTotal, 0))}`}
      fetching={isFetching && !isLoading}
      toolbar={
        <Stack direction="row" spacing={1.5} flexWrap="wrap" useFlexGap>
          <TextField size="small" type="date" label="From" value={from} onChange={(e) => setFrom(e.target.value || today)} slotProps={{ inputLabel: { shrink: true } }} />
          <TextField size="small" type="date" label="To" value={to} onChange={(e) => setTo(e.target.value || today)} slotProps={{ inputLabel: { shrink: true } }} />
          <SearchField value={search} onChange={setSearch} placeholder="Invoice or customer" sx={{ width: 240 }} />
        </Stack>
      }
      error={isError ? <Alert severity="error" sx={{ m: 2 }}>{errorMessage(error)}</Alert> : null}
    >
      <TableHead sx={tableSx.head}>
        <TableRow>
          <TableCell>Invoice</TableCell>
          <TableCell>Time</TableCell>
          <TableCell>Customer / ward</TableCell>
          <TableCell>Items</TableCell>
          <TableCell>Paid by</TableCell>
          <TableCell align="right">Total</TableCell>
        </TableRow>
      </TableHead>
      <TableBody>
        {isLoading ? (
          <TableRowsSkeleton cols={6} rows={5} />
        ) : data.length === 0 ? (
          <TableRow>
            <TableCell colSpan={6} align="center" sx={{ py: 5, color: 'text.secondary' }}>
              No sales.
            </TableCell>
          </TableRow>
        ) : (
          data.map((s) => (
            <TableRow key={s._id} hover sx={{ ...tableSx.row, cursor: 'pointer' }} onClick={() => onOpen(s.invoiceNumber)}>
              <TableCell sx={{ fontWeight: 800, color: s.type === 'return' ? 'error.main' : 'text.primary' }}>{s.invoiceNumber}</TableCell>
              <TableCell>{formatPkDateTime(s.createdAt)}</TableCell>
              <TableCell>{s.admissionLabel ? <Chip size="small" label={`Ward ${s.admissionLabel}`} /> : (s.customerName ?? '—')}</TableCell>
              <TableCell>
                <Typography variant="body2" noWrap sx={{ maxWidth: 320 }}>
                  {s.items.map((i) => `${i.name} ×${i.displayQty}`).join(', ')}
                </Typography>
              </TableCell>
              <TableCell>{s.payments.map((p) => PAYMENT_METHOD_LABEL[p.method as PaymentMethod] ?? p.method).join(', ') || (s.admissionLabel ? 'IPD bill' : '—')}</TableCell>
              <TableCell align="right" sx={{ fontWeight: 800 }}>
                {s.type === 'return' ? '−' : ''}
                {formatRs(s.grandTotal)}
              </TableCell>
            </TableRow>
          ))
        )}
      </TableBody>
    </TablePageShell>
  );
}
