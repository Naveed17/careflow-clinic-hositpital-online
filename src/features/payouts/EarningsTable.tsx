'use client';

import PrintOutlinedIcon from '@mui/icons-material/PrintOutlined';
import { Box, Chip, IconButton, Stack, Table, TableBody, TableCell, TableHead, TableRow, Tooltip, Typography } from '@mui/material';
import { tableSx } from '@/components/TableUI';
import { COMMISSION_CATEGORY_LABEL } from '@/lib/commission';
import { formatRs, PAYMENT_METHOD_LABEL, type PaymentMethod } from '@/lib/money';
import { formatPkDateTime } from '@/lib/tz';
import type { EarningView, PayoutView } from './types';

const STATUS_COLOR = { payable: 'success', pending: 'warning', paid: 'default' } as const;

/** Commission lines (newest first). Used by Doctor Payouts and My Earnings. */
export function EarningsTable({ lines }: { lines: EarningView[] }) {
  if (lines.length === 0) {
    return (
      <Typography color="text.secondary" sx={{ py: 3, textAlign: 'center' }}>
        No commission lines.
      </Typography>
    );
  }
  return (
    <Box sx={{ overflowX: 'auto' }}>
      <Table size="small" sx={{ minWidth: 640 }}>
        <TableHead sx={tableSx.head}>
          <TableRow>
            <TableCell>Date</TableCell>
            <TableCell>Bill</TableCell>
            <TableCell>Category</TableCell>
            <TableCell align="right">Line</TableCell>
            <TableCell align="right">Rate</TableCell>
            <TableCell align="right">Share</TableCell>
            <TableCell>Status</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {lines.map((l) => (
            <TableRow key={l._id}>
              <TableCell sx={{ whiteSpace: 'nowrap' }}>{l.date}</TableCell>
              <TableCell>
                <Typography variant="body2" fontWeight={700}>
                  {l.sourceLabel}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {l.patientName} · {l.lineLabel}
                  {l.note ? ` · ${l.note}` : ''}
                </Typography>
              </TableCell>
              <TableCell>{COMMISSION_CATEGORY_LABEL[l.category]}</TableCell>
              <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>{formatRs(l.linePrice ?? 0)}</TableCell>
              <TableCell align="right">{l.ruleType === 'percent' ? `${l.ruleValue}%` : l.ruleType ? formatRs(l.ruleValue ?? 0) : '—'}</TableCell>
              <TableCell align="right" sx={{ whiteSpace: 'nowrap', fontWeight: 800, color: l.amount < 0 ? 'error.main' : 'text.primary' }}>
                {formatRs(l.amount)}
              </TableCell>
              <TableCell>
                <Chip size="small" color={STATUS_COLOR[l.status]} label={l.status} sx={{ textTransform: 'capitalize' }} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Box>
  );
}

export function PayoutsList({ payouts, onPrint }: { payouts: PayoutView[]; onPrint?: (p: PayoutView) => void }) {
  if (payouts.length === 0) return null;
  return (
    <Stack spacing={0.75}>
      {payouts.map((p) => (
        <Stack key={p._id} direction="row" alignItems="center" spacing={1.5} sx={{ px: 1.5, py: 1, borderRadius: '12px', border: '1px solid', borderColor: 'divider' }}>
          <Typography fontWeight={800}>{p.voucher}</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ flex: 1 }}>
            {formatPkDateTime(p.createdAt)} · {PAYMENT_METHOD_LABEL[p.method as PaymentMethod] ?? p.method}
            {p.reference ? ` · ${p.reference}` : ''} · {p.lineCount} lines · by {p.byName}
          </Typography>
          <Typography fontWeight={900}>{formatRs(p.amount)}</Typography>
          {onPrint && (
            <Tooltip title="Print slip">
              <IconButton size="small" onClick={() => onPrint(p)}>
                <PrintOutlinedIcon fontSize="small" />
              </IconButton>
            </Tooltip>
          )}
        </Stack>
      ))}
    </Stack>
  );
}
