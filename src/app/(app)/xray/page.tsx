'use client';

import AccessibilityNewOutlinedIcon from '@mui/icons-material/AccessibilityNewOutlined';
import AddOutlinedIcon from '@mui/icons-material/AddOutlined';
import ConfirmationNumberOutlinedIcon from '@mui/icons-material/ConfirmationNumberOutlined';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import { Alert, Box, Button, Chip, IconButton, Paper, Stack, Tab, Tabs, Tooltip, Typography } from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import Link from 'next/link';
import { useState } from 'react';
import { actionBtnSx } from '@/components/TableUI';
import { DoctorAvatar } from '@/components/DoctorAvatar';
import { showAppToast } from '@/components/AppToast';
import type { DoctorView, ServiceView } from '@/lib/client-types';
import { formatRs } from '@/lib/money';
import { looksLikeXray, padToken } from '@/lib/opd';
import { useSession } from '@/app/_providers/SessionContext';
import { useBusinessSettings, useDoctors, useServices } from '@/features/opd/queries';
import { IssueTokenDialog } from '@/features/opd/IssueTokenDialog';
import { printHtml, tokenReceiptHtml } from '@/features/opd/printToken';
import { IndentQueue } from '@/features/nursing/IndentQueue';
import { OrderQueue } from '@/features/lab/OrderQueue';
import { ResultDialog } from '@/features/lab/ResultDialog';
import { XrayStaffDialog, XrayTestDialog, shareLabel } from '@/features/xray/XrayDialogs';
import { MyShare } from '@/features/xray/MyShare';
import { DoctorEarningsDialog, usePayoutSummary } from '@/features/payouts/DoctorEarningsDialog';
import type { DoctorPayoutRow } from '@/features/payouts/types';

/**
 * X-Ray department: its own token counter, work queue, test list and the share
 * paid to the X-Ray person (percent or fixed per test, settled in Doctor Payouts).
 */
