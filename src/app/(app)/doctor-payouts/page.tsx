'use client';

import { Alert, Box, Button, Chip, Dialog, DialogActions, DialogContent, MenuItem, Stack, TextField, Typography } from '@mui/material';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { FormDialogTitle, SubmitButton, dialogActionsSx, dialogCancelBtnSx, dialogContentSx, dialogPaperProps } from '@/components/DialogUI';
import { TableBody, TableCell, TableHead, TablePageShell, TableRow, tableSx } from '@/components/TableUI';
import { TableRowsSkeleton } from '@/components/LoadingUI';
import { showAppToast } from '@/components/AppToast';
import { api, errorMessage } from '@/lib/api-client';
import { formatRs } from '@/lib/money';
import { useBusinessSettings } from '@/features/opd/queries';
import { printHtml } from '@/features/opd/printToken';
import { EarningsTable, PayoutsList } from '@/features/payouts/EarningsTable';
import { payoutSlipHtml } from '@/features/payouts/printPayout';
import type { DoctorPayoutRow, EarningView, PayoutView } from '@/features/payouts/types';

type Detail = { lines: EarningView[]; payouts: PayoutView[] };
const useSummary = () => useQuery({ queryKey: ['doctor-payouts'], queryFn: () => api<DoctorPayoutRow[]>('/api/doctor-payouts') });

function DoctorDialog({ doctor, onClose }: { doctor: DoctorPayoutRow; onClose: () => void }) {
  const qc = useQueryClient();
  const { data: business } = useBusinessSettings();
  const [status, setStatus] = useState('');
  const [pay, setPay] = useState<{ method: string; reference: string; note: string } | null>(null);
  const { data, isLoading, isError, error } = useQuery({
    queryKey: ['doctor-earnings', doctor._id, status],
    queryFn: () => api<Detail>(`/api/doctor-payouts/${doctor._id}${status ? `?status=${status}` : ''}`),
  });
  // Live totals come from the summary, refreshed after every action.
  const { data: rows = [] } = useSummary();
  const live = rows.find((r) => r._id === doctor._id) ?? doctor;
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['doctor-earnings', doctor._id] });
    void qc.invalidateQueries({ queryKey: ['doctor-payouts'] });
  };
  const printSlip = async (p: PayoutView) => {
    if (!business) return;
    const all = await api<Detail>(`/api/doctor-payouts/${doctor._id}?status=paid`);
    printHtml(payoutSlipHtml(p, all.lines.filter((l) => l.payoutId === p._id), business));
  };
  const release = useMutation({
    mutationFn: () => api<{ released: number }>(`/api/doctor-payouts/${doctor._id}/release`, { body: {} }),
    onSuccess: (r) => {
      refresh();
      showAppToast({ type: 'success', message: `${r.released} line(s) moved to Payable` });
    },
  });
  const payM = useMutation({
    mutationFn: () =>
      api<PayoutView>(`/api/doctor-payouts/${doctor._id}/pay`, {
        body: { method: pay!.method, reference: pay!.reference || undefined, note: pay!.note || undefined },
      }),
    onSuccess: (p) => {
      refresh();
      setPay(null);
      showAppToast({ type: 'success', message: `${p.voucher}: paid ${formatRs(p.amount)}` });
      void printSlip(p);
    },
  });
  const mutErr = release.error ?? payM.error;
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="md" PaperProps={dialogPaperProps}>
      <FormDialogTitle title={doctor.name} subtitle={`Payable ${formatRs(live.payable)} · Pending ${formatRs(live.pending)} · Paid ${formatRs(live.paid)}`} />
      <DialogContent sx={dialogContentSx}>
        <Stack spacing={2}>
          {mutErr && <Alert severity="error">{errorMessage(mutErr)}</Alert>}
          {isError && <Alert severity="error">{errorMessage(error)}</Alert>}
          {pay && (
            <Box
              sx={{
                p: 2,
                borderRadius: '16px',
                border: '1px solid',
                borderColor: 'primary.main',
                display: 'grid',
                gap: 1.5,
                gridTemplateColumns: { xs: '1fr', sm: '170px 1fr 1fr' },
              }}
            >
              <TextField select size="small" label="Pay by" value={pay.method} onChange={(e) => setPay({ ...pay, method: e.target.value })}>
                <MenuItem value="cash">Cash (from shift)</MenuItem>
                <MenuItem value="bank">Bank transfer</MenuItem>
                <MenuItem value="easypaisa">Easypaisa</MenuItem>
                <MenuItem value="jazzcash">JazzCash</MenuItem>
                <MenuItem value="cheque">Cheque</MenuItem>
              </TextField>
              <TextField size="small" label="Cheque / transaction no." value={pay.reference} onChange={(e) => setPay({ ...pay, reference: e.target.value })} />
              <TextField size="small" label="Note" value={pay.note} onChange={(e) => setPay({ ...pay, note: e.target.value })} />
              <Typography variant="body2" sx={{ gridColumn: '1 / -1' }}>
                Pays every Payable line: <b>{formatRs(live.payable)}</b>. The payout slip prints after saving.
              </Typography>
            </Box>
          )}
          <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
            {['', 'payable', 'pending', 'paid'].map((s) => (
              <Chip key={s || 'all'} label={s || 'All'} color={status === s ? 'primary' : 'default'} onClick={() => setStatus(s)} sx={{ textTransform: 'capitalize' }} />
            ))}
          </Stack>
          {isLoading ? <Typography sx={{ py: 3 }}>Loading…</Typography> : <EarningsTable lines={data?.lines ?? []} />}
          {data && data.payouts.length > 0 && (
            <Box>
              <Typography fontWeight={800} sx={{ mb: 1 }}>
                Payouts
              </Typography>
              <PayoutsList payouts={data.payouts} onPrint={(p) => void printSlip(p)} />
            </Box>
          )}
        </Stack>
      </DialogContent>
      <DialogActions sx={dialogActionsSx}>
        <Button onClick={pay ? () => setPay(null) : onClose} sx={dialogCancelBtnSx}>
          {pay ? 'Back' : 'Close'}
        </Button>
        {live.pending > 0 && !pay && (
          <Button variant="outlined" disabled={release.isPending} onClick={() => release.mutate()}>
            Release pending
          </Button>
        )}
        {pay ? (
          <SubmitButton loading={payM.isPending} onClick={() => payM.mutate()}>
            Pay {formatRs(live.payable)}
          </SubmitButton>
        ) : (
          <SubmitButton disabled={live.payable < 1} onClick={() => setPay({ method: 'cash', reference: '', note: '' })}>
            Pay doctor
          </SubmitButton>
        )}
      </DialogActions>
    </Dialog>
  );
}

