'use client';

import ArrowBackOutlinedIcon from '@mui/icons-material/ArrowBackOutlined';
import DownloadOutlinedIcon from '@mui/icons-material/DownloadOutlined';
import PrintOutlinedIcon from '@mui/icons-material/PrintOutlined';
import { Alert, Box, Button, Paper, Stack, Table, TableBody, TableCell, TableHead, TableRow, TextField, Typography } from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import { ListCardsSkeleton } from '@/components/LoadingUI';
import { tableSx } from '@/components/TableUI';
import { api, errorMessage } from '@/lib/api-client';
import { formatRs, PAYMENT_METHOD_LABEL, type PaymentMethod } from '@/lib/money';
import { pkDate } from '@/lib/tz';
import { REGION_LABEL, TOKEN_TYPE_LABEL, type TokenType } from '@/lib/opd';
import { useSession } from '@/app/_providers/SessionContext';

interface Row {
  name: string;
  tokens: number;
  consultation: number;
  tests: number;
  pharmacy: number;
  total: number;
}
interface Report {
  from: string;
  to: string;
  summary: { tokens: number; cancelled: number; billed: number; discount: number; refunded: number; patientNet: number; schemeDue: number; onCredit: number; govtTokens: number };
  byType: Record<string, number>;
  methods: { method: string; in: number; out: number }[];
  byDoctor: Row[];
  byDepartment: Row[];
  byService: { name: string; count: number; amount: number }[];
  referrals: { name: string; count: number }[];
  testReferrals: { name: string; patients: number; lab: number; xray: number; amount: number; share: number }[];
  claims: { date: string; token: string; patient: string; mr: number; cnic?: string; region?: string; scheme?: string; doctor: string; amount: number }[];
}

const cardSx = { p: 2.25, borderRadius: '20px', border: '1px solid', borderColor: 'divider', bgcolor: 'background.paper', breakInside: 'avoid' } as const;

