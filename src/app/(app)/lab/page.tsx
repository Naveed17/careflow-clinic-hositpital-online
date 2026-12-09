'use client';

import { IndentQueue } from '@/features/nursing/IndentQueue';
import AddOutlinedIcon from '@mui/icons-material/AddOutlined';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import LibraryAddOutlinedIcon from '@mui/icons-material/LibraryAddOutlined';
import TuneOutlinedIcon from '@mui/icons-material/TuneOutlined';
import { Alert, Box, Button, Chip, IconButton, Paper, Stack, Tab, Tabs, Tooltip, Typography } from '@mui/material';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { alpha, useTheme } from '@mui/material/styles';
import { useState } from 'react';
import { actionBtnSx } from '@/components/TableUI';
import { formatRs } from '@/lib/money';
import { useSession } from '@/app/_providers/SessionContext';
import { useDoctors, useServices } from '@/features/opd/queries';
import { DoctorAvatar } from '@/components/DoctorAvatar';
import { showAppToast } from '@/components/AppToast';
import { api, errorMessage } from '@/lib/api-client';
import type { DoctorView } from '@/lib/client-types';
import { XrayStaffDialog, shareLabel } from '@/features/xray/XrayDialogs';
import { MyShare } from '@/features/xray/MyShare';
import { DoctorEarningsDialog, usePayoutSummary } from '@/features/payouts/DoctorEarningsDialog';
import type { DoctorPayoutRow } from '@/features/payouts/types';
import { ResultDialog } from '@/features/lab/ResultDialog';
import { ImportTestsDialog, ParametersDialog, type LabServiceSetup } from '@/features/lab/CatalogDialogs';
import { OrderQueue } from '@/features/lab/OrderQueue';

type ServiceWithLab = LabServiceSetup;

