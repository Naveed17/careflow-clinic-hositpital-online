'use client';

import FileDownloadOutlinedIcon from '@mui/icons-material/FileDownloadOutlined';
import PaymentsOutlinedIcon from '@mui/icons-material/PaymentsOutlined';
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  MenuItem,
  Paper,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { FormDialogTitle, SubmitButton, dialogActionsSx, dialogCancelBtnSx, dialogContentSx, dialogPaperProps } from '@/components/DialogUI';
import { TableBody, TableCell, TableHead, TablePageShell, TableRow, softCardSx, tableSx } from '@/components/TableUI';
import { TableRowsSkeleton } from '@/components/LoadingUI';
import { showAppToast } from '@/components/AppToast';
import { api, errorMessage } from '@/lib/api-client';
import { formatRs, PAYMENT_METHOD_LABEL, type PaymentMethod } from '@/lib/money';
import { toCsv } from '@/lib/pharmacy';
import { formatPkDateTime, pkDate } from '@/lib/tz';
import type { SupplierView } from '@/features/pharmacy/types';

const PAY_METHODS = ['cash', 'easypaisa', 'jazzcash', 'bank', 'cheque'] as const;
const KIND_LABEL: Record<string, string> = {
  purchase: 'Purchase bill',
  payment: 'Payment',
  purchase_edit: 'Purchase edit',
  opening: 'Opening balance',
  return: 'Returned stock',
  adjustment: 'Adjustment',
};

interface Entry {
  _id: string;
  supplierId: string;
  supplierName: string;
  kind: string;
  amount: number;
  balanceAfter: number;
  method?: string;
  ref?: { label?: string };
  note?: string;
  userName?: string;
  at: string;
}

function PayDialog({ supplier, onClose }: { supplier: SupplierView; onClose: () => void }) {
  const qc = useQueryClient();
  const [amount, setAmount] = useState(String(supplier.overdue || supplier.balance || ''));
  const [method, setMethod] = useState<(typeof PAY_METHODS)[number]>('cash');
  const [note, setNote] = useState('');
  const pay = useMutation({
    mutationFn: () => api(`/api/supplier-log/${supplier._id}/pay`, { body: { amount: Number(amount), method, note: note || undefined } }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['supplier-log'] });
      void qc.invalidateQueries({ queryKey: ['suppliers'] });
      showAppToast({ type: 'success', message: `Paid ${formatRs(Number(amount))} to ${supplier.name}` });
      onClose();
    },
  });
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs" PaperProps={dialogPaperProps}>
      <FormDialogTitle title={`Pay ${supplier.name}`} subtitle={`We owe ${formatRs(supplier.balance)}${supplier.overdue ? ` · overdue ${formatRs(supplier.overdue)}` : ''}`} />
      <DialogContent sx={dialogContentSx}>
        <Stack spacing={2} sx={{ pt: 0.5 }}>
          {pay.isError && <Alert severity="error">{errorMessage(pay.error)}</Alert>}
          <TextField label="Amount (Rs)" type="number" autoFocus value={amount} onChange={(e) => setAmount(e.target.value)} />
          <TextField select label="Paid by" value={method} onChange={(e) => setMethod(e.target.value as typeof method)}>
            {PAY_METHODS.map((m) => (
              <MenuItem key={m} value={m}>
                {PAYMENT_METHOD_LABEL[m]}
              </MenuItem>
            ))}
          </TextField>
          <TextField label="Note (cheque no., reference…)" value={note} onChange={(e) => setNote(e.target.value)} />
        </Stack>
      </DialogContent>
      <DialogActions sx={dialogActionsSx}>
        <Button onClick={onClose} sx={dialogCancelBtnSx}>
          Cancel
        </Button>
        <SubmitButton loading={pay.isPending} disabled={!(Number(amount) >= 1)} onClick={() => pay.mutate()}>
          Pay
        </SubmitButton>
      </DialogActions>
    </Dialog>
  );
}

