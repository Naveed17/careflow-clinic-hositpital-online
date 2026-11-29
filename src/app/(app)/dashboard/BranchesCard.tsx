'use client';

import { Box, Button, Paper, Stack, Table, TableBody, TableCell, TableHead, TableRow, Typography } from '@mui/material';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { tableSx } from '@/components/TableUI';
import { useSession } from '@/app/_providers/SessionContext';
import { api } from '@/lib/api-client';
import { formatRs } from '@/lib/money';
import { pkDate } from '@/lib/tz';

interface Row {
  _id: string;
  name: string;
  isMain: boolean;
  isActive: boolean;
  moneyIn: number;
  net: number;
  tokens: number;
  admittedNow: number;
  beds: number;
  bedsOccupied: number;
  openShifts: number;
}

/** Owner / manager with more than one branch: today in every branch (phase 10). */
export function BranchesCard() {
  const user = useSession();
  const today = pkDate();
  const allowed = ['owner', 'manager'].includes(user.role) && user.permissions.canViewReports;
  const { data } = useQuery({
    queryKey: ['report', 'branches', today, today],
    queryFn: () => api<{ rows: Row[] }>(`/api/reports/more?report=branches&from=${today}&to=${today}`),
    enabled: allowed,
    refetchInterval: 120_000,
  });
  const rows = (data?.rows ?? []).filter((r) => r.isActive);
  if (!allowed || rows.length < 2) return null;
  return (
    <Paper elevation={0} sx={{ p: 2.25, borderRadius: '20px', border: '1px solid', borderColor: 'divider' }}>
      <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1 }}>
        <Typography fontWeight={800}>All branches today</Typography>
        <Button component={Link} href="/reports/business" size="small">
          Details
        </Button>
      </Stack>
      <Box sx={{ overflowX: 'auto' }}>
        <Table size="small" sx={{ '& td': { whiteSpace: 'nowrap' } }}>
          <TableHead sx={tableSx.head}>
            <TableRow>
              <TableCell>Branch</TableCell>
              <TableCell align="right">Money in</TableCell>
              <TableCell align="right">Net</TableCell>
              <TableCell align="right">OPD</TableCell>
              <TableCell align="right">Admitted</TableCell>
              <TableCell align="right">Beds</TableCell>
              <TableCell align="right">Open shifts</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r._id} selected={r._id === user.branch?.id}>
                <TableCell sx={{ fontWeight: 700 }}>{r.name}</TableCell>
                <TableCell align="right">{formatRs(r.moneyIn)}</TableCell>
                <TableCell align="right" sx={{ fontWeight: 800 }}>
                  {formatRs(r.net)}
                </TableCell>
                <TableCell align="right">{r.tokens}</TableCell>
                <TableCell align="right">{r.admittedNow}</TableCell>
                <TableCell align="right">{r.beds ? `${r.bedsOccupied}/${r.beds}` : '—'}</TableCell>
                <TableCell align="right">{r.openShifts}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Box>
    </Paper>
  );
}
