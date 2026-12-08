'use client';

import { Alert, Box, Button, Chip, Dialog, DialogActions, DialogContent, MenuItem, Stack, TextField, Typography } from '@mui/material';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { FormDialogTitle, SubmitButton, dialogActionsSx, dialogCancelBtnSx, dialogContentSx, dialogPaperProps } from '@/components/DialogUI';
import { showAppToast } from '@/components/AppToast';
import { api, errorMessage } from '@/lib/api-client';
import { formatRs } from '@/lib/money';
import { useBusinessSettings } from '@/features/opd/queries';
import { printHtml } from '@/features/opd/printToken';
import { EarningsTable, PayoutsList } from './EarningsTable';
import { payoutSlipHtml } from './printPayout';
import type { DoctorPayoutRow, EarningView, PayoutView } from './types';

type Detail = { lines: EarningView[]; payouts: PayoutView[] };
/** Per person Payable / Pending / Paid (doctors and X-Ray staff). */
export const usePayoutSummary = (enabled = true) => useQuery({ queryKey: ['doctor-payouts'], queryFn: () => api<DoctorPayoutRow[]>('/api/doctor-payouts'), enabled });

/** Earnings lines, payouts and the Pay button for one doctor / X-Ray staff member. */
export function DoctorEarningsDialog({ doctor, onClose }: { doctor: DoctorPayoutRow; onClose: () => void }) {
  const qc = useQueryClient();
  const { data: business } = useBusinessSettings();
  const [status, setStatus] = useState('');
  const [pay, setPay] = useState<{ method: string; reference: string; note: string } | null>(null);
  const { data, isLoading, isError, error } = useQuery({
    queryKey: ['doctor-earnings', doctor._id, status],
    queryFn: () => api<Detail>(`/api/doctor-payouts/${doctor._id}${status ? `?status=${status}` : ''}`),
  });
  // Live totals come from the summary, refreshed after every action.
  const { data: rows = [] } = usePayoutSummary();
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
            Pay
          </SubmitButton>
        )}
      </DialogActions>
    </Dialog>
  );
}