export default function LabPage() {
  const theme = useTheme();
  const user = useSession();
  const canSetup = user.role === 'owner' || user.role === 'manager';
  const isTech = user.role === 'lab_tech';
  const [tab, setTab] = useState<'queue' | 'catalogue' | 'staff' | 'mine'>('queue');
  const qc = useQueryClient();
  const doctors = useDoctors(true);
  const [staffDlg, setStaffDlg] = useState<DoctorView | 'new' | null>(null);
  const canPay = user.modules.includes('doctor_payouts');
  const { data: payRows = [] } = usePayoutSummary(canPay && !isTech);
  const [payFor, setPayFor] = useState<DoctorPayoutRow | null>(null);
  // With the X-Ray module, radiology has its own screen; here only lab tests.
  const splitXray = user.modules.includes('xray');
  const [openCount, setOpenCount] = useState(0);
  const [openId, setOpenId] = useState<string | null>(null);
  const [editing, setEditing] = useState<ServiceWithLab | null>(null);
  const [importing, setImporting] = useState(false);

  const services = useServices(true);
  const labTests = ((services.data ?? []) as ServiceWithLab[]).filter((s) => s.category === 'lab' || (!splitXray && s.category === 'radiology'));
  const onlyLab = labTests.filter((s) => s.category === 'lab');
  const all = doctors.data ?? [];
  const nameOf = (id?: string) => all.find((d) => d._id === id)?.name;
  // Lab share partners, plus anyone already earning on a lab test.
  const labEarnerIds = new Set(onlyLab.map((t) => t.earningDoctorId).filter(Boolean));
  const people = all.filter((d) => (d.shareOnly && d.shareDept === 'lab') || labEarnerIds.has(d._id));
  const assign = useMutation({
    mutationFn: (v: { doctorId: string | null; onlyUnassigned: boolean; fromDoctorId?: string }) => api<{ updated: number }>('/api/services/assign-share', { body: { category: 'lab', ...v } }),
    onSuccess: (r, v) => {
      void qc.invalidateQueries({ queryKey: ['services'] });
      showAppToast({ type: 'success', message: v.doctorId ? `Share set on ${r.updated} lab test(s)` : `Share taken off ${r.updated} lab test(s)` });
    },
    onError: (e) => showAppToast({ type: 'error', message: errorMessage(e) }),
  });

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
              {splitXray ? 'Laboratory' : 'Laboratory & radiology'}
            </Typography>
            <Typography variant="h4" fontWeight={900} sx={{ letterSpacing: '-0.02em', mt: 0.25 }}>
              Lab
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
              Tests ordered on tokens arrive here. Enter results, then print the report.
            </Typography>
          </Box>
          {tab === 'staff' && canSetup && (
            <Button variant="outlined" startIcon={<AddOutlinedIcon />} onClick={() => setStaffDlg('new')} sx={{ borderRadius: 2, fontWeight: 700 }}>
              Add Lab staff
            </Button>
          )}
          {tab === 'catalogue' && canSetup && (
            <Button variant="contained" startIcon={<LibraryAddOutlinedIcon />} onClick={() => setImporting(true)} sx={{ borderRadius: 2, fontWeight: 700 }}>
              Add common tests
            </Button>
          )}
        </Box>
        <IndentQueue kinds={splitXray ? ['lab'] : ['lab', 'radiology']} title="Ward indents (Accept adds the tests to the bill and this queue)" />

        <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ ...pill, alignSelf: 'flex-start' }}>
          <Tab value="queue" disableRipple label={`Queue${openCount ? ` (${openCount})` : ''}`} />
          <Tab value="catalogue" disableRipple label={`Test catalogue (${labTests.length})`} />
          {!isTech && <Tab value="staff" disableRipple label={`Lab staff & share (${people.length})`} />}
          {isTech && <Tab value="mine" disableRipple label="My share" />}
        </Tabs>

        {tab === 'mine' && isTech && <MyShare dept="lab" />}

        {tab === 'staff' && !isTech && (
          <Paper elevation={0} sx={{ p: 2.25, ...softCard }}>
            <Alert severity="info" sx={{ mb: 2 }}>
              The Lab person&apos;s share is worked out on every paid lab test and waits in{' '}
              {canPay ? <Link href="/doctor-payouts">Doctor Payouts</Link> : 'Doctor Payouts'} until it is paid. Refunds take it back automatically. Tests a doctor
              performs himself (ECG, Echo, ETT, USG) are set in OPD Setup → Tests &amp; services with that doctor&apos;s own share.
            </Alert>
            {people.length === 0 ? (
              <Box sx={{ py: 4, textAlign: 'center' }}>
                <Typography fontWeight={700}>No Lab staff yet</Typography>
                <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                  Add the Lab person (or the lab owner) and their share: percent or a fixed amount per test.
                </Typography>
                {canSetup && (
                  <Button variant="contained" startIcon={<AddOutlinedIcon />} onClick={() => setStaffDlg('new')}>
                    Add Lab staff
                  </Button>
                )}
              </Box>
            ) : (
              <Stack spacing={1}>
                {people.map((d) => {
                  const count = onlyLab.filter((t) => t.earningDoctorId === d._id).length;
                  const unassigned = onlyLab.filter((t) => !t.earningDoctorId).length;
                  const pr = payRows.find((r) => r._id === d._id);
                  return (
                    <Box key={d._id} sx={{ p: 1.5, display: 'flex', alignItems: 'center', gap: 2, flexWrap: 'wrap', borderRadius: 1, border: '1px solid', borderColor: 'divider', opacity: d.isActive ? 1 : 0.5 }}>
                      <DoctorAvatar src={d.avatar} name={d.name} size={36} />
                      <Box sx={{ flex: 1, minWidth: 200 }}>
                        <Typography component="div" fontWeight={700} fontSize={14}>
                          {d.name} <Chip size="small" label={d.shareOnly ? 'Lab staff' : 'Doctor'} variant="outlined" sx={{ ml: 0.5, height: 18, fontSize: 10 }} />
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          Share on {count} of {onlyLab.length} lab tests
                          {d.phone ? ` · ${d.phone}` : ''}
                          {d.shareOnly ? (d.userId ? ' · login linked (sees own share)' : ' · no login linked') : ''}
                        </Typography>
                      </Box>
                      <Box sx={{ textAlign: 'right' }}>
                        <Typography fontWeight={800} fontSize={14}>
                          {d.isOwner ? 'Owner · no share' : shareLabel(d.commission?.diagnostics)}
                        </Typography>
                        {canPay && (
                          <Typography variant="caption" color="text.secondary">
                            To pay <b style={{ color: theme.palette.success.main }}>{formatRs(pr?.payable ?? 0)}</b> · Pending {formatRs(pr?.pending ?? 0)} · Paid {formatRs(pr?.paid ?? 0)}
                          </Typography>
                        )}
                      </Box>
                      {canSetup && unassigned > 0 && (
                        <Button size="small" variant="contained" disabled={assign.isPending} onClick={() => assign.mutate({ doctorId: d._id, onlyUnassigned: true })} sx={{ borderRadius: 2, fontWeight: 700, whiteSpace: 'nowrap' }}>
                          Give share on {unassigned} lab test{unassigned > 1 ? 's' : ''}
                        </Button>
                      )}
                      {canSetup && count > 0 && (
                        <Button
                          size="small"
                          color="error"
                          disabled={assign.isPending}
                          onClick={() => window.confirm(`Take ${d.name}'s share off all ${count} lab tests?`) && assign.mutate({ doctorId: null, onlyUnassigned: false, fromDoctorId: d._id })}
                          sx={{ whiteSpace: 'nowrap' }}
                        >
                          Remove from all
                        </Button>
                      )}
                      {canPay && (
                        <Button
                          size="small"
                          variant="outlined"
                          onClick={() => setPayFor(pr ?? { _id: d._id, name: d.name, isOwner: d.isOwner, payable: 0, pending: 0, paid: 0 })}
                          sx={{ borderRadius: 2, fontWeight: 700, whiteSpace: 'nowrap' }}
                        >
                          Earnings & pay
                        </Button>
                      )}
                      {canSetup && d.shareOnly && (
                        <Tooltip title="Edit share">
                          <IconButton size="small" sx={actionBtnSx} onClick={() => setStaffDlg(d)}>
                            <EditOutlinedIcon fontSize="small" />
                          </IconButton>
                        </Tooltip>
                      )}
                    </Box>
                  );
                })}
              </Stack>
            )}
          </Paper>
        )}

        {tab === 'queue' && (
          <OrderQueue
            category={splitXray ? 'lab' : undefined}
            onOpen={setOpenId}
            onCount={setOpenCount}
            emptyHint={labTests.length === 0 ? 'Set up tests in the Test catalogue first.' : 'Tests added to a token show up here.'}
          />
        )}

        {tab === 'catalogue' && splitXray && (
          <Alert severity="info">
            X-Ray tests are on the <Link href="/xray">X-Ray page</Link> (X-Ray tests tab).
          </Alert>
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
                        {(s.reportFormat ?? (s.category === 'radiology' ? 'narrative' : 'numeric')) === 'narrative' ? 'written report' : `${s.parameters?.filter((p) => p.input !== 'heading').length ?? 0} parameter(s)`}
                        {s.specimen ? ` · ${s.specimen}` : ''}
                        {s.turnaroundHours ? ` · ${s.turnaroundHours} h` : ''}
                        {s.earningDoctorId ? ` · Share: ${nameOf(s.earningDoctorId) ?? '—'}` : ''}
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
      {staffDlg && <XrayStaffDialog dept="lab" person={staffDlg === 'new' ? null : staffDlg} onClose={() => setStaffDlg(null)} />}
      {payFor && <DoctorEarningsDialog doctor={payFor} onClose={() => setPayFor(null)} />}
    </>
  );
}
