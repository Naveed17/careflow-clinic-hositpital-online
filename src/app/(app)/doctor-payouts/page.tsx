'use client';

import { Alert, Chip, Typography } from '@mui/material';
import { useState } from 'react';
import { TableBody, TableCell, TableHead, TablePageShell, TableRow, tableSx } from '@/components/TableUI';
import { TableRowsSkeleton } from '@/components/LoadingUI';
import { errorMessage } from '@/lib/api-client';
import { formatRs } from '@/lib/money';
import { DoctorEarningsDialog, usePayoutSummary } from '@/features/payouts/DoctorEarningsDialog';
import type { DoctorPayoutRow } from '@/features/payouts/types';

export default function DoctorPayoutsPage() {
  const [open, setOpen] = useState<DoctorPayoutRow | null>(null);
  const { data = [], isLoading, isFetching, isError, error } = usePayoutSummary();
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
      {open && <DoctorEarningsDialog doctor={open} onClose={() => setOpen(null)} />}
    </>
  );
}