export default function XrayPage() {
  const theme = useTheme();
  const user = useSession();
  const canSetup = user.role === 'owner' || user.role === 'manager';
  // The X-Ray technician adds / edits X-Ray tests and sees their own share; the share rules stay with the owner / manager.
  const isTech = user.role === 'radiology_tech';
  const canEditTests = canSetup || isTech;
  const canIssue = user.modules.includes('tokens');
  const { data: business } = useBusinessSettings();
  const services = useServices(true);
  const doctors = useDoctors(true);
  const [tab, setTab] = useState<'queue' | 'tests' | 'staff' | 'mine'>('queue');
  const [openCount, setOpenCount] = useState(0);
  const [openId, setOpenId] = useState<string | null>(null);
  const [issuing, setIssuing] = useState(false);
  const [testDlg, setTestDlg] = useState<ServiceView | 'new' | null>(null);
  const [staffDlg, setStaffDlg] = useState<DoctorView | 'new' | null>(null);
  // Owner / accountant: each X-Ray person's Payable / Pending / Paid, and pay from here.
  const canPay = user.modules.includes('doctor_payouts');
  const { data: payRows = [] } = usePayoutSummary(canPay && !isTech);
  const [payFor, setPayFor] = useState<DoctorPayoutRow | null>(null);

  const tests = (services.data ?? []).filter((s) => s.category === 'radiology');
  // X-Rays entered in OPD Setup under another type: move them here instead of adding again.
  const strays = (services.data ?? []).filter((s) => s.category !== 'radiology' && looksLikeXray(s.name));
  const all = doctors.data ?? [];
  // People who can take the X-Ray share: share-only X-Ray staff, plus any doctor already earning on an X-Ray test.
  const earnerIds = new Set(tests.map((t) => t.earningDoctorId).filter(Boolean));
  const people = all.filter((d) => (d.shareOnly && d.shareDept !== 'lab') || earnerIds.has(d._id));
  const pickable = all.filter((d) => d.isActive);
  const nameOf = (id?: string) => all.find((d) => d._id === id)?.name;

  const softCard = { borderRadius: '20px', border: '1px solid', borderColor: 'divider', boxShadow: `0 4px 18px ${alpha(theme.palette.common.black, 0.04)}` } as const;
  const pill = {
    minHeight: 0,
    bgcolor: alpha(theme.palette.text.primary, 0.05),
    borderRadius: 99,
    p: '4px',
    '& .MuiTabs-indicator': { height: '100%', borderRadius: 99, bgcolor: 'background.paper', boxShadow: theme.shadows[2], zIndex: 0 },
    '& .MuiTab-root': { zIndex: 1, minHeight: 0, py: 0.85, px: 2.2, borderRadius: 99, textTransform: 'none', fontWeight: 600 },
  } as const;
  const row = { p: 1.5, display: 'flex', alignItems: 'center', gap: 2, borderRadius: 1, border: '1px solid', borderColor: 'divider' } as const;

  return (
    <>
      <Stack spacing={2.5} sx={{ pb: 2 }}>
        <Box sx={{ display: 'flex', alignItems: { sm: 'flex-end' }, flexDirection: { xs: 'column', sm: 'row' }, gap: 2, justifyContent: 'space-between' }}>
          <Box>
            <Typography variant="body2" color="text.secondary" fontWeight={600}>
              Radiology
            </Typography>
            <Typography variant="h4" fontWeight={900} sx={{ letterSpacing: '-0.02em', mt: 0.25 }}>
              X-Ray
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
              Issue an X-Ray token, take the film, write the report and print it.
            </Typography>
          </Box>
          <Stack direction="row" spacing={1}>
            {canEditTests && tab !== 'staff' && (
              <Button variant="outlined" startIcon={<AddOutlinedIcon />} onClick={() => setTestDlg('new')} sx={{ borderRadius: 2, fontWeight: 700 }}>
                Add X-Ray test
              </Button>
            )}
            {tab === 'staff' && canSetup && (
              <Button variant="outlined" startIcon={<AddOutlinedIcon />} onClick={() => setStaffDlg('new')} sx={{ borderRadius: 2, fontWeight: 700 }}>
                Add X-Ray staff
              </Button>
            )}
            {canIssue && (
              <Button variant="contained" startIcon={<ConfirmationNumberOutlinedIcon />} disabled={tests.filter((t) => t.isActive).length === 0} onClick={() => setIssuing(true)} sx={{ borderRadius: 2, fontWeight: 700 }}>
                Issue X-Ray token
              </Button>
            )}
          </Stack>
        </Box>

        <IndentQueue kinds={['radiology']} title="Ward X-Ray requests (Accept adds them to the bill and this queue)" />

        <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ ...pill, alignSelf: 'flex-start' }}>
          <Tab value="queue" disableRipple label={`Queue${openCount ? ` (${openCount})` : ''}`} />
          <Tab value="tests" disableRipple label={`X-Ray tests (${tests.length})`} />
          {!isTech && <Tab value="staff" disableRipple label={`X-Ray staff & share (${people.length})`} />}
          {isTech && <Tab value="mine" disableRipple label="My share" />}
        </Tabs>

        {tab === 'queue' && (
          <OrderQueue
            category="radiology"
            onOpen={setOpenId}
            onCount={setOpenCount}
            icon={<AccessibilityNewOutlinedIcon sx={{ fontSize: 30 }} />}
            emptyHint={tests.length === 0 ? 'Add X-Ray tests first (X-Ray tests tab).' : 'X-Ray tokens and doctors’ X-Ray orders show up here.'}
          />
        )}

        {tab === 'tests' && strays.length > 0 && canEditTests && (
          <Alert severity="warning">
            <Typography variant="body2" fontWeight={700} sx={{ mb: 0.75 }}>
              These look like X-Rays but are saved under another type in OPD Setup. Move them here (same test, no duplicate):
            </Typography>
            <Stack spacing={0.75}>
              {strays.map((x) => (
                <Stack key={x._id} direction="row" alignItems="center" spacing={1.5}>
                  <Typography variant="body2" sx={{ flex: 1 }}>
                    <b>{x.name}</b> · {x.category} · {formatRs(x.price)}
                  </Typography>
                  <Button size="small" variant="outlined" color="warning" onClick={() => setTestDlg(x)}>
                    Move to X-Ray
                  </Button>
                </Stack>
              ))}
            </Stack>
          </Alert>
        )}
        {tab === 'tests' && (
          <Paper elevation={0} sx={{ p: 2.25, ...softCard }}>
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 1.25 }}>
              Same list as OPD Setup → Tests &amp; services (type X-Ray / Radiology): a test added here or there shows in both.
            </Typography>
            {tests.length === 0 ? (
              <Box sx={{ py: 5, textAlign: 'center' }}>
                <Typography fontWeight={700}>No X-Ray tests yet</Typography>
                <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                  Add the X-Rays you do, e.g. Chest PA, KUB, Knee AP/Lateral, with their price.
                </Typography>
                {canEditTests && (
                  <Button variant="contained" startIcon={<AddOutlinedIcon />} onClick={() => setTestDlg('new')}>
                    Add X-Ray test
                  </Button>
                )}
              </Box>
            ) : (
              <Stack spacing={1}>
                {tests.map((s) => (
                  <Box key={s._id} sx={{ ...row, opacity: s.isActive ? 1 : 0.5 }}>
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                      <Typography fontWeight={700} fontSize={14}>
                        {s.name}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        {s.earningDoctorId ? `Share: ${nameOf(s.earningDoctorId) ?? '—'}` : 'No share (hospital keeps all)'}
                        {s.isActive ? '' : ' · inactive'}
                      </Typography>
                    </Box>
                    <Typography fontWeight={800}>{formatRs(s.price)}</Typography>
                    {canEditTests && (
                      <Tooltip title="Edit">
                        <IconButton size="small" sx={actionBtnSx} onClick={() => setTestDlg(s)}>
                          <EditOutlinedIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                    )}
                  </Box>
                ))}
              </Stack>
            )}
          </Paper>
        )}

        {tab === 'mine' && isTech && <MyShare />}

        {tab === 'staff' && !isTech && (
          <Paper elevation={0} sx={{ p: 2.25, ...softCard }}>
            <Alert severity="info" sx={{ mb: 2 }}>
              The share is worked out on every paid X-Ray test and waits in{' '}
              {user.modules.includes('doctor_payouts') ? <Link href="/doctor-payouts">Doctor Payouts</Link> : 'Doctor Payouts'} until it is paid. Refunds take it back
              automatically.
            </Alert>
            {people.length === 0 ? (
              <Box sx={{ py: 4, textAlign: 'center' }}>
                <Typography fontWeight={700}>No X-Ray staff yet</Typography>
                <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                  Add the X-Ray operator (or department) and their share: percent or a fixed amount per test.
                </Typography>
                {canSetup && (
                  <Button variant="contained" startIcon={<AddOutlinedIcon />} onClick={() => setStaffDlg('new')}>
                    Add X-Ray staff
                  </Button>
                )}
              </Box>
            ) : (
              <Stack spacing={1}>
                {people.map((d) => {
                  const count = tests.filter((t) => t.earningDoctorId === d._id).length;
                  return (
                    <Box key={d._id} sx={{ ...row, opacity: d.isActive ? 1 : 0.5 }}>
                      <DoctorAvatar src={d.avatar} name={d.name} size={36} />
                      <Box sx={{ flex: 1, minWidth: 0 }}>
                        <Typography component="div" fontWeight={700} fontSize={14}>
                          {d.name} <Chip size="small" label={d.shareOnly ? 'X-Ray staff' : 'Doctor'} variant="outlined" sx={{ ml: 0.5, height: 18, fontSize: 10 }} />
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          {count ? `${count} X-Ray test${count > 1 ? 's' : ''}` : 'No X-Ray test assigned yet'}
                          {d.phone ? ` · ${d.phone}` : ''}
                          {d.shareOnly ? (d.userId ? ' · login linked (sees own share)' : ' · no login linked: link one on the Users page') : ''}
                        </Typography>
                      </Box>
                      <Box sx={{ textAlign: 'right' }}>
                        <Typography fontWeight={800} fontSize={14}>
                          {d.isOwner ? 'Owner · no share' : shareLabel(d.commission?.diagnostics)}
                        </Typography>
                        {canPay && (() => {
                          const pr = payRows.find((r) => r._id === d._id);
                          return (
                            <Typography variant="caption" color="text.secondary">
                              To pay <b style={{ color: theme.palette.success.main }}>{formatRs(pr?.payable ?? 0)}</b> · Pending {formatRs(pr?.pending ?? 0)} · Paid {formatRs(pr?.paid ?? 0)}
                            </Typography>
                          );
                        })()}
                      </Box>
                      {canPay && (
                        <Button
                          size="small"
                          variant="outlined"
                          onClick={() => setPayFor(payRows.find((r) => r._id === d._id) ?? { _id: d._id, name: d.name, isOwner: d.isOwner, payable: 0, pending: 0, paid: 0 })}
                          sx={{ borderRadius: 2, fontWeight: 700, whiteSpace: 'nowrap' }}
                        >
                          Earnings & pay
                        </Button>
                      )}
                      {canSetup &&
                        (d.shareOnly ? (
                          <Tooltip title="Edit share">
                            <IconButton size="small" sx={actionBtnSx} onClick={() => setStaffDlg(d)}>
                              <EditOutlinedIcon fontSize="small" />
                            </IconButton>
                          </Tooltip>
                        ) : (
                          <Tooltip title="Doctors' shares are set in OPD Setup → Doctors (Diagnostics)">
                            <IconButton size="small" sx={actionBtnSx} component={Link} href="/opd-setup">
                              <EditOutlinedIcon fontSize="small" />
                            </IconButton>
                          </Tooltip>
                        ))}
                    </Box>
                  );
                })}
              </Stack>
            )}
          </Paper>
        )}
      </Stack>

      {openId && <ResultDialog orderId={openId} onClose={() => setOpenId(null)} />}
      {payFor && <DoctorEarningsDialog doctor={payFor} onClose={() => setPayFor(null)} />}
      {testDlg && <XrayTestDialog service={testDlg === 'new' ? null : testDlg} allServices={services.data ?? []} people={pickable} canSetShare={canSetup} onClose={() => setTestDlg(null)} />}
      {staffDlg && <XrayStaffDialog person={staffDlg === 'new' ? null : staffDlg} onClose={() => setStaffDlg(null)} />}
      {issuing && (
        <IssueTokenDialog
          initialType="xray"
          onClose={() => setIssuing(false)}
          onIssued={(t) => {
            setIssuing(false);
            showAppToast({ type: 'success', message: `X-Ray token #${padToken(t.tokenNumber)} issued` });
            if (business) printHtml(tokenReceiptHtml(t, business, user.name));
          }}
        />
      )}
    </>
  );
}
