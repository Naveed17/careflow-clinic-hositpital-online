'use client';

import BiotechOutlinedIcon from '@mui/icons-material/BiotechOutlined';
import { Alert, Avatar, Box, Chip, Paper, Stack, Typography } from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState, type ReactNode } from 'react';
import { FetchingBar, ListCardsSkeleton } from '@/components/LoadingUI';
import { SearchField } from '@/components/TableUI';
import { useDebounce } from '@/hooks/useDebounce';
import { api, errorMessage } from '@/lib/api-client';
import { ORDER_STATUS_LABEL, type OrderStatus } from '@/lib/lab';
import { ageLabel } from '@/lib/opd';
import { formatPkDateTime } from '@/lib/tz';
import { labNo, type LabOrderView } from './types';
import { useDoctors } from '@/features/opd/queries';

const STATUS_COLOR: Record<OrderStatus, 'warning' | 'info' | 'success' | 'error'> = {
  pending: 'warning',
  processing: 'info',
  ready: 'success',
  cancelled: 'error',
};

/**
 * Work queue of diagnostic orders (Lab or X-Ray). The server only returns the
 * categories the user may open; `category` narrows it further for one screen.
 */
export function OrderQueue({
  category,
  onOpen,
  onCount,
  emptyHint,
  icon,
}: {
  category?: 'lab' | 'radiology';
  onOpen: (id: string) => void;
  /** Open (pending + processing) count, for the tab label. */
  onCount?: (n: number) => void;
  emptyHint: string;
  icon?: ReactNode;
}) {
  const theme = useTheme();
  const { data: doctors = [] } = useDoctors(true);
  const refName = (id?: string) => (id ? doctors.find((d) => d._id === id)?.name : undefined);
  const [filter, setFilter] = useState<'open' | 'ready' | 'all'>('open');
  const [search, setSearch] = useState('');
  const q = useDebounce(search, 300);

  const orders = useQuery({
    queryKey: ['lab-orders', category ?? 'any', filter, q],
    queryFn: () => api<LabOrderView[]>(`/api/lab/orders?status=${filter}&q=${encodeURIComponent(q)}${category ? `&category=${category}` : ''}`),
    refetchInterval: 15_000,
  });
  const rows = orders.data ?? [];
  const openCount = rows.filter((o) => o.status === 'pending' || o.status === 'processing').length;
  useEffect(() => {
    if (filter !== 'ready') onCount?.(openCount);
  }, [openCount, filter, onCount]);
  const softCard = { borderRadius: '20px', border: '1px solid', borderColor: 'divider', boxShadow: `0 4px 18px ${alpha(theme.palette.common.black, 0.04)}` } as const;

  return (
    <Paper elevation={0} sx={{ p: 2.25, ...softCard, position: 'relative' }}>
      <FetchingBar show={orders.isFetching && !orders.isLoading} />
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems={{ sm: 'center' }} justifyContent="space-between" sx={{ mb: 1.75 }}>
        <Stack direction="row" spacing={0.75}>
          {(['open', 'ready', 'all'] as const).map((f) => (
            <Chip key={f} label={f === 'open' ? 'To do' : f === 'ready' ? 'Ready' : 'All'} color={filter === f ? 'primary' : 'default'} variant={filter === f ? 'filled' : 'outlined'} onClick={() => setFilter(f)} sx={{ fontWeight: 700 }} />
          ))}
        </Stack>
        <SearchField value={search} onChange={setSearch} placeholder="Patient, test, MR or lab #" sx={{ width: { xs: '100%', sm: 300 } }} />
      </Stack>
      {orders.isError && <Alert severity="error">{errorMessage(orders.error)}</Alert>}
      {orders.isLoading ? (
        <ListCardsSkeleton count={5} />
      ) : rows.length === 0 ? (
        <Box sx={{ py: 5, textAlign: 'center' }}>
          <Box sx={{ width: 64, height: 64, borderRadius: '18px', mx: 'auto', mb: 1.5, display: 'grid', placeItems: 'center', bgcolor: alpha(theme.palette.primary.main, 0.08), color: 'primary.main' }}>
            {icon ?? <BiotechOutlinedIcon sx={{ fontSize: 30 }} />}
          </Box>
          <Typography fontWeight={700}>{filter === 'open' ? 'Nothing waiting' : 'No tests'}</Typography>
          <Typography variant="body2" color="text.secondary">
            {emptyHint}
          </Typography>
        </Box>
      ) : (
        <Stack spacing={1}>
          {rows.map((o) => {
            const color = theme.palette[STATUS_COLOR[o.status]].main;
            return (
              <Box
                key={o._id}
                onClick={() => onOpen(o._id)}
                sx={{
                  p: 1.5,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 1.75,
                  borderRadius: 1,
                  cursor: 'pointer',
                  border: '1px solid',
                  borderColor: 'divider',
                  borderLeft: '4px solid',
                  borderLeftColor: o.priority === 'stat' && o.status !== 'ready' ? 'error.main' : color,
                  '&:hover': { bgcolor: alpha(theme.palette.primary.main, 0.04) },
                  opacity: o.status === 'cancelled' ? 0.55 : 1,
                }}
              >
                <Avatar sx={{ width: 52, height: 44, borderRadius: 1, bgcolor: alpha(color, 0.12), color, fontWeight: 900, fontSize: 12 }}>{labNo(o.labNumber).slice(4)}</Avatar>
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Stack direction="row" alignItems="center" gap={1}>
                    <Typography fontWeight={700} fontSize={14} noWrap>
                      {o.testName}
                    </Typography>
                    {o.priority === 'stat' && <Chip label="STAT" size="small" color="error" sx={{ height: 18, fontSize: 10, fontWeight: 800, borderRadius: 1 }} />}
                    {o.results?.some((r) => r.critical) && <Chip label="CRITICAL" size="small" color="error" variant="outlined" sx={{ height: 18, fontSize: 10, fontWeight: 900, borderRadius: 1 }} />}
                    {o.verifiedByName && <Chip label="Verified" size="small" color="success" variant="outlined" sx={{ height: 18, fontSize: 10, fontWeight: 800, borderRadius: 1 }} />}
                    {!category && o.category === 'radiology' && <Chip label="Radiology" size="small" sx={{ height: 18, fontSize: 10, fontWeight: 800, borderRadius: 1 }} />}
                  </Stack>
                  <Typography variant="caption" color="text.secondary" noWrap sx={{ display: 'block' }}>
                    {o.patientSnapshot.name} · MR {o.patientSnapshot.mrNumber}
                    {o.patientSnapshot.age != null ? ` · ${ageLabel(o.patientSnapshot)}` : ''}
                    {o.patientSnapshot.gender ? ` · ${o.patientSnapshot.gender}` : ''} · {o.source.label}
                    {refName(o.orderedByDoctorId) ? ` · Ref: ${refName(o.orderedByDoctorId)}` : ''} · {formatPkDateTime(o.createdAt)}
                  </Typography>
                </Box>
                {o.results.some((r) => r.flag) && <Chip size="small" color="error" variant="outlined" label="Abnormal" sx={{ fontWeight: 700, display: { xs: 'none', md: 'inline-flex' } }} />}
                <Chip label={ORDER_STATUS_LABEL[o.status]} color={STATUS_COLOR[o.status]} size="small" sx={{ fontWeight: 700, minWidth: 90, borderRadius: 1 }} />
              </Box>
            );
          })}
        </Stack>
      )}
    </Paper>
  );
}