function downloadCsv(name: string, rows: (string | number)[][]) {
  const csv = rows.map((r) => r.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

function SplitTable({ title, rows }: { title: string; rows: Row[] }) {
  return (
    <Paper elevation={0} sx={cardSx}>
      <Typography fontWeight={800} sx={{ mb: 1 }}>
        {title}
      </Typography>
      <Table size="small" sx={{ '& td': { whiteSpace: 'nowrap' } }}>
        <TableHead sx={tableSx.head}>
          <TableRow>
            <TableCell>Name</TableCell>
            <TableCell align="right">Tokens</TableCell>
            <TableCell align="right">Consultation</TableCell>
            <TableCell align="right">Tests</TableCell>
            <TableCell align="right">Pharmacy</TableCell>
            <TableCell align="right">Total</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.map((r) => (
            <TableRow key={r.name}>
              <TableCell sx={{ fontWeight: 600 }}>{r.name}</TableCell>
              <TableCell align="right">{r.tokens}</TableCell>
              <TableCell align="right">{formatRs(r.consultation)}</TableCell>
              <TableCell align="right">{formatRs(r.tests)}</TableCell>
              <TableCell align="right">{formatRs(r.pharmacy)}</TableCell>
              <TableCell align="right" sx={{ fontWeight: 800 }}>
                {formatRs(r.total)}
              </TableCell>
            </TableRow>
          ))}
          {rows.length === 0 && (
            <TableRow>
              <TableCell colSpan={6} align="center" sx={{ color: 'text.secondary' }}>
                Nothing in this period.
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </Paper>
  );
}

export default function OpdReportPage() {
  const theme = useTheme();
  const user = useSession();
  const today = pkDate();
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const { data, isLoading, isError, error, isFetching } = useQuery({
    queryKey: ['opd-report', from, to],
    queryFn: () => api<Report>(`/api/reports/opd?from=${from}&to=${to}`),
    enabled: user.permissions.canViewReports,
  });

  if (!user.permissions.canViewReports) return <Alert severity="warning">You do not have permission to see reports.</Alert>;

  const s = data?.summary;
  const cashIn = data ? data.methods.filter((m) => m.method !== 'credit').reduce((x, m) => x + m.in - m.out, 0) : 0;
  const cards = s
    ? [
        { label: 'Tokens', value: String(s.tokens), sub: s.cancelled ? `${s.cancelled} cancelled` : ' ', color: theme.palette.primary.main },
        { label: 'Net billed (patients)', value: formatRs(s.patientNet), sub: `Discount ${formatRs(s.discount)} · Refunds ${formatRs(s.refunded)}`, color: theme.palette.secondary.main },
        { label: 'Money received (net)', value: formatRs(cashIn), sub: 'Cash + Easypaisa + JazzCash − refunds', color: theme.palette.success.dark },
        { label: 'Govt card due', value: formatRs(s.schemeDue), sub: `${s.govtTokens} claim(s)`, color: theme.palette.warning.dark },
        { label: 'Put on khata', value: formatRs(s.onCredit), sub: ' ', color: theme.palette.error.main },
      ]
    : [];

  const exportCsv = () => {
    if (!data) return;
    const rows: (string | number)[][] = [
      [`OPD report ${data.from} to ${data.to}`],
      [],
      ['Summary'],
      ['Tokens', data.summary.tokens],
      ['Cancelled', data.summary.cancelled],
      ['Net billed', data.summary.patientNet],
      ['Discount', data.summary.discount],
      ['Refunds', data.summary.refunded],
      ['Govt card due', data.summary.schemeDue],
      ['On khata', data.summary.onCredit],
      [],
      ['Method', 'Received', 'Given back'],
      ...data.methods.map((m) => [PAYMENT_METHOD_LABEL[m.method as PaymentMethod] ?? m.method, m.in, m.out]),
      [],
      ['Doctor', 'Tokens', 'Consultation', 'Tests', 'Pharmacy', 'Total'],
      ...data.byDoctor.map((r) => [r.name, r.tokens, r.consultation, r.tests, r.pharmacy, r.total]),
      [],
      ['Department', 'Tokens', 'Consultation', 'Tests', 'Pharmacy', 'Total'],
      ...data.byDepartment.map((r) => [r.name, r.tokens, r.consultation, r.tests, r.pharmacy, r.total]),
      [],
      ['Test / service', 'Count', 'Amount'],
      ...data.byService.map((r) => [r.name, r.count, r.amount]),
      [],
      ['Tests referred by', 'Patients', 'Lab tests', 'X-Rays', 'Test amount', 'Referral share'],
      ...data.testReferrals.map((r) => [r.name, r.patients, r.lab, r.xray, r.amount, r.share]),
      [],
      ['Referred by', 'Patients'],
      ...data.referrals.map((r) => [r.name, r.count]),
      [],
      ['Govt card claims'],
      ['Date', 'Token', 'Patient', 'MR', 'CNIC', 'Region', 'Doctor', 'Amount'],
      ...data.claims.map((c) => [c.date, c.token, c.patient, c.mr, c.cnic ?? '', c.region ?? '', c.doctor, c.amount]),
    ];
    downloadCsv(`opd-report-${data.from}-to-${data.to}.csv`, rows);
  };

  return (
    <Stack spacing={2.5} sx={{ pb: 2 }}>
      <Box sx={{ display: 'flex', alignItems: { sm: 'flex-end' }, flexDirection: { xs: 'column', sm: 'row' }, gap: 2, justifyContent: 'space-between' }}>
        <Box>
          <Button component={Link} href="/tokens" size="small" startIcon={<ArrowBackOutlinedIcon />} color="inherit" sx={{ mb: 0.5, '@media print': { display: 'none' } }}>
            Token Queue
          </Button>
          <Typography variant="h4" fontWeight={900} sx={{ letterSpacing: '-0.02em' }}>
            OPD Report
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
            {user.business?.name} · {user.branch?.name} · money figures come from the cash ledger
          </Typography>
        </Box>
        <Stack direction="row" gap={1.5} alignItems="center" flexWrap="wrap" sx={{ '@media print': { display: 'none' } }}>
          <TextField type="date" size="small" label="From" value={from} onChange={(e) => setFrom(e.target.value || today)} slotProps={{ inputLabel: { shrink: true } }} />
          <TextField type="date" size="small" label="To" value={to} onChange={(e) => setTo(e.target.value || today)} slotProps={{ inputLabel: { shrink: true } }} />
          <Button variant="outlined" startIcon={<DownloadOutlinedIcon />} onClick={exportCsv} disabled={!data} sx={{ borderRadius: 2 }}>
            CSV
          </Button>
          <Button variant="outlined" startIcon={<PrintOutlinedIcon />} onClick={() => window.print()} disabled={!data} sx={{ borderRadius: 2 }}>
            Print
          </Button>
        </Stack>
      </Box>

      {isError && <Alert severity="error">{errorMessage(error)}</Alert>}
      {isLoading || (isFetching && !data) ? (
        <ListCardsSkeleton count={4} />
      ) : (
        data &&
        s && (
          <>
            <Box sx={{ display: 'grid', gap: 1.75, gridTemplateColumns: { xs: '1fr 1fr', md: 'repeat(5, 1fr)' } }}>
              {cards.map((c) => (
                <Paper key={c.label} elevation={0} sx={{ p: 2.25, borderRadius: '20px', bgcolor: alpha(c.color, 0.1) }}>
                  <Typography sx={{ fontSize: 22, fontWeight: 800, color: c.color, lineHeight: 1.1 }}>{c.value}</Typography>
                  <Typography variant="caption" fontWeight={700} color="text.secondary" sx={{ mt: 0.75, display: 'block' }}>
                    {c.label}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    {c.sub}
                  </Typography>
                </Paper>
              ))}
            </Box>

            <Box sx={{ display: 'grid', gap: 2.5, gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' } }}>
              <Paper elevation={0} sx={cardSx}>
                <Typography fontWeight={800} sx={{ mb: 1 }}>
                  By payment method
                </Typography>
                <Table size="small" sx={{ '& td': { whiteSpace: 'nowrap' } }}>
                  <TableHead sx={tableSx.head}>
                    <TableRow>
                      <TableCell>Method</TableCell>
                      <TableCell align="right">Received</TableCell>
                      <TableCell align="right">Given back</TableCell>
                      <TableCell align="right">Net</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {data.methods.map((m) => (
                      <TableRow key={m.method}>
                        <TableCell sx={{ fontWeight: 600 }}>{PAYMENT_METHOD_LABEL[m.method as PaymentMethod] ?? m.method}</TableCell>
                        <TableCell align="right">{formatRs(m.in)}</TableCell>
                        <TableCell align="right">{formatRs(m.out)}</TableCell>
                        <TableCell align="right" sx={{ fontWeight: 800 }}>
                          {formatRs(m.in - m.out)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </Paper>
              <Paper elevation={0} sx={cardSx}>
                <Typography fontWeight={800} sx={{ mb: 1 }}>
                  Token types & referrals
                </Typography>
                <Stack direction="row" flexWrap="wrap" gap={2} sx={{ mb: 2 }}>
                  {Object.entries(data.byType).map(([type, n]) => (
                    <Box key={type}>
                      <Typography fontWeight={900} fontSize={20}>
                        {n}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        {TOKEN_TYPE_LABEL[type as TokenType] ?? type}
                      </Typography>
                    </Box>
                  ))}
                </Stack>
                {data.referrals.length === 0 ? (
                  <Typography variant="body2" color="text.secondary">
                    No referrals recorded.
                  </Typography>
                ) : (
                  data.referrals.map((r) => (
                    <Stack key={r.name} direction="row" justifyContent="space-between">
                      <Typography variant="body2">{r.name}</Typography>
                      <Typography variant="body2" fontWeight={700}>
                        {r.count}
                      </Typography>
                    </Stack>
                  ))
                )}
              </Paper>
            </Box>

            <Paper elevation={0} sx={cardSx}>
              <Typography fontWeight={800} sx={{ mb: 1 }}>
                Tests referred by doctor (lab & X-Ray)
              </Typography>
              <Table size="small" sx={{ '& td': { whiteSpace: 'nowrap' } }}>
                <TableHead sx={tableSx.head}>
                  <TableRow>
                    <TableCell>Doctor</TableCell>
                    <TableCell align="right">Patients</TableCell>
                    <TableCell align="right">Lab tests</TableCell>
                    <TableCell align="right">X-Rays</TableCell>
                    <TableCell align="right">Test amount</TableCell>
                    <TableCell align="right">Referral share</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {data.testReferrals.map((r) => (
                    <TableRow key={r.name}>
                      <TableCell sx={{ fontWeight: 600 }}>{r.name}</TableCell>
                      <TableCell align="right">{r.patients}</TableCell>
                      <TableCell align="right">{r.lab}</TableCell>
                      <TableCell align="right">{r.xray}</TableCell>
                      <TableCell align="right" sx={{ fontWeight: 800 }}>
                        {formatRs(r.amount)}
                      </TableCell>
                      <TableCell align="right" sx={{ fontWeight: 800, color: 'success.main' }}>
                        {formatRs(r.share)}
                      </TableCell>
                    </TableRow>
                  ))}
                  {data.testReferrals.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={6} align="center" sx={{ color: 'text.secondary' }}>
                        No lab or X-Ray tests in this period.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </Paper>

            <SplitTable title="By doctor" rows={data.byDoctor} />
            <SplitTable title="By department" rows={data.byDepartment} />

            <Paper elevation={0} sx={cardSx}>
              <Typography fontWeight={800} sx={{ mb: 1 }}>
                Tests & services
              </Typography>
              <Table size="small" sx={{ '& td': { whiteSpace: 'nowrap' } }}>
                <TableHead sx={tableSx.head}>
                  <TableRow>
                    <TableCell>Name</TableCell>
                    <TableCell align="right">Count</TableCell>
                    <TableCell align="right">Amount</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {data.byService.map((r) => (
                    <TableRow key={r.name}>
                      <TableCell sx={{ fontWeight: 600 }}>{r.name}</TableCell>
                      <TableCell align="right">{r.count}</TableCell>
                      <TableCell align="right" sx={{ fontWeight: 800 }}>
                        {formatRs(r.amount)}
                      </TableCell>
                    </TableRow>
                  ))}
                  {data.byService.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={3} align="center" sx={{ color: 'text.secondary' }}>
                        No tests in this period.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </Paper>

            <Paper elevation={0} sx={cardSx}>
              <Typography fontWeight={800} sx={{ mb: 1 }}>
                Govt card claims ({data.claims.length}) · {formatRs(s.schemeDue)}
              </Typography>
              <Table size="small" sx={{ '& td': { whiteSpace: 'nowrap' } }}>
                <TableHead sx={tableSx.head}>
                  <TableRow>
                    <TableCell>Date</TableCell>
                    <TableCell>Token</TableCell>
                    <TableCell>Patient</TableCell>
                    <TableCell>CNIC</TableCell>
                    <TableCell>Region</TableCell>
                    <TableCell>Doctor</TableCell>
                    <TableCell align="right">Amount</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {data.claims.map((c) => (
                    <TableRow key={`${c.date}-${c.token}-${c.mr}`}>
                      <TableCell>{c.date}</TableCell>
                      <TableCell>#{c.token}</TableCell>
                      <TableCell sx={{ fontWeight: 600 }}>
                        {c.patient} <Typography component="span" variant="caption" color="text.secondary">MR {c.mr}</Typography>
                      </TableCell>
                      <TableCell>{c.cnic ?? '—'}</TableCell>
                      <TableCell>{c.region ? (REGION_LABEL[c.region] ?? c.region) : '—'}</TableCell>
                      <TableCell>{c.doctor}</TableCell>
                      <TableCell align="right" sx={{ fontWeight: 800 }}>
                        {formatRs(c.amount)}
                      </TableCell>
                    </TableRow>
                  ))}
                  {data.claims.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={7} align="center" sx={{ color: 'text.secondary' }}>
                        No govt card patients in this period.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </Paper>
          </>
        )
      )}
    </Stack>
  );
}