export default function DoctorPayoutsPage() {
  const [open, setOpen] = useState<DoctorPayoutRow | null>(null);
  const { data = [], isLoading, isFetching, isError, error } = useSummary();
  const sum = (k: 'payable' | 'pending' | 'paid') => data.reduce((s, d) => s + d[k], 0);
  return (
    <>
      <TablePageShell
        title="Doctor Payouts"
        subtitle={`Payable ${formatRs(sum('payable'))} · Pending ${formatRs(sum('pending'))} · Paid ${formatRs(sum('paid'))}. Set each doctor's share on the Doctors page.`}
        fetching={isFetching && !isLoading}
        error={isError ? <Alert severity="error" sx={{ m: 2 }}>{errorMessage(error)}</Alert> : null}
      >
        <TableHead sx={tableSx.head}>
          <TableRow>
            <TableCell>Doctor</TableCell>
            <TableCell align="right">Payable</TableCell>
            <TableCell align="right">Pending</TableCell>
            <TableCell align="right">Paid</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {isLoading ? (
            <TableRowsSkeleton cols={4} rows={4} />
          ) : data.length === 0 ? (
            <TableRow>
              <TableCell colSpan={4} align="center" sx={{ py: 5, color: 'text.secondary' }}>
                No doctors yet.
              </TableCell>
            </TableRow>
          ) : (
            data.map((d) => (
              <TableRow key={d._id} hover sx={{ ...tableSx.row, cursor: 'pointer' }} onClick={() => setOpen(d)}>
                <TableCell>
                  <Typography fontWeight={800} component="div">
                    {d.name} {d.isOwner && <Chip size="small" label="Owner · no share" sx={{ ml: 0.5, height: 18, fontSize: 10 }} />}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    {d.specialization}
                  </Typography>
                </TableCell>
                <TableCell align="right" sx={{ fontWeight: 900, color: d.payable > 0 ? 'success.main' : 'text.secondary' }}>
                  {formatRs(d.payable)}
                </TableCell>
                <TableCell align="right" sx={{ color: d.pending > 0 ? 'warning.main' : 'text.secondary' }}>
                  {formatRs(d.pending)}
                </TableCell>
                <TableCell align="right">{formatRs(d.paid)}</TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </TablePageShell>
      {open && <DoctorDialog doctor={open} onClose={() => setOpen(null)} />}
    </>
  );
}
