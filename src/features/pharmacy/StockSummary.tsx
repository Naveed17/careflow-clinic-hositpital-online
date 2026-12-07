'use client';

import { Box, Paper, Typography } from '@mui/material';
import { useQuery } from '@tanstack/react-query';
import { softCardSx } from '@/components/TableUI';
import { api } from '@/lib/api-client';
import { formatRs } from '@/lib/money';

interface Bucket {
  count: number;
  qty: number;
  value: number | null;
}
export interface StockSummary {
  expired: Bucket;
  within30: Bucket;
  within90: Bucket;
  stockValue: number | null;
  low: number;
  outOfStock: number;
  products: number;
  thisMonthOut: { kind: string; qty: number; value: number | null }[];
}

const OUT_LABEL: Record<string, string> = { damage: 'damaged', expired: 'expired', loss: 'theft / lost', internal: 'store use / samples', supplier_return: 'returned to suppliers' };

type Filter = 'all' | 'low' | 'expiring' | 'expired';

/** Expiry risk and stock alerts at the top of Medicines (Omnipos-style inventory dashboard). */
export function StockSummaryStrip({ onFilter }: { onFilter: (f: Filter) => void }) {
  const { data } = useQuery({ queryKey: ['stock-summary'], queryFn: () => api<StockSummary>('/api/pharmacy/products/summary') });
  if (!data) return null;
  const v = (x: number | null) => (x == null ? '' : ` · ${formatRs(x)}`);
  const lossValue = data.thisMonthOut.reduce((s, x) => s + (x.value ?? 0), 0);
  const tiles: { label: string; value: string; hint: string; tone: string; filter?: Filter }[] = [
    { label: 'Expired (still on shelf)', value: String(data.expired.count), hint: `${data.expired.qty} units${v(data.expired.value)}`, tone: data.expired.count ? 'error.main' : 'text.primary', filter: 'expired' },
    { label: 'Expiring in 30 days', value: String(data.within30.count), hint: `${data.within30.qty} units${v(data.within30.value)}`, tone: data.within30.count ? 'warning.dark' : 'text.primary', filter: 'expiring' },
    { label: 'Expiring in 31–90 days', value: String(data.within90.count), hint: `${data.within90.qty} units${v(data.within90.value)}`, tone: 'text.primary' },
    { label: 'Low stock', value: String(data.low), hint: `${data.outOfStock} out of stock`, tone: data.low || data.outOfStock ? 'warning.dark' : 'text.primary', filter: 'low' },
    {
      label: 'Stock out this month',
      value: data.thisMonthOut.reduce((s, x) => s + x.qty, 0).toString(),
      hint: data.thisMonthOut.length ? data.thisMonthOut.map((x) => `${x.qty} ${OUT_LABEL[x.kind] ?? x.kind}`).join(', ') + (data.stockValue != null && lossValue ? ` · ${formatRs(lossValue)}` : '') : 'No write-offs',
      tone: 'text.primary',
    },
  ];
  return (
    <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: { xs: '1fr 1fr', md: 'repeat(5, 1fr)' } }}>
      {tiles.map((t) => (
        <Paper
          key={t.label}
          elevation={0}
          onClick={t.filter ? () => onFilter(t.filter!) : undefined}
          sx={{ ...softCardSx, p: 1.75, cursor: t.filter ? 'pointer' : 'default', '&:hover': t.filter ? { borderColor: 'primary.main' } : undefined }}
        >
          <Typography variant="caption" color="text.secondary" fontWeight={700}>
            {t.label}
          </Typography>
          <Typography fontSize={24} fontWeight={900} color={t.tone} sx={{ lineHeight: 1.2 }}>
            {t.value}
          </Typography>
          <Typography variant="caption" color="text.secondary">
            {t.hint}
          </Typography>
        </Paper>
      ))}
    </Box>
  );
}
