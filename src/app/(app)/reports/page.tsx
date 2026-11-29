'use client';

import AssessmentOutlinedIcon from '@mui/icons-material/AssessmentOutlined';
import PrintOutlinedIcon from '@mui/icons-material/PrintOutlined';
import { Alert, Box, Button, Chip, Paper, Stack, Table, TableBody, TableCell, TableHead, TableRow, TextField, Typography } from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import { ListCardsSkeleton } from '@/components/LoadingUI';
import { tableSx } from '@/components/TableUI';
import { api, errorMessage } from '@/lib/api-client';
import { formatRs, PAYMENT_METHOD_LABEL, type PaymentMethod } from '@/lib/money';
import { formatPkDateTime, pkDate } from '@/lib/tz';
import { useSession } from '@/app/_providers/SessionContext';
import { ROLE_LABEL, type Role } from '@/lib/access';

interface Summary {
  from: string;
  to: string;
  totals: { in: number; out: number; net: number; creditGiven: number; creditCleared: number; expenses: number };
  byDepartment: { category: string; in: number; out: number; net: number }[];
  byMethod: { method: string; in: number; out: number; net: number }[];
  cashiers: { name: string; role: string; in: number; out: number; net: number }[];
  activity: {
    tokens: number;
    tokensDone: number;
    tokensCancelled: number;
    govtCard: number;
    emergencyTokens: number;
    appointments: Record<string, number>;
    labOrders: Record<string, number>;
  };
  expenses: { category: string; amount: number; count: number }[];
  shifts: { _id: string; shiftNumber: number; userName?: string; status: string; openedAt: string; closedAt?: string; difference?: number; approval?: string }[];
}

const CATEGORY_LABEL: Record<string, string> = {
  opd: 'OPD',
  lab: 'Lab',
  ipd: 'IPD',
  er: 'Emergency',
  pharmacy: 'Pharmacy',
  walkin: 'Walk-in',
  credit: 'Khata payments',
  expense: 'Expenses',
  payout: 'Doctor payouts',
  other: 'Other',
};

const card = { p: 2.25, borderRadius: '20px', border: '1px solid', borderColor: 'divider', bgcolor: 'background.paper', breakInside: 'avoid' } as const;
const nowrap = { '& td': { whiteSpace: 'nowrap' } } as const;

