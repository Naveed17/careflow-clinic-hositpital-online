'use client';

import { Alert, MenuItem, Stack, TextField, Typography } from '@mui/material';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { TableBody, TableCell, TableHead, TablePageShell, TableRow, tableSx } from '@/components/TableUI';
import { TableRowsSkeleton } from '@/components/LoadingUI';
import { useSession } from '@/app/_providers/SessionContext';
import { api, errorMessage } from '@/lib/api-client';
import { formatRs } from '@/lib/money';
import { formatPkDateTime, pkDate } from '@/lib/tz';

interface Move {
  _id: string;
  productName?: string;
  batchNumber?: string;
  kind: string;
  quantity: number;
  value: number;
  ref?: { label?: string };
  reason?: string;
  userName?: string;
  at: string;
}

export const MOVE_LABEL: Record<string, string> = {
  purchase: 'Purchase',
  sale: 'Sale',
  return: 'Customer return',
  adjust: 'Physical count',
  damage: 'Damaged',
  expired: 'Expired',
  loss: 'Theft / lost',
  internal: 'Store use / sample',
  supplier_return: 'Returned to supplier',
};

/** Every stock change in this branch (stock ledger): who, when, why. */
export function StockHistoryTab() {
  const user = useSession();
  const today = pkDate();
  const [from, setFrom] = useState(today.slice(0, 8) + '01');
  const [to, setTo] = useState(today);
  const [kind, setKind] = useState('all');
  const { data = [], isLoading, isFetching, isError, error } = useQuery({
    queryKey: ['stock-moves', from, to, kind],
    queryFn: () => api<Move[]>(`/api/pharmacy/stock-moves?from=${from}&to=${to}&kind=${kind}`),
  });
  const showCost = user.permissions.canViewCostPrice;
  const outValue = data.filter((m) => !['purchase', 'sale', 'return', 'adjust'].includes(m.kind)).reduce((s, m) => s + m.value, 0);
  return (
    <TablePageShell
      title="Stock history"
      subtitle={`Every stock in and out in this branch (latest 500).${showCost && outValue ? ` Written off / returned in these dates: ${formatRs(outValue)} at cost.` : ''}`}
      fetching={isFetching && !isLoading}
      toolbar={
        <Stack direction="row" spacing={1.5} flexWrap="wrap" useFlexGap>
          <TextField size="small" type="date" label="From" value={from} onChange={(e) => setFrom(e.target.value || today)} slotProps={{ inputLabel: { shrink: true } }} />
          <TextField size="small" type="date" label="To" value={to} onChange={(e) => setTo(e.target.value || today)} slotProps={{ inputLabel: { shrink: true } }} />
          <TextField size="small" select label="Type" value={kind} onChange={(e) => setKind(e.target.value)} sx={{ minWidth: 200 }}>
            <MenuItem value="all">All</MenuItem>
            {Object.entries(MOVE_LABEL).map(([k, v]) => (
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
          <TableCell>Medicine</TableCell>
          <TableCell>Type</TableCell>
          <TableCell align="right">Qty</TableCell>
          {showCost && <TableCell align="right">Value (cost)</TableCell>}
          <TableCell>Reason / ref</TableCell>
          <TableCell>By</TableCell>
        </TableRow>
      </TableHead>
      <TableBody>
        {isLoading ? (
          <TableRowsSkeleton cols={7} rows={6} />
        ) : data.length === 0 ? (
          <TableRow>
            <TableCell colSpan={7} align="center" sx={{ py: 5, color: 'text.secondary' }}>
              No stock changes in these dates.
            </TableCell>
          </TableRow>
        ) : (
          data.map((m) => (
            <TableRow key={m._id} sx={tableSx.row}>
              <TableCell sx={{ whiteSpace: 'nowrap' }}>{formatPkDateTime(m.at)}</TableCell>
              <TableCell>
                <Typography fontWeight={700} fontSize={14}>
                  {m.productName}
                </Typography>
                {m.batchNumber && (
                  <Typography variant="caption" color="text.secondary">
                    Batch {m.batchNumber}
                  </Typography>
                )}
              </TableCell>
              <TableCell>{MOVE_LABEL[m.kind] ?? m.kind}</TableCell>
              <TableCell align="right" sx={{ fontWeight: 800, color: m.quantity < 0 ? 'error.main' : 'success.main' }}>
                {m.quantity > 0 ? '+' : ''}
                {m.quantity}
              </TableCell>
              {showCost && <TableCell align="right">{formatRs(m.value)}</TableCell>}
              <TableCell>
                <Typography variant="body2">{[m.reason, m.ref?.label].filter(Boolean).join(' · ') || '—'}</Typography>
              </TableCell>
              <TableCell>{m.userName ?? '—'}</TableCell>
            </TableRow>
          ))
        )}
      </TableBody>
    </TablePageShell>
  );
}
