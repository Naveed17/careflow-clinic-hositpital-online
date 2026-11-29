'use client';

import AddOutlinedIcon from '@mui/icons-material/AddOutlined';
import { Alert, Button, Chip, Stack, Tab, Tabs, Typography } from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { SearchField, TableBody, TableCell, TableHead, TablePageShell, TableRow, tableSx } from '@/components/TableUI';
import { TableRowsSkeleton } from '@/components/LoadingUI';
import { useDebounce } from '@/hooks/useDebounce';
import { api, errorMessage } from '@/lib/api-client';
import { formatRs } from '@/lib/money';
import { formatPkDateTime } from '@/lib/tz';
import { AdmitDialog } from '@/features/ipd/AdmitDialogs';
import { TRIAGE_COLOR, type AdmissionRow } from '@/features/ipd/types';

export default function AdmissionsPage() {
  const theme = useTheme();
  const router = useRouter();
  const [status, setStatus] = useState<'admitted' | 'discharged'>('admitted');
  const [search, setSearch] = useState('');
  const q = useDebounce(search, 300);
  const [admitting, setAdmitting] = useState(false);
  const { data = [], isLoading, isFetching, isError, error } = useQuery({
    queryKey: ['admissions', status, q],
    queryFn: () => api<AdmissionRow[]>(`/api/admissions?status=${status}&q=${encodeURIComponent(q)}`),
    refetchInterval: 30_000,
  });

  return (
    <>
      <TablePageShell
        title="Admissions"
        subtitle="IPD patients with their running bill. Search by ADM, ER or MR number, or name."
        fetching={isFetching && !isLoading}
        action={
          <Button variant="contained" startIcon={<AddOutlinedIcon />} onClick={() => setAdmitting(true)} sx={{ borderRadius: 2, fontWeight: 700 }}>
            Admit patient
          </Button>
        }
        toolbar={
          <Stack direction="row" spacing={2} alignItems="center" flexWrap="wrap" useFlexGap sx={{ width: '100%' }}>
            <Tabs
              value={status}
              onChange={(_, v) => setStatus(v)}
              sx={{
                minHeight: 0,
                bgcolor: alpha(theme.palette.text.primary, 0.05),
                borderRadius: 99,
                p: '4px',
                '& .MuiTabs-indicator': { height: '100%', borderRadius: 99, bgcolor: 'background.paper', boxShadow: theme.shadows[2], zIndex: 0 },
                '& .MuiTab-root': { zIndex: 1, minHeight: 0, py: 0.75, px: 2, borderRadius: 99, textTransform: 'none', fontWeight: 600 },
              }}
            >
              <Tab value="admitted" disableRipple label="In hospital" />
              <Tab value="discharged" disableRipple label="Discharged" />
            </Tabs>
            <SearchField value={search} onChange={setSearch} placeholder="ADM-0001, MR, name…" sx={{ width: { xs: '100%', sm: 300 } }} />
          </Stack>
        }
        error={isError ? <Alert severity="error" sx={{ m: 2 }}>{errorMessage(error)}</Alert> : null}
      >
        <TableHead sx={tableSx.head}>
          <TableRow>
            <TableCell>Number</TableCell>
            <TableCell>Patient</TableCell>
            <TableCell>Bed</TableCell>
            <TableCell>Doctor</TableCell>
            <TableCell>{status === 'admitted' ? 'Admitted' : 'Discharged'}</TableCell>
            <TableCell align="right">Bill</TableCell>
            <TableCell align="right">Balance</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {isLoading ? (
            <TableRowsSkeleton cols={7} rows={5} />
          ) : data.length === 0 ? (
            <TableRow>
              <TableCell colSpan={7} align="center" sx={{ py: 5, color: 'text.secondary' }}>
                {status === 'admitted' ? 'No one admitted.' : 'No discharges found.'}
              </TableCell>
            </TableRow>
          ) : (
            data.map((a) => (
              <TableRow key={a._id} hover sx={{ ...tableSx.row, cursor: 'pointer' }} onClick={() => router.push(`/admissions/${a._id}`)}>
                <TableCell>
                  <Typography fontWeight={900}>{a.number}</Typography>
                  {a.kind === 'er' && (
                    <Chip size="small" label={a.triage ? `ER · ${a.triage}` : 'ER'} sx={{ height: 18, fontSize: 10, fontWeight: 800, color: '#fff', bgcolor: a.triage ? TRIAGE_COLOR[a.triage] : 'error.main' }} />
                  )}
                  {a.payer === 'govt_card' && <Chip size="small" color="secondary" label="Govt card" sx={{ height: 18, fontSize: 10, ml: 0.5 }} />}
                </TableCell>
                <TableCell>
                  <Typography fontWeight={700} fontSize={14}>
                    {a.patient.name}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    MR {a.patient.mrNumber} · {[a.patient.age, a.patient.gender].filter(Boolean).join(' / ')}
                  </Typography>
                </TableCell>
                <TableCell>{a.bed ?? '—'}</TableCell>
                <TableCell>{a.doctor ?? '—'}</TableCell>
                <TableCell>{formatPkDateTime(status === 'admitted' ? a.admittedAt : (a.dischargedAt ?? a.admittedAt))}</TableCell>
                <TableCell align="right" sx={{ fontWeight: 700 }}>
                  {formatRs(a.net)}
                </TableCell>
                <TableCell align="right" sx={{ fontWeight: 800, color: a.balance > 0 ? 'warning.dark' : a.balance < 0 ? 'error.main' : 'success.main' }}>
                  {a.payer === 'govt_card' ? 'Scheme' : a.balance < 0 ? `Refund ${formatRs(-a.balance)}` : formatRs(a.balance)}
                </TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </TablePageShell>
      {admitting && <AdmitDialog onClose={() => setAdmitting(false)} onDone={(a) => router.push(`/admissions/${a._id}?print=slip`)} />}
    </>
  );
}
