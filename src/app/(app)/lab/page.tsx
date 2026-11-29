'use client';

import { IndentQueue } from '@/features/nursing/IndentQueue';
import BiotechOutlinedIcon from '@mui/icons-material/BiotechOutlined';
import LibraryAddOutlinedIcon from '@mui/icons-material/LibraryAddOutlined';
import TuneOutlinedIcon from '@mui/icons-material/TuneOutlined';
import { Alert, Avatar, Box, Button, Chip, IconButton, Paper, Stack, Tab, Tabs, Tooltip, Typography } from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { FetchingBar, ListCardsSkeleton } from '@/components/LoadingUI';
import { SearchField, actionBtnSx } from '@/components/TableUI';
import { useDebounce } from '@/hooks/useDebounce';
import { api, errorMessage } from '@/lib/api-client';
import type { ServiceView } from '@/lib/client-types';
import type { LabParameter, OrderStatus } from '@/lib/lab';
import { ORDER_STATUS_LABEL } from '@/lib/lab';
import { ageLabel } from '@/lib/opd';
import { formatRs } from '@/lib/money';
import { formatPkDateTime } from '@/lib/tz';
import { useSession } from '@/app/_providers/SessionContext';
import { useServices } from '@/features/opd/queries';
import { ResultDialog } from '@/features/lab/ResultDialog';
import { ImportTestsDialog, ParametersDialog } from '@/features/lab/CatalogDialogs';
import { labNo, type LabOrderView } from '@/features/lab/types';

const STATUS_COLOR: Record<OrderStatus, 'warning' | 'info' | 'success' | 'error'> = {
  pending: 'warning',
  processing: 'info',
  ready: 'success',
  cancelled: 'error',
};

type ServiceWithLab = ServiceView & { parameters?: LabParameter[]; reportFormat?: string; specimen?: string; turnaroundHours?: number };