/** Supplier Log: what we owe each supplier, what is overdue, and every supplier entry. */
export default function SupplierLogPage() {
  const today = pkDate();
  const [from, setFrom] = useState(today.slice(0, 8) + '01');
  const [to, setTo] = useState(today);
  const [supplierId, setSupplierId] = useState('');
  const [kind, setKind] = useState('all');
  const [paying, setPaying] = useState<SupplierView | null>(null);
  const { data, isLoading, isFetching, isError, error } = useQuery({
    queryKey: ['supplier-log', from, to, supplierId, kind],
    queryFn: () => api<{ suppliers: SupplierView[]; rows: Entry[] }>(`/api/supplier-log?from=${from}&to=${to}&supplierId=${supplierId}&kind=${kind}`),
  });
  const suppliers = data?.suppliers ?? [];
  const rows = data?.rows ?? [];
  const owed = suppliers.reduce((s, x) => s + Math.max(0, x.balance), 0);
  const overdue = suppliers.reduce((s, x) => s + (x.overdue ?? 0), 0);
  const billed = rows.filter((r) => r.kind === 'purchase').reduce((s, r) => s + r.amount, 0);
  const paid = rows.filter((r) => r.kind === 'payment').reduce((s, r) => s - r.amount, 0);
  const payables = suppliers.filter((s) => s.balance > 0).sort((a, b) => (b.overdue ?? 0) - (a.overdue ?? 0) || b.balance - a.balance);

  const exportCsv = () => {
    const csv = toCsv([
      ['Date', 'Supplier', 'Type', 'Reference', 'Method', 'Note', 'Amount', 'Balance after', 'By'],
      ...rows.map((r) => [formatPkDateTime(r.at), r.supplierName, KIND_LABEL[r.kind] ?? r.kind, r.ref?.label, r.method, r.note, r.amount, r.balanceAfter, r.userName]),
    ]);
    const url = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `supplier-log-${from}-to-${to}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const tiles = [
    { label: 'We owe suppliers', value: formatRs(owed), tone: owed ? 'warning.dark' : 'text.primary' },
    { label: 'Overdue (past credit days)', value: formatRs(overdue), tone: overdue ? 'error.main' : 'text.primary' },
    { label: 'Bills in these dates', value: formatRs(billed), tone: 'text.primary' },
    { label: 'Paid in these dates', value: formatRs(paid), tone: 'success.main' },
  ];

  return (
    <Stack spacing={2.5} sx={{ pb: 2 }}>
      <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: { xs: '1fr 1fr', md: 'repeat(4, 1fr)' } }}>
        {tiles.map((t) => (
          <Paper key={t.label} elevation={0} sx={{ ...softCardSx, p: 1.75 }}>
            <Typography variant="caption" color="text.secondary" fontWeight={700}>
              {t.label}
            </Typography>
            <Typography fontSize={22} fontWeight={900} color={t.tone}>
              {t.value}
            </Typography>
          </Paper>
        ))}
      </Box>

      <TablePageShell title="Payables" subtitle="Suppliers we owe, most overdue first. Credit days are set on each supplier (Pharmacy → Suppliers).">
        <TableHead sx={tableSx.head}>
          <TableRow>
            <TableCell>Supplier</TableCell>
            <TableCell>Phone</TableCell>
            <TableCell>Credit</TableCell>
            <TableCell align="right">We owe</TableCell>
            <TableCell align="right">Overdue</TableCell>
            <TableCell align="right" />
          </TableRow>
        </TableHead>
        <TableBody>
          {isLoading ? (
            <TableRowsSkeleton cols={6} rows={3} />
          ) : payables.length === 0 ? (
            <TableRow>
              <TableCell colSpan={6} align="center" sx={{ py: 4, color: 'text.secondary' }}>
                Nothing owed to any supplier.
              </TableCell>
            </TableRow>
          ) : (
            payables.map((s) => (
              <TableRow key={s._id} sx={tableSx.row}>
                <TableCell>
                  <Typography fontWeight={700}>{s.name}</Typography>
                  <Typography variant="caption" color="text.secondary">
                    {[s.company, s.contactPerson].filter(Boolean).join(' · ')}
                  </Typography>
                </TableCell>
                <TableCell>{s.phone ?? '—'}</TableCell>
                <TableCell>{s.creditDays ? `${s.creditDays} days` : 'Cash'}</TableCell>
                <TableCell align="right" sx={{ fontWeight: 800, color: 'warning.dark' }}>
                  {formatRs(s.balance)}
                </TableCell>
                <TableCell align="right" sx={{ fontWeight: 800, color: s.overdue ? 'error.main' : 'text.secondary' }}>
                  {s.overdue ? formatRs(s.overdue) : '—'}
                </TableCell>
                <TableCell align="right">
                  <Button size="small" variant="outlined" startIcon={<PaymentsOutlinedIcon />} onClick={() => setPaying(s)} sx={{ borderRadius: 2, fontWeight: 700 }}>
                    Pay
                  </Button>
                </TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </TablePageShell>

      <TablePageShell
        title="Supplier entries"
        subtitle="Every bill, payment, stock return, opening balance and adjustment (latest 1000)."
        fetching={isFetching && !isLoading}
        action={
          <Button variant="outlined" startIcon={<FileDownloadOutlinedIcon />} disabled={rows.length === 0} onClick={exportCsv} sx={{ borderRadius: 2, fontWeight: 700 }}>
            Export CSV
          </Button>
        }
        toolbar={
          <Stack direction="row" spacing={1.5} flexWrap="wrap" useFlexGap>
            <TextField size="small" type="date" label="From" value={from} onChange={(e) => setFrom(e.target.value || today)} slotProps={{ inputLabel: { shrink: true } }} />
            <TextField size="small" type="date" label="To" value={to} onChange={(e) => setTo(e.target.value || today)} slotProps={{ inputLabel: { shrink: true } }} />
            <TextField size="small" select label="Supplier" value={supplierId} onChange={(e) => setSupplierId(e.target.value)} sx={{ minWidth: 200 }}>
              <MenuItem value="">All suppliers</MenuItem>
              {suppliers.map((s) => (
                <MenuItem key={s._id} value={s._id}>
                  {s.name}
                </MenuItem>
              ))}
            </TextField>
            <TextField size="small" select label="Type" value={kind} onChange={(e) => setKind(e.target.value)} sx={{ minWidth: 170 }}>
              <MenuItem value="all">All</MenuItem>
              {Object.entries(KIND_LABEL).map(([k, v]) => (
                <MenuItem key={k} value={k}>
                  {v}
                </MenuItem>
              ))}
            </TextField>
          </Stack>
        }
        error={isError ? <Alert severity="error" sx={{ m: 2 }}>{errorMessage(error)}</Alert> : null}
      >
        <TableHead sx={tableSx.head}>
          <TableRow>
            <TableCell>When</TableCell>
            <TableCell>Supplier</TableCell>
            <TableCell>Type</TableCell>
            <TableCell>Reference / note</TableCell>
            <TableCell align="right">Amount</TableCell>
            <TableCell align="right">Balance after</TableCell>
            <TableCell>By</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {isLoading ? (
            <TableRowsSkeleton cols={7} rows={6} />
          ) : rows.length === 0 ? (
            <TableRow>
              <TableCell colSpan={7} align="center" sx={{ py: 5, color: 'text.secondary' }}>
                No supplier entries in these dates.
              </TableCell>
            </TableRow>
          ) : (
            rows.map((r) => (
              <TableRow key={r._id} sx={tableSx.row}>
                <TableCell sx={{ whiteSpace: 'nowrap' }}>{formatPkDateTime(r.at)}</TableCell>
                <TableCell sx={{ fontWeight: 700 }}>{r.supplierName}</TableCell>
                <TableCell>
                  {KIND_LABEL[r.kind] ?? r.kind}
                  {r.method && (
                    <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                      {PAYMENT_METHOD_LABEL[r.method as PaymentMethod] ?? r.method}
                    </Typography>
                  )}
                </TableCell>
                <TableCell>
                  <Typography variant="body2">{[r.ref?.label, r.note].filter(Boolean).join(' · ') || '—'}</Typography>
                </TableCell>
                <TableCell align="right" sx={{ fontWeight: 800, color: r.amount < 0 ? 'success.main' : 'warning.dark' }}>
                  {r.amount < 0 ? '−' : '+'}
                  {formatRs(Math.abs(r.amount))}
                </TableCell>
                <TableCell align="right">{formatRs(r.balanceAfter)}</TableCell>
                <TableCell>{r.userName ?? '—'}</TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </TablePageShell>
      {paying && <PayDialog supplier={paying} onClose={() => setPaying(null)} />}
    </Stack>
  );
}
