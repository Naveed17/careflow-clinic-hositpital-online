'use client';

import ArrowBackOutlinedIcon from '@mui/icons-material/ArrowBackOutlined';
import PrintOutlinedIcon from '@mui/icons-material/PrintOutlined';
import { Alert, Box, Button, Paper, Stack, Tab, Table, TableBody, TableCell, TableHead, TableRow, Tabs, TextField, Typography } from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import { ListCardsSkeleton } from '@/components/LoadingUI';
import { tableSx } from '@/components/TableUI';
import { useSession } from '@/app/_providers/SessionContext';
import { api, errorMessage } from '@/lib/api-client';
import { formatRs } from '@/lib/money';
import { pkDate } from '@/lib/tz';

type Key = 'profit' | 'patients' | 'census' | 'inventory' | 'credit' | 'commission' | 'lab' | 'staff' | 'branches';
const TABS: { key: Key; label: string; ranged: boolean; module?: string; owner?: boolean }[] = [
  { key: 'profit', label: 'Revenue & profit', ranged: true },
  { key: 'patients', label: 'Patients', ranged: true },
  { key: 'census', label: 'IPD census', ranged: true, module: 'admissions' },
  { key: 'inventory', label: 'Inventory', ranged: false, module: 'pharmacy' },
  { key: 'credit', label: 'Credit list', ranged: false },
  { key: 'commission', label: 'Commission', ranged: true, module: 'doctor_payouts' },
  { key: 'lab', label: 'Lab turnaround', ranged: true, module: 'lab' },
  { key: 'staff', label: 'Staff', ranged: true, module: 'staff' },
  { key: 'branches', label: 'All branches', ranged: true, owner: true },
];

const card = { p: 2.25, borderRadius: '20px', border: '1px solid', borderColor: 'divider', bgcolor: 'background.paper', breakInside: 'avoid' } as const;
const nowrap = { '& td': { whiteSpace: 'nowrap' } } as const;

function Stat({ label, value, color, sub }: { label: string; value: string | number; color?: string; sub?: string }) {
  const theme = useTheme();
  const c = color ?? theme.palette.primary.main;
  return (
    <Paper elevation={0} sx={{ p: 2.25, borderRadius: '20px', bgcolor: alpha(c, 0.1) }}>
      <Typography sx={{ fontSize: 22, fontWeight: 800, color: c, lineHeight: 1.1 }}>{value}</Typography>
      <Typography variant="caption" fontWeight={700} color="text.secondary" sx={{ display: 'block', mt: 0.75 }}>
        {label}
      </Typography>
      {sub && (
        <Typography variant="caption" color="text.secondary">
          {sub}
        </Typography>
      )}
    </Paper>
  );
}