export default function LabPage() {
  const theme = useTheme();
  const user = useSession();
  const canSetup = user.role === 'owner' || user.role === 'manager';
  const [tab, setTab] = useState<'queue' | 'catalogue'>('queue');
  const [filter, setFilter] = useState<'open' | 'ready' | 'all'>('open');
  const [search, setSearch] = useState('');
  const q = useDebounce(search, 300);
  const [openId, setOpenId] = useState<string | null>(null);
  const [editing, setEditing] = useState<ServiceWithLab | null>(null);
  const [importing, setImporting] = useState(false);

  const orders = useQuery({
    queryKey: ['lab-orders', filter, q],
    queryFn: () => api<LabOrderView[]>(`/api/lab/orders?status=${filter}&q=${encodeURIComponent(q)}`),
    refetchInterval: 15_000,
    enabled: tab === 'queue',
  });
  const services = useServices(true);
  const labTests = ((services.data ?? []) as ServiceWithLab[]).filter((s) => s.category === 'lab' || s.category === 'radiology');
  const rows = orders.data ?? [];
  const counts = { pending: rows.filter((o) => o.status === 'pending').length, processing: rows.filter((o) => o.status === 'processing').length };

  const softCard = { borderRadius: '20px', border: '1px solid', borderColor: 'divider', boxShadow: `0 4px 18px ${alpha(theme.palette.common.black, 0.04)}` } as const;
  const pill = {
    minHeight: 0,
    bgcolor: alpha(theme.palette.text.primary, 0.05),
    borderRadius: 99,
    p: '4px',
    '& .MuiTabs-indicator': { height: '100%', borderRadius: 99, bgcolor: 'background.paper', boxShadow: theme.shadows[2], zIndex: 0 },
    '& .MuiTab-root': { zIndex: 1, minHeight: 0, py: 0.85, px: 2.2, borderRadius: 99, textTransform: 'none', fontWeight: 600 },
  } as const;

  return (
    <>
      <Stack spacing={2.5} sx={{ pb: 2 }}>
        <Box sx={{ display: 'flex', alignItems: { sm: 'flex-end' }, flexDirection: { xs: 'column', sm: 'row' }, gap: 2, justifyContent: 'space-between' }}>
          <Box>
            <Typography variant="body2" color="text.secondary" fontWeight={600}>
              Laboratory & radiology
            </Typography>
            <Typography variant="h4" fontWeight={900} sx={{ letterSpacing: '-0.02em', mt: 0.25 }}>
              Lab
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
              Tests ordered on tokens arrive here. Enter results, then print the report.
            </Typography>
          </Box>
          {tab === 'catalogue' && canSetup && (
            <Button variant="contained" startIcon={<LibraryAddOutlinedIcon />} onClick={() => setImporting(true)} sx={{ borderRadius: 2, fontWeight: 700 }}>
              Add common tests
            </Button>
          )}
        </Box>
        <IndentQueue kinds={['lab', 'radiology']} title="Ward indents (Accept adds the tests to the bill and this queue)" />

        <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ ...pill, alignSelf: 'flex-start' }}>
          <Tab value="queue" disableRipple label={`Queue${counts.pending + counts.processing ? ` (${counts.pending + counts.processing})` : ''}`} />
          <Tab value="catalogue" disableRipple label={`Test catalogue (${labTests.length})`} />
        </Tabs>

        {tab === 'queue' && (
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
                  <BiotechOutlinedIcon sx={{ fontSize: 30 }} />
                </Box>
                <Typography fontWeight={700}>{filter === 'open' ? 'Nothing waiting' : 'No tests'}</Typography>
                <Typography variant="body2" color="text.secondary">
                  {labTests.length === 0 ? 'Set up tests in the Test catalogue first.' : 'Tests added to a token show up here.'}
                </Typography>
              </Box>
            ) : (
              <Stack spacing={1}>
                {rows.map((o) => {
                  const color = theme.palette[STATUS_COLOR[o.status]].main;
                  return (
                    <Box
                      key={o._id}
                      onClick={() => setOpenId(o._id)}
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
                          {o.category === 'radiology' && <Chip label="Radiology" size="small" sx={{ height: 18, fontSize: 10, fontWeight: 800, borderRadius: 1 }} />}
                        </Stack>
                        <Typography variant="caption" color="text.secondary" noWrap sx={{ display: 'block' }}>
                          {o.patientSnapshot.name} · MR {o.patientSnapshot.mrNumber}
                          {o.patientSnapshot.age != null ? ` · ${ageLabel(o.patientSnapshot)}` : ''}
                          {o.patientSnapshot.gender ? ` · ${o.patientSnapshot.gender}` : ''} · {o.source.label} · {formatPkDateTime(o.createdAt)}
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
        )}

        {tab === 'catalogue' && (
          <Paper elevation={0} sx={{ p: 2.25, ...softCard }}>
            {labTests.length === 0 ? (
              <Box sx={{ py: 5, textAlign: 'center' }}>
                <Typography fontWeight={700}>No lab tests yet</Typography>
                <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                  Add common tests in one click, or add tests (type Lab / Radiology) in Doctors & OPD setup.
                </Typography>
                {canSetup && (
                  <Button variant="contained" startIcon={<LibraryAddOutlinedIcon />} onClick={() => setImporting(true)}>
                    Add common tests
                  </Button>
                )}
              </Box>
            ) : (
              <Stack spacing={1}>
                {labTests.map((s) => (
                  <Stack key={s._id} direction="row" alignItems="center" spacing={2} sx={{ p: 1.5, borderRadius: 1, border: '1px solid', borderColor: 'divider', opacity: s.isActive ? 1 : 0.5 }}>
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                      <Typography fontWeight={700} fontSize={14}>
                        {s.name}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        {s.category === 'radiology' ? 'Radiology' : 'Lab'} ·{' '}
                        {(s.reportFormat ?? (s.category === 'radiology' ? 'narrative' : 'numeric')) === 'narrative' ? 'written report' : `${s.parameters?.length ?? 0} parameter(s)`}
                        {s.specimen ? ` · ${s.specimen}` : ''}
                        {s.turnaroundHours ? ` · ${s.turnaroundHours} h` : ''}
                      </Typography>
                    </Box>
                    <Typography fontWeight={800}>{formatRs(s.price)}</Typography>
                    {canSetup && (
                      <Tooltip title="Parameters & ranges">
                        <IconButton size="small" sx={actionBtnSx} onClick={() => setEditing(s)}>
                          <TuneOutlinedIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                    )}
                  </Stack>
                ))}
              </Stack>
            )}
          </Paper>
        )}
      </Stack>

      {openId && <ResultDialog orderId={openId} onClose={() => setOpenId(null)} />}
      {editing && <ParametersDialog service={editing} onClose={() => setEditing(null)} />}
      {importing && <ImportTestsDialog onClose={() => setImporting(false)} />}
    </>
  );
}
