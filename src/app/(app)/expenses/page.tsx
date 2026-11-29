'use client';

import AddOutlinedIcon from '@mui/icons-material/AddOutlined';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import { Alert, Autocomplete, Box, Button, Chip, Dialog, DialogActions, DialogContent, IconButton, MenuItem, Paper, Stack, TextField, Tooltip, Typography } from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { FormDialogTitle, SubmitButton, dialogActionsSx, dialogCancelBtnSx, dialogContentSx, dialogPaperProps } from '@/components/DialogUI';
import { TableBody, TableCell, TableHead, TablePageShell, TableRow, actionBtnSx, tableSx } from '@/components/TableUI';
import { TableRowsSkeleton } from '@/components/LoadingUI';
import { showAppToast } from '@/components/AppToast';
import { api, errorMessage } from '@/lib/api-client';
import { formatRs, PAYMENT_METHOD_LABEL, type PaymentMethod } from '@/lib/money';
import { pkDate } from '@/lib/tz';
import { useSession } from '@/app/_providers/SessionContext';

interface ExpenseView {
  _id: string;
  date: string;
  category: string;
  amount: number;
  method: string;
  paidTo?: string;
  description?: string;
  createdByName?: string;
}

const CATEGORIES = [
  'Salaries', 'Rent', 'Electricity', 'Gas', 'Water', 'Internet & phone', 'Medical supplies', 'Lab supplies',
  'Repairs & maintenance', 'Cleaning', 'Fuel & transport', 'Food & tea', 'Printing & stationery', 'Marketing', 'Taxes & fees', 'Other',
];
const METHODS = ['cash', 'easypaisa', 'jazzcash', 'bank', 'cheque'] as const;

function ExpenseDialog({ expense, onClose }: { expense: ExpenseView | null; onClose: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState({
    date: expense?.date ?? pkDate(),
    category: expense?.category ?? '',
    amount: expense ? String(expense.amount) : '',
    method: expense?.method ?? 'cash',
    paidTo: expense?.paidTo ?? '',
    description: expense?.description ?? '',
  });
  const save = useMutation({
    mutationFn: () => {
      const body = { ...f, amount: Number(f.amount), paidTo: f.paidTo || undefined, description: f.description || undefined };
      return expense ? api(`/api/expenses/${expense._id}`, { method: 'PATCH', body }) : api('/api/expenses', { body });
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['expenses'] });
      void qc.invalidateQueries({ queryKey: ['shifts'] });
      showAppToast({ type: 'success', message: expense ? 'Expense updated' : 'Expense added' });
      onClose();
    },
  });
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs" PaperProps={dialogPaperProps}>
      <FormDialogTitle title={expense ? 'Edit expense' : 'Add expense'} subtitle="Cash expenses come out of your open cash shift." />
      <DialogContent sx={dialogContentSx}>
        <Stack spacing={2} sx={{ pt: 0.5 }}>
          {save.isError && <Alert severity="error">{errorMessage(save.error)}</Alert>}
          <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: '1fr 1fr' }}>
            <TextField label="Date" type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} slotProps={{ htmlInput: { max: pkDate() } }} />
            <TextField label="Amount (Rs)" type="number" autoFocus value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} />
          </Box>
          <Autocomplete freeSolo options={CATEGORIES} value={f.category} onInputChange={(_, v) => setF((x) => ({ ...x, category: v }))} renderInput={(p) => <TextField {...p} label="Category" />} />
          <TextField select label="Paid by" value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })}>
            {METHODS.map((m) => (
              <MenuItem key={m} value={m}>
                {PAYMENT_METHOD_LABEL[m]}
              </MenuItem>
            ))}
          </TextField>
          <TextField label="Paid to (optional)" value={f.paidTo} onChange={(e) => setF({ ...f, paidTo: e.target.value })} />
          <TextField label="Details (optional)" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
        </Stack>
      </DialogContent>
      <DialogActions sx={dialogActionsSx}>
        <Button onClick={onClose} sx={dialogCancelBtnSx}>
          Cancel
        </Button>
        <SubmitButton loading={save.isPending} disabled={!(Number(f.amount) > 0) || f.category.trim().length < 2} onClick={() => save.mutate()}>
          Save
        </SubmitButton>
      </DialogActions>
    </Dialog>
  );
}