function MoneyTable({ title, rows, label }: { title: string; rows: { key: string; in: number; out: number; net: number }[]; label: string }) {
  return (
    <Paper elevation={0} sx={card}>
      <Typography fontWeight={800} sx={{ mb: 1 }}>
        {title}
      </Typography>
      <Table size="small" sx={nowrap}>
        <TableHead sx={tableSx.head}>
          <TableRow>
            <TableCell>{label}</TableCell>
            <TableCell align="right">In</TableCell>
            <TableCell align="right">Out</TableCell>
            <TableCell align="right">Net</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.map((r) => (
            <TableRow key={r.key}>
              <TableCell sx={{ fontWeight: 600 }}>{r.key}</TableCell>
              <TableCell align="right">{formatRs(r.in)}</TableCell>
              <TableCell align="right">{formatRs(r.out)}</TableCell>
              <TableCell align="right" sx={{ fontWeight: 800 }}>
                {formatRs(r.net)}
              </TableCell>
            </TableRow>
          ))}
          {rows.length === 0 && (
            <TableRow>
              <TableCell colSpan={4} align="center" sx={{ color: 'text.secondary' }}>
                No money movements.
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </Paper>
  );
}

export default function ReportsPage() {
  const theme = useTheme();
  const user = useSession();
  const today = pkDate();
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const { data, isLoading, isError, error } = useQuery({
    queryKey: ['summary', from, to],
    queryFn: () => api<Summary>(`/api/reports/summary?from=${from}&to=${to}`),
    enabled: user.permissions.canViewReports,
  });
  if (!user.permissions.canViewReports) return <Alert severity="warning">You do not have permission to see reports.</Alert>;

  const t = data?.totals;
  const cards = t
    ? [
        { label: 'Money in', value: t.in, color: theme.palette.success.dark },
        { label: 'Money out', value: t.out, sub: `incl. expenses ${formatRs(t.expenses)}`, color: theme.palette.error.main },
        { label: 'Net', value: t.net, color: theme.palette.primary.main },
        { label: 'Khata given', value: t.creditGiven, sub: `cleared ${formatRs(t.creditCleared)}`, color: theme.palette.warning.dark },
      ]
    : [];

  return (
    <Stack spacing={2.5} sx={{ pb: 2 }}>
      <Box sx={{ display: 'flex', alignItems: { sm: 'flex-end' }, flexDirection: { xs: 'column', sm: 'row' }, gap: 2, justifyContent: 'space-between' }}>
        <Box>
          <Typography variant="h4" fontWeight={900} sx={{ letterSpacing: '-0.02em' }}>
            Daily Summary
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
            {user.business?.name} · {user.branch?.name} · all money figures from the cash ledger
          </Typography>
        </Box>
        <Stack direction="row" gap={1.5} alignItems="center" flexWrap="wrap" sx={{ '@media print': { display: 'none' } }}>
          <TextField type="date" size="small" label="From" value={from} onChange={(e) => setFrom(e.target.value || today)} slotProps={{ inputLabel: { shrink: true } }} />
          <TextField type="date" size="small" label="To" value={to} onChange={(e) => setTo(e.target.value || today)} slotProps={{ inputLabel: { shrink: true } }} />
          <Button variant="outlined" startIcon={<PrintOutlinedIcon />} onClick={() => window.print()} disabled={!data} sx={{ borderRadius: 2 }}>
            Print
          </Button>
          <Button component={Link} href="/reports/business" variant="contained" startIcon={<AssessmentOutlinedIcon />} sx={{ borderRadius: 2 }}>
            Profit, patients, stock…
          </Button>
          {user.modules.includes('tokens') && (
            <Button component={Link} href="/tokens/report" variant="outlined" startIcon={<AssessmentOutlinedIcon />} sx={{ borderRadius: 2 }}>
              OPD report
            </Button>
          )}
        </Stack>
      </Box>

      {isError && <Alert severity="error">{errorMessage(error)}</Alert>}
      {isLoading || !data ? (
        !isError && <ListCardsSkeleton count={4} />
      ) : (
        <>
          <Box sx={{ display: 'grid', gap: 1.75, gridTemplateColumns: { xs: '1fr 1fr', md: 'repeat(4, 1fr)' } }}>
            {cards.map((c) => (
              <Paper key={c.label} elevation={0} sx={{ p: 2.25, borderRadius: '20px', bgcolor: alpha(c.color, 0.1) }}>
                <Typography sx={{ fontSize: 24, fontWeight: 800, color: c.color, lineHeight: 1.1 }}>{formatRs(c.value)}</Typography>
                <Typography variant="caption" fontWeight={700} color="text.secondary" sx={{ display: 'block', mt: 0.75 }}>
                  {c.label}
                </Typography>
                {c.sub && (
                  <Typography variant="caption" color="text.secondary">
                    {c.sub}
                  </Typography>
                )}
              </Paper>
            ))}
          </Box>

          <Box sx={{ display: 'grid', gap: 2.5, gridTemplateColumns: { xs: '1fr', lg: '1fr 1fr' } }}>
            <MoneyTable title="By department" label="Department" rows={data.byDepartment.map((r) => ({ key: CATEGORY_LABEL[r.category] ?? r.category, ...r }))} />
            <MoneyTable title="By payment method" label="Method" rows={data.byMethod.map((r) => ({ key: PAYMENT_METHOD_LABEL[r.method as PaymentMethod] ?? r.method, ...r }))} />
          </Box>

          <Box sx={{ display: 'grid', gap: 2.5, gridTemplateColumns: { xs: '1fr', lg: '1fr 1fr' } }}>
            <Paper elevation={0} sx={card}>
              <Typography fontWeight={800} sx={{ mb: 1 }}>
                Collections per cashier
              </Typography>
              <Table size="small" sx={nowrap}>
                <TableHead sx={tableSx.head}>
                  <TableRow>
                    <TableCell>Cashier</TableCell>
                    <TableCell align="right">Received</TableCell>
                    <TableCell align="right">Refunds</TableCell>
                    <TableCell align="right">Net</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {data.cashiers.map((c) => (
                    <TableRow key={c.name}>
                      <TableCell sx={{ fontWeight: 600 }}>
                        {c.name}{' '}
                        <Typography component="span" variant="caption" color="text.secondary">
                          {ROLE_LABEL[c.role as Role] ?? c.role}
                        </Typography>
                      </TableCell>
                      <TableCell align="right">{formatRs(c.in)}</TableCell>
                      <TableCell align="right">{formatRs(c.out)}</TableCell>
                      <TableCell align="right" sx={{ fontWeight: 800 }}>
                        {formatRs(c.net)}
                      </TableCell>
                    </TableRow>
                  ))}
                  {data.cashiers.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={4} align="center" sx={{ color: 'text.secondary' }}>
                        No collections.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </Paper>
            <Paper elevation={0} sx={card}>
              <Typography fontWeight={800} sx={{ mb: 1.5 }}>
                Activity
              </Typography>
              <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: 'repeat(3, 1fr)' }}>
                {[
                  ['OPD tokens', data.activity.tokens],
                  ['Seen (done)', data.activity.tokensDone],
                  ['Cancelled', data.activity.tokensCancelled],
                  ['Govt card', data.activity.govtCard],
                  ['Emergency', data.activity.emergencyTokens],
                  ['Appointments', Object.values(data.activity.appointments).reduce((s, n) => s + n, 0)],
                  ['Lab tests', Object.entries(data.activity.labOrders).filter(([k]) => k !== 'cancelled').reduce((s, [, n]) => s + n, 0)],
                  ['Lab ready', data.activity.labOrders.ready ?? 0],
                  ['No-shows', data.activity.appointments.no_show ?? 0],
                ].map(([label, n]) => (
                  <Box key={label as string}>
                    <Typography fontWeight={900} fontSize={22}>
                      {n as number}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      {label}
                    </Typography>
                  </Box>
                ))}
              </Box>
            </Paper>
          </Box>

          <Box sx={{ display: 'grid', gap: 2.5, gridTemplateColumns: { xs: '1fr', lg: '1fr 1fr' } }}>
            <Paper elevation={0} sx={card}>
              <Typography fontWeight={800} sx={{ mb: 1 }}>
                Expenses · {formatRs(data.totals.expenses)}
              </Typography>
              {data.expenses.length === 0 ? (
                <Typography variant="body2" color="text.secondary">
                  No expenses.
                </Typography>
              ) : (
                data.expenses.map((e) => (
                  <Stack key={e.category} direction="row" justifyContent="space-between" sx={{ py: 0.4 }}>
                    <Typography variant="body2">
                      {e.category} <Typography component="span" variant="caption" color="text.secondary">× {e.count}</Typography>
                    </Typography>
                    <Typography variant="body2" fontWeight={700}>
                      {formatRs(e.amount)}
                    </Typography>
                  </Stack>
                ))
              )}
            </Paper>
            <Paper elevation={0} sx={card}>
              <Typography fontWeight={800} sx={{ mb: 1 }}>
                Cash shifts
              </Typography>
              {data.shifts.length === 0 ? (
                <Typography variant="body2" color="text.secondary">
                  No shifts.
                </Typography>
              ) : (
                data.shifts.map((s) => (
                  <Stack key={s._id} direction="row" justifyContent="space-between" alignItems="center" sx={{ py: 0.5 }}>
                    <Typography variant="body2">
                      #{s.shiftNumber} · {s.userName} · {formatPkDateTime(s.openedAt)}
                    </Typography>
                    {s.status === 'open' ? (
                      <Chip size="small" color="info" label="Open" />
                    ) : s.approval === 'pending' ? (
                      <Chip size="small" color="warning" label={`${(s.difference ?? 0) < 0 ? 'Short' : 'Over'} ${formatRs(Math.abs(s.difference ?? 0))} · approve`} />
                    ) : (
                      <Chip size="small" label={s.difference ? `${s.difference < 0 ? 'Short' : 'Over'} ${formatRs(Math.abs(s.difference))}` : 'Closed, exact'} />
                    )}
                  </Stack>
                ))
              )}
            </Paper>
          </Box>
        </>
      )}
    </Stack>
  );
}