function SimpleTable({ title, head, rows, empty = 'Nothing here.' }: { title?: string; head: string[]; rows: (string | number)[][]; empty?: string }) {
  return (
    <Paper elevation={0} sx={card}>
      {title && (
        <Typography fontWeight={800} sx={{ mb: 1 }}>
          {title}
        </Typography>
      )}
      <Box sx={{ overflowX: 'auto' }}>
        <Table size="small" sx={nowrap}>
          <TableHead sx={tableSx.head}>
            <TableRow>
              {head.map((h, i) => (
                <TableCell key={h} align={i === 0 ? 'left' : 'right'}>
                  {h}
                </TableCell>
              ))}
            </TableRow>
          </TableHead>
          <TableBody>
            {rows.map((r, i) => (
              <TableRow key={i}>
                {r.map((c, j) => (
                  <TableCell key={j} align={j === 0 ? 'left' : 'right'} sx={j === 0 ? { fontWeight: 600 } : undefined}>
                    {c}
                  </TableCell>
                ))}
              </TableRow>
            ))}
            {rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={head.length} align="center" sx={{ color: 'text.secondary' }}>
                  {empty}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </Box>
    </Paper>
  );
}

/* eslint-disable @typescript-eslint/no-explicit-any -- each report has its own shape, read straight from the API */
function Report({ k, data }: { k: Key; data: any }) {
  const theme = useTheme();
  const grid = { display: 'grid', gap: 1.75, gridTemplateColumns: { xs: '1fr 1fr', md: 'repeat(4, 1fr)' } } as const;
  if (k === 'profit') {
    return (
      <Stack spacing={2}>
        <Box sx={grid}>
          <Stat label="Revenue (received − refunds)" value={formatRs(data.revenue)} color={theme.palette.success.dark} />
          <Stat label="Costs" value={formatRs(data.costs.reduce((s: number, c: any) => s + c.amount, 0))} color={theme.palette.error.main} />
          <Stat label="Net profit" value={formatRs(data.netProfit)} color={data.netProfit >= 0 ? theme.palette.primary.main : theme.palette.error.main} />
          <Stat label="Staff advances given" value={formatRs(data.advancesGiven)} sub="not a cost; recovered from salary" color={theme.palette.warning.dark} />
        </Box>
        {data.costHidden && <Alert severity="info">Medicine cost is hidden for your role, so net profit leaves it out.</Alert>}
        <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', md: '1.4fr 1fr' } }}>
          <SimpleTable title="Revenue by department" head={['Department', 'Received', 'Refunded', 'Net']} rows={data.byDepartment.map((d: any) => [d.key, formatRs(d.received), formatRs(d.refunded), formatRs(d.net)])} />
          <SimpleTable title="Costs" head={['Cost', 'Amount']} rows={data.costs.map((c: any) => [c.key, formatRs(c.amount)])} />
        </Box>
        <Typography variant="caption" color="text.secondary">
          Cash basis: money actually received and paid in these dates (khata counts when it is collected). Ward medicines are inside IPD. Pharmacy sales this period {formatRs(data.pharmacySales)}; paid to suppliers {formatRs(data.supplierPaid)} (stock counts as cost only when sold).
        </Typography>
      </Stack>
    );
  }
  if (k === 'patients') {
    return (
      <Stack spacing={2}>
        <Box sx={{ ...grid, gridTemplateColumns: { xs: '1fr 1fr', md: 'repeat(3, 1fr)', lg: 'repeat(6, 1fr)' } }}>
          <Stat label="New patients" value={data.newPatients} />
          <Stat label="OPD visits" value={data.opdVisits} />
          <Stat label="Different patients seen" value={data.uniquePatients} />
          <Stat label="Admissions" value={data.admissions} />
          <Stat label="ER visits" value={data.erVisits} color={theme.palette.error.main} />
          <Stat label="Discharged" value={data.discharged} color={theme.palette.success.dark} />
        </Box>
        <SimpleTable title="OPD visits by doctor" head={['Doctor', 'Visits']} rows={data.byDoctor.map((d: any) => [d.key, d.n])} />
      </Stack>
    );
  }
  if (k === 'inventory') {
    return (
      <Stack spacing={2}>
        <Box sx={grid}>
          <Stat label="Medicines" value={data.products} />
          <Stat label="Stock at cost" value={data.costValue === null ? 'Hidden' : formatRs(data.costValue)} />
          <Stat label="Stock at sale price" value={formatRs(data.saleValue)} color={theme.palette.success.dark} />
          <Stat label="Expired stock (cost)" value={data.expiredValue === null ? 'Hidden' : formatRs(data.expiredValue)} color={theme.palette.error.main} />
        </Box>
        <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', md: '1fr 1.3fr' } }}>
          <SimpleTable title={`Low stock (${data.low.length})`} head={['Medicine', 'In stock', 'Alert at']} rows={data.low.map((l: any) => [l.name, l.stock, l.threshold])} />
          <SimpleTable
            title={`Expired / expiring in ${data.alertDays} days`}
            head={['Medicine', 'Batch', 'Expiry', 'Qty']}
            rows={data.expiring.map((e: any) => [e.expired ? `⚠ ${e.name}` : e.name, e.batch, e.expiry, e.quantity])}
          />
        </Box>
      </Stack>
    );
  }
  if (k === 'credit') {
    return (
      <Stack spacing={2}>
        <Box sx={{ ...grid, gridTemplateColumns: { xs: '1fr 1fr', md: 'repeat(2, 1fr)' } }}>
          <Stat label={`Patients owe us (${data.patients.length})`} value={formatRs(data.patientTotal)} color={theme.palette.warning.dark} />
          <Stat label={`We owe suppliers (${data.suppliers.length})`} value={formatRs(data.supplierTotal)} color={theme.palette.error.main} />
        </Box>
        <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', md: '1.4fr 1fr' } }}>
          <SimpleTable title="Patient khata" head={['Patient', 'MR', 'Phone', 'Owes']} rows={data.patients.map((p: any) => [p.name, p.mrNumber, p.phone ?? '—', formatRs(p.balance)])} empty="No patient owes money." />
          <SimpleTable title="Supplier balances" head={['Supplier', 'Phone', 'We owe']} rows={data.suppliers.map((s: any) => [s.name, s.phone ?? '—', formatRs(s.balance)])} empty="Nothing owed." />
        </Box>
      </Stack>
    );
  }
  if (k === 'census') {
    const t = data.totals;
    return (
      <Stack spacing={2}>
        <Box sx={{ ...grid, gridTemplateColumns: { xs: '1fr 1fr', md: 'repeat(3, 1fr)', lg: 'repeat(6, 1fr)' } }}>
          <Stat label="Beds occupied now" value={`${t.occupiedNow} / ${t.beds}`} />
          <Stat label="Occupancy in period" value={`${t.occupancy}%`} sub={`${t.bedDays} bed-days`} color={theme.palette.success.dark} />
          <Stat label="Admissions" value={t.admissions} />
          <Stat label="Discharges" value={t.discharges} />
          <Stat label="Average stay" value={t.alos === null ? '—' : `${t.alos} days`} color={theme.palette.warning.dark} />
          <Stat label="Billed on discharge" value={formatRs(t.revenue)} color={theme.palette.primary.main} />
        </Box>
        <SimpleTable
          title="By ward"
          head={['Ward', 'Beds', 'Occupied now', 'Bed-days', 'Occupancy', 'Admissions', 'Discharges', 'Avg stay', 'Billed']}
          rows={data.rows.map((w: any) => [`${w.ward}${w.emergency ? ' (ER)' : ''}`, w.beds, w.occupiedNow, w.bedDays, `${w.occupancy}%`, w.admissions, w.discharges, w.alos === null ? '—' : `${w.alos} d`, formatRs(w.revenue)])}
          empty="No wards yet."
        />
        <Typography variant="caption" color="text.secondary">
          Occupancy = bed-days used ÷ (beds × days in the period up to now). Admissions count in the first ward; discharges, average stay and the final bill count in the ward the patient left from.
        </Typography>
      </Stack>
    );
  }
  if (k === 'branches') {
    const t = data.totals;
    return (
      <Stack spacing={2}>
        <Box sx={grid}>
          <Stat label="Money in (all branches)" value={formatRs(t.moneyIn)} color={theme.palette.success.dark} />
          <Stat label="Money out" value={formatRs(t.moneyOut)} color={theme.palette.error.main} />
          <Stat label="Net" value={formatRs(t.net)} />
          <Stat label="OPD tokens" value={t.tokens} sub={`${t.admittedNow} admitted now`} />
        </Box>
        <SimpleTable
          title="By branch"
          head={['Branch', 'Money in', 'Out', 'Net', 'OPD tokens', 'Admitted now', 'Beds used', 'Counter medicines', 'Open shifts']}
          rows={data.rows.map((b: any) => [`${b.name}${b.isMain ? ' (main)' : ''}${b.isActive ? '' : ' (closed)'}`, formatRs(b.moneyIn), formatRs(b.moneyOut), formatRs(b.net), b.tokens, b.admittedNow, `${b.bedsOccupied} / ${b.beds}`, formatRs(b.pharmacySales), b.openShifts])}
        />
        <Typography variant="caption" color="text.secondary">
          Money from the cash ledger (khata not counted until collected). Switch branch from the top bar to work in one.
        </Typography>
      </Stack>
    );
  }
  if (k === 'lab') {
    const hm = (m: number | null) => (m === null ? '—' : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`);
    return (
      <Stack spacing={2}>
        <Box sx={grid}>
          <Stat label="Tests ordered" value={data.total} sub={`${data.ready} reported`} />
          <Stat label="Average turnaround" value={hm(data.avgMinutes)} sub="order → report" color={theme.palette.success.dark} />
          <Stat label="STAT orders" value={data.stat} color={theme.palette.warning.dark} />
          <Stat label="Critical results" value={data.critical} color={theme.palette.error.main} />
        </Box>
        <SimpleTable
          title="By test"
          head={['Test', 'Ordered', 'Reported', 'Pending', 'STAT', 'Critical', 'Average', 'Median', 'Target', 'Late']}
          rows={data.tests.map((t: any) => [t.test, t.total, t.ready, t.pending, t.stat, t.critical, hm(t.avgMinutes), hm(t.medianMinutes), t.targetHours ? `${t.targetHours} h` : '—', t.late])}
          empty="No lab orders in these dates."
        />
        <Typography variant="caption" color="text.secondary">
          Turnaround runs from the order to the final report. Set each test target (hours) in Lab → test setup; Late counts reports slower than that.
        </Typography>
      </Stack>
    );
  }
  if (k === 'commission') {
    const total = data.doctors.reduce((s: number, d: any) => s + d.total, 0);
    return (
      <Stack spacing={2}>
        <Box sx={{ ...grid, gridTemplateColumns: { xs: '1fr 1fr', md: 'repeat(2, 1fr)' } }}>
          <Stat label="Doctor shares earned" value={formatRs(total)} />
          <Stat label="Paid out in these dates" value={formatRs(data.doctors.reduce((s: number, d: any) => s + d.paid, 0))} color={theme.palette.success.dark} />
        </Box>
        <SimpleTable
          title="By doctor (reversals included)"
          head={['Doctor', 'OPD', 'IPD visits', 'Diagnostics', 'OT', 'Earned', 'Paid']}
          rows={data.doctors.map((d: any) => [d.name, formatRs(d.opd), formatRs(d.ipd_visit), formatRs(d.diagnostics), formatRs(d.ot), formatRs(d.total), formatRs(d.paid)])}
          empty="No commission in these dates."
        />
      </Stack>
    );
  }
  return (
    <Stack spacing={2}>
      <Box sx={{ ...grid, gridTemplateColumns: { xs: '1fr 1fr', md: 'repeat(3, 1fr)' } }}>
        <Stat label="Active staff" value={data.rows.length} />
        <Stat label="Monthly salary bill" value={formatRs(data.salaryBill)} />
        <Stat label="Advances still owed" value={formatRs(data.rows.reduce((s: number, r: any) => s + r.advanceOwed, 0))} color={theme.palette.warning.dark} />
      </Box>
      <SimpleTable
        title={`Attendance ${data.from} → ${data.to} · payroll ${data.month}`}
        head={['Staff', 'Present', 'Late', 'Absent', 'Leave', 'Salary', 'Net pay', 'Advance owed']}
        rows={data.rows.map((r: any) => [
          `${r.name}${r.designation ? ` · ${r.designation}` : ''}`,
          r.present,
          r.late,
          r.absent,
          r.leave,
          formatRs(r.salary),
          r.net === null ? '—' : `${formatRs(r.net)}${r.paid ? ' ✓' : ''}`,
          formatRs(r.advanceOwed),
        ])}
        empty="No staff yet."
      />
    </Stack>
  );
}
/* eslint-enable @typescript-eslint/no-explicit-any */

export default function BusinessReportsPage() {
  const theme = useTheme();
  const user = useSession();
  const today = pkDate();
  const [from, setFrom] = useState(`${today.slice(0, 8)}01`);
  const [to, setTo] = useState(today);
  const tabs = TABS.filter((t) => (!t.module || user.modules.includes(t.module as never)) && (!t.owner || ['owner', 'manager'].includes(user.role)));
  const [k, setK] = useState<Key>('profit');
  const tab = tabs.find((t) => t.key === k) ?? tabs[0];
  const { data, isLoading, isError, error } = useQuery({
    queryKey: ['report', tab.key, tab.ranged ? from : '', tab.ranged ? to : ''],
    queryFn: () => api<unknown>(`/api/reports/more?report=${tab.key}&from=${from}&to=${to}`),
    enabled: user.permissions.canViewReports,
  });
  if (!user.permissions.canViewReports) return <Alert severity="warning">You do not have permission to see reports.</Alert>;
  return (
    <Stack spacing={2.5} sx={{ pb: 2 }}>
      <Box sx={{ display: 'flex', alignItems: { sm: 'flex-end' }, flexDirection: { xs: 'column', sm: 'row' }, gap: 2, justifyContent: 'space-between' }}>
        <Box>
          <Typography variant="h4" fontWeight={900} sx={{ letterSpacing: '-0.02em' }}>
            Reports
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
            {user.business?.name} · {user.branch?.name} · {tab.label}
            {tab.ranged ? ` · ${from} → ${to}` : ' · as of now'}
          </Typography>
        </Box>
        <Stack direction="row" gap={1.5} alignItems="center" flexWrap="wrap" sx={{ '@media print': { display: 'none' } }}>
          {tab.ranged && (
            <>
              <TextField type="date" size="small" label="From" value={from} onChange={(e) => setFrom(e.target.value || today)} slotProps={{ inputLabel: { shrink: true } }} />
              <TextField type="date" size="small" label="To" value={to} onChange={(e) => setTo(e.target.value || today)} slotProps={{ inputLabel: { shrink: true } }} />
            </>
          )}
          <Button variant="outlined" startIcon={<PrintOutlinedIcon />} onClick={() => window.print()} disabled={!data} sx={{ borderRadius: 2 }}>
            Print
          </Button>
          <Button component={Link} href="/reports" variant="outlined" startIcon={<ArrowBackOutlinedIcon />} sx={{ borderRadius: 2 }}>
            Daily Summary
          </Button>
        </Stack>
      </Box>
      <Tabs
        value={tab.key}
        onChange={(_, v) => setK(v)}
        variant="scrollable"
        sx={{
          minHeight: 0,
          alignSelf: 'flex-start',
          maxWidth: '100%',
          bgcolor: alpha(theme.palette.text.primary, 0.05),
          borderRadius: 99,
          p: '4px',
          '@media print': { display: 'none' },
          '& .MuiTabs-indicator': { height: '100%', borderRadius: 99, bgcolor: 'background.paper', boxShadow: theme.shadows[2], zIndex: 0 },
          '& .MuiTab-root': { zIndex: 1, minHeight: 0, py: 0.85, px: 2.2, borderRadius: 99, textTransform: 'none', fontWeight: 600 },
        }}
      >
        {tabs.map((t) => (
          <Tab key={t.key} value={t.key} disableRipple label={t.label} />
        ))}
      </Tabs>
      {isError && <Alert severity="error">{errorMessage(error)}</Alert>}
      {isLoading || !data ? !isError && <ListCardsSkeleton count={3} /> : <Report k={tab.key} data={data} />}
    </Stack>
  );
}