export default function ExpensesPage() {
  const theme = useTheme();
  const qc = useQueryClient();
  const user = useSession();
  const canEdit = ['owner', 'manager', 'accountant'].includes(user.role);
  const today = pkDate();
  const [from, setFrom] = useState(today.slice(0, 8) + '01');
  const [to, setTo] = useState(today);
  const [dialog, setDialog] = useState<ExpenseView | 'new' | null>(null);
  const [deleting, setDeleting] = useState<ExpenseView | null>(null);
  const [reason, setReason] = useState('');
  const { data = [], isLoading, isFetching, isError, error } = useQuery({
    queryKey: ['expenses', from, to],
    queryFn: () => api<ExpenseView[]>(`/api/expenses?from=${from}&to=${to}`),
  });
  const del = useMutation({
    mutationFn: () => api(`/api/expenses/${deleting!._id}`, { method: 'DELETE', body: { reason } }),
    onSuccess: () => {
      setDeleting(null);
      void qc.invalidateQueries({ queryKey: ['expenses'] });
      void qc.invalidateQueries({ queryKey: ['shifts'] });
    },
  });

  const total = data.reduce((s, e) => s + e.amount, 0);
  const byCat = Object.entries(data.reduce<Record<string, number>>((m, e) => ({ ...m, [e.category]: (m[e.category] ?? 0) + e.amount }), {})).sort((a, b) => b[1] - a[1]);

  return (
    <Stack spacing={2.5}>
      <TablePageShell
        title="Expenses"
        subtitle="Money spent by the hospital. Edits and deletes are written to the activity log."
        fetching={isFetching && !isLoading}
        action={
          <Button variant="contained" startIcon={<AddOutlinedIcon />} onClick={() => setDialog('new')} sx={{ borderRadius: 2, fontWeight: 700 }}>
            Add expense
          </Button>
        }
        toolbar={
          <Stack direction="row" spacing={1.5} alignItems="center" flexWrap="wrap" useFlexGap sx={{ width: '100%' }}>
            <TextField size="small" type="date" label="From" value={from} onChange={(e) => setFrom(e.target.value || today)} slotProps={{ inputLabel: { shrink: true } }} />
            <TextField size="small" type="date" label="To" value={to} onChange={(e) => setTo(e.target.value || today)} slotProps={{ inputLabel: { shrink: true } }} />
            <Box sx={{ flex: 1 }} />
            <Paper elevation={0} sx={{ px: 2, py: 0.75, borderRadius: 2, bgcolor: alpha(theme.palette.error.main, 0.08) }}>
              <Typography variant="caption" color="text.secondary" fontWeight={700}>
                Total
              </Typography>
              <Typography fontWeight={900} color="error.main">
                {formatRs(total)}
              </Typography>
            </Paper>
          </Stack>
        }
        error={isError ? <Alert severity="error" sx={{ m: 2 }}>{errorMessage(error)}</Alert> : null}
      >
        <TableHead sx={tableSx.head}>
          <TableRow>
            <TableCell>Date</TableCell>
            <TableCell>Category</TableCell>
            <TableCell>Details</TableCell>
            <TableCell>Paid by</TableCell>
            <TableCell align="right">Amount</TableCell>
            <TableCell align="right" />
          </TableRow>
        </TableHead>
        <TableBody>
          {isLoading ? (
            <TableRowsSkeleton cols={6} rows={4} />
          ) : (
            data.map((e) => (
              <TableRow key={e._id} sx={tableSx.row}>
                <TableCell>{e.date}</TableCell>
                <TableCell>
                  <Chip size="small" label={e.category} sx={{ fontWeight: 700 }} />
                </TableCell>
                <TableCell>
                  <Typography variant="body2">{[e.paidTo, e.description].filter(Boolean).join(' · ') || '—'}</Typography>
                  <Typography variant="caption" color="text.secondary">
                    by {e.createdByName}
                  </Typography>
                </TableCell>
                <TableCell>{PAYMENT_METHOD_LABEL[e.method as PaymentMethod] ?? e.method}</TableCell>
                <TableCell align="right" sx={{ fontWeight: 800 }}>
                  {formatRs(e.amount)}
                </TableCell>
                <TableCell align="right">
                  {canEdit && (
                    <Stack direction="row" spacing={0.75} justifyContent="flex-end">
                      <Tooltip title="Edit">
                        <IconButton size="small" sx={actionBtnSx} onClick={() => setDialog(e)}>
                          <EditOutlinedIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                      <Tooltip title="Delete">
                        <IconButton size="small" sx={actionBtnSx} onClick={() => { setReason(''); setDeleting(e); }}>
                          <DeleteOutlineIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                    </Stack>
                  )}
                </TableCell>
              </TableRow>
            ))
          )}
          {!isLoading && data.length === 0 && (
            <TableRow>
              <TableCell colSpan={6} align="center" sx={{ py: 5, color: 'text.secondary' }}>
                No expenses in these dates.
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </TablePageShell>

      {byCat.length > 0 && (
        <Paper elevation={0} sx={{ p: 2.25, borderRadius: '20px', border: '1px solid', borderColor: 'divider' }}>
          <Typography fontWeight={800} sx={{ mb: 1.5 }}>
            By category
          </Typography>
          <Stack spacing={1}>
            {byCat.map(([cat, amt]) => (
              <Box key={cat}>
                <Stack direction="row" justifyContent="space-between">
                  <Typography variant="body2" fontWeight={600}>
                    {cat}
                  </Typography>
                  <Typography variant="body2" fontWeight={800}>
                    {formatRs(amt)}
                  </Typography>
                </Stack>
                <Box sx={{ height: 6, borderRadius: 3, bgcolor: alpha(theme.palette.error.main, 0.1), mt: 0.5 }}>
                  <Box sx={{ height: 6, borderRadius: 3, width: `${(amt / total) * 100}%`, bgcolor: 'error.main' }} />
                </Box>
              </Box>
            ))}
          </Stack>
        </Paper>
      )}

      {dialog && <ExpenseDialog expense={dialog === 'new' ? null : dialog} onClose={() => setDialog(null)} />}
      {deleting && (
        <Dialog open onClose={() => setDeleting(null)} fullWidth maxWidth="xs" PaperProps={dialogPaperProps}>
          <FormDialogTitle title="Delete expense" subtitle={`${deleting.category} · ${formatRs(deleting.amount)} · ${deleting.date}`} />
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
    </Stack>
  );
}
