'use client';

import ArrowBackOutlinedIcon from '@mui/icons-material/ArrowBackOutlined';
import PrintOutlinedIcon from '@mui/icons-material/PrintOutlined';
import UndoOutlinedIcon from '@mui/icons-material/UndoOutlined';
import ReceiptOutlinedIcon from '@mui/icons-material/ReceiptOutlined';
import { Alert, Box, Button, Chip, Divider, IconButton, Menu, MenuItem, Paper, Stack, Tab, Tabs, Tooltip, Typography } from '@mui/material';
import { alpha, darken, useTheme } from '@mui/material/styles';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';
import { ListCardsSkeleton } from '@/components/LoadingUI';
import { api, errorMessage } from '@/lib/api-client';
import { formatRs, PAYMENT_METHOD_LABEL, type PaymentMethod } from '@/lib/money';
import { formatPkDateTime } from '@/lib/tz';
import { DISCHARGE_TYPE_LABEL, type DischargeType } from '@/lib/ipd';
import { useSession } from '@/app/_providers/SessionContext';
import { useBusinessSettings } from '@/features/opd/queries';
import { printHtml } from '@/features/opd/printToken';
import { labNo } from '@/features/lab/types';
import { AdmissionActionDialog, type ActionKind } from '@/features/ipd/AdmissionActions';
import { admissionSlipHtml, dischargeBillHtml, dischargeSummaryHtml, gatePassHtml, paymentReceiptHtml } from '@/features/ipd/prints';
import { TRIAGE_COLOR, type AdmissionDetailView } from '@/features/ipd/types';
import { ChartTab, DischargeTab, IndentsTab, MarTab } from '@/features/nursing/NursingTabs';
import { BookProcedureDialog } from '@/features/procedures/ProcedureDialogs';
import { PackageDialog } from '@/features/panels/PackageDialog';

const card = { p: 2.25, borderRadius: '20px', border: '1px solid', borderColor: 'divider', bgcolor: 'background.paper' } as const;
const PAY_LABEL = { advance: 'Advance', deposit: 'Deposit', final: 'Final payment', returned: 'Money returned' } as const;

function duration(from: string, to?: string): string {
  const ms = +(to ? new Date(to) : new Date()) - +new Date(from);
  const h = Math.floor(ms / 3_600_000);
  return h < 24 ? `${h}h ${Math.floor((ms % 3_600_000) / 60_000)}m` : `${Math.floor(h / 24)}d ${h % 24}h`;
}

function AdmissionInner() {
  const theme = useTheme();
  const router = useRouter();
  const params = useSearchParams();
  const { id } = useParams<{ id: string }>();
  const user = useSession();
  const { data: business } = useBusinessSettings();
  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['admission', id],
    queryFn: () => api<AdmissionDetailView>(`/api/admissions/${id}`),
    refetchInterval: 60_000,
  });
  const [action, setAction] = useState<ActionKind | null>(null);
  const [tab, setTab] = useState<'bill' | 'vitals' | 'chart' | 'mar' | 'indents' | 'lab' | 'ot' | 'discharge'>('bill');
  const [printMenu, setPrintMenu] = useState<HTMLElement | null>(null);
  const [bookOt, setBookOt] = useState(false);
  const [pkgOpen, setPkgOpen] = useState(false);
  const autoPrinted = useRef(false);

  // After admit / ER register: print the slip once.
  useEffect(() => {
    if (data && business && params.get('print') === 'slip' && !autoPrinted.current) {
      autoPrinted.current = true;
      printHtml(admissionSlipHtml(data, business));
      router.replace(`/admissions/${id}`);
    }
  }, [data, business, params, router, id]);

  if (isLoading) return <ListCardsSkeleton count={4} />;
  if (isError || !data) return <Alert severity="error">{errorMessage(error)}</Alert>;
  const a = data.admission;
  const b = data.bill;
  const open = a.status === 'admitted';
  const isEr = a.kind === 'er' && !a.admissionNumber;
  const isGovt = a.payer.type === 'govt_card';
  const stay = a.stays.at(-1);
  const doctorName = (did?: string) => data.doctors.find((d) => d._id === did)?.name;
  const print = (html: string) => business && html && printHtml(html);

  const actions: { kind: ActionKind; label: string; show: boolean }[] = [
    { kind: 'visit', label: 'Doctor visit', show: true },
    { kind: 'service', label: 'Test / service', show: true },
    { kind: 'pharmacy', label: 'Medicines', show: true },
    { kind: 'other', label: 'Other charge', show: true },
    { kind: 'deposit', label: 'Deposit', show: !isGovt },
    { kind: 'returned', label: 'Return money', show: user.permissions.canRefund && b.paid > 0 },
    { kind: 'discount', label: 'Bill discount', show: !isGovt && user.permissions.canApplyDiscount },
    { kind: 'vitals', label: 'Vitals', show: true },
    { kind: 'ot', label: 'Book OT', show: user.modules.includes('ot') || user.modules.includes('admissions') },
    { kind: 'transfer', label: 'Move bed', show: true },
    { kind: 'convert', label: 'Convert to IPD', show: isEr },
  ];

  return (
    <Stack spacing={2.5} sx={{ pb: 2 }}>
      <Button component={Link} href={isEr ? '/emergency' : '/admissions'} startIcon={<ArrowBackOutlinedIcon />} color="inherit" sx={{ alignSelf: 'flex-start' }}>
        {isEr ? 'Emergency' : 'Admissions'}
      </Button>

      {/* Header */}
      <Paper
        elevation={0}
        sx={{
          p: 3,
          borderRadius: '24px',
          color: '#fff',
          background: open
            ? `linear-gradient(160deg, ${isEr ? darken(TRIAGE_COLOR[a.triage ?? 'yellow'], 0.25) : theme.palette.primary.dark} 0%, ${darken(isEr ? TRIAGE_COLOR[a.triage ?? 'yellow'] : theme.palette.primary.main, 0.5)} 100%)`
            : `linear-gradient(160deg, ${theme.palette.grey[700]} 0%, ${theme.palette.grey[900]} 100%)`,
        }}
      >
        <Stack direction={{ xs: 'column', md: 'row' }} justifyContent="space-between" spacing={2}>
          <Box>
            <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
              <Typography sx={{ fontSize: 30, fontWeight: 900 }}>{data.number}</Typography>
              {data.erNumber && a.admissionNumber && <Chip size="small" label={`via ${data.erNumber}`} sx={{ bgcolor: alpha('#fff', 0.2), color: '#fff' }} />}
              {a.triage && isEr && <Chip size="small" label={a.triage.toUpperCase()} sx={{ bgcolor: '#fff', color: TRIAGE_COLOR[a.triage], fontWeight: 900 }} />}
              {isGovt && <Chip size="small" label={`${a.payer.scheme} · patient pays 0`} sx={{ bgcolor: alpha('#fff', 0.2), color: '#fff' }} />}
              {!open && <Chip size="small" label={`Discharged · ${DISCHARGE_TYPE_LABEL[a.discharge?.type as DischargeType] ?? ''}`} sx={{ bgcolor: '#fff', color: 'grey.800', fontWeight: 800 }} />}
            </Stack>
            <Typography fontWeight={800} fontSize={20} sx={{ mt: 0.5 }}>
              {a.patientSnapshot.name} <span style={{ opacity: 0.8, fontWeight: 500 }}>{a.patientSnapshot.guardian}</span>
            </Typography>
            <Typography sx={{ opacity: 0.85 }}>
              MR {a.patientSnapshot.mrNumber} · {[a.patientSnapshot.age, a.patientSnapshot.gender].filter(Boolean).join(' / ')} · {doctorName(a.doctorId) ?? 'No doctor'}
              {stay ? ` · ${stay.wardName} · ${stay.bedName}` : ''}
            </Typography>
            <Typography variant="body2" sx={{ opacity: 0.75, mt: 0.5 }}>
              In since {formatPkDateTime(a.admittedAt)} ({duration(a.admittedAt, a.discharge?.at)}){a.complaint ? ` · ${a.complaint}` : ''}
              {a.diagnosis ? ` · Dx: ${a.diagnosis}` : ''}
            </Typography>
          </Box>
          <Box sx={{ textAlign: { md: 'right' } }}>
            <Typography variant="caption" sx={{ opacity: 0.8, fontWeight: 800, letterSpacing: '0.08em' }}>
              {isGovt ? 'OWED BY SCHEME' : b.balance < 0 ? 'REFUND DUE' : 'BALANCE'}
            </Typography>
            <Typography sx={{ fontSize: 36, fontWeight: 900, lineHeight: 1.1 }}>{formatRs(isGovt ? b.schemeDue : Math.abs(b.balance))}</Typography>
            <Typography variant="body2" sx={{ opacity: 0.85 }}>
              Net {formatRs(b.net)} · Paid {formatRs(b.paid)}
            </Typography>
            {a.payer.type === 'panel' && (
              <Typography variant="body2" sx={{ opacity: 0.85 }}>
                {a.payer.scheme}: {formatRs(b.schemeDue)} · patient {a.payer.coPayPercent ?? 0}% = {formatRs(b.patientShare)}
              </Typography>
            )}
            <Stack direction="row" spacing={1} sx={{ mt: 1.5, justifyContent: { md: 'flex-end' } }}>
              <Button variant="outlined" startIcon={<PrintOutlinedIcon />} onClick={(e) => setPrintMenu(e.currentTarget)} sx={{ color: '#fff', borderColor: alpha('#fff', 0.5), borderRadius: 2 }}>
                Print
              </Button>
              {open && (
                <Button variant="outlined" onClick={() => setPkgOpen(true)} sx={{ color: '#fff', borderColor: alpha('#fff', 0.5), borderRadius: 2 }}>
                  {a.package?.packageId ? 'Package' : 'Add package'}
                </Button>
              )}
              {open && (
                <Button variant="contained" onClick={() => setAction('discharge')} sx={{ bgcolor: '#fff', color: 'grey.900', fontWeight: 800, borderRadius: 2, '&:hover': { bgcolor: alpha('#fff', 0.9) } }}>
                  Discharge
                </Button>
              )}
            </Stack>
          </Box>
        </Stack>
      </Paper>

      {open && data.blockers.length > 0 && (
        <Alert severity="info">
          Before discharge: {data.blockers.join(' · ')}
        </Alert>
      )}
      {a.discharge?.override?.reason && (
        <Alert severity="warning">
          Discharged by owner override ({a.discharge.override.byName}): {a.discharge.override.reason}. Blockers were: {a.discharge.override.blockers?.join('; ')}
        </Alert>
      )}

      {open && (
        <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
          {actions
            .filter((x) => x.show)
            .map((x) => (
              <Button key={x.label} variant={x.kind === 'convert' ? 'contained' : 'outlined'} size="small" onClick={() => (x.kind === 'ot' ? setBookOt(true) : setAction(x.kind))} sx={{ borderRadius: 2, fontWeight: 700 }}>
                {x.label}
              </Button>
            ))}
        </Stack>
      )}

      <Tabs
        value={tab}
        onChange={(_, v) => setTab(v)}
        variant="scrollable"
        scrollButtons="auto"
        sx={{
          alignSelf: 'flex-start',
          maxWidth: '100%',
          minHeight: 0,
          bgcolor: alpha(theme.palette.text.primary, 0.05),
          borderRadius: 99,
          p: '4px',
          '& .MuiTabs-indicator': { height: '100%', borderRadius: 99, bgcolor: 'background.paper', boxShadow: theme.shadows[2], zIndex: 0 },
          '& .MuiTab-root': { zIndex: 1, minHeight: 0, py: 0.85, px: 2.2, borderRadius: 99, textTransform: 'none', fontWeight: 600 },
        }}
      >
        <Tab value="bill" disableRipple label="Running bill" />
        <Tab value="vitals" disableRipple label={`Vitals (${a.vitals.length})`} />
        <Tab value="chart" disableRipple label="Nursing chart" />
        <Tab value="mar" disableRipple label="Medicines (MAR)" />
        <Tab value="indents" disableRipple label="Indents" />
        <Tab value="lab" disableRipple label={`Lab (${data.orders.length})`} />
        <Tab value="ot" disableRipple label={`OT (${data.procedures.length})`} />
        <Tab value="discharge" disableRipple label="Discharge papers" />
      </Tabs>

      {tab === 'chart' && <ChartTab detail={data} />}
      {tab === 'mar' && <MarTab detail={data} />}
      {tab === 'indents' && <IndentsTab detail={data} />}
      {tab === 'discharge' && <DischargeTab detail={data} />}
      {tab === 'bill' && (
        <Box sx={{ display: 'grid', gap: 2.5, gridTemplateColumns: { xs: '1fr', lg: '1.5fr 1fr' }, alignItems: 'start' }}>
          <Paper elevation={0} sx={card}>
            <Typography fontWeight={800} sx={{ mb: 1 }}>
              Charges
            </Typography>
            {a.package?.packageId && (
              <Stack direction="row" justifyContent="space-between" sx={{ py: 0.75, borderBottom: '1px solid', borderColor: 'divider' }}>
                <Box>
                  <Typography fontWeight={700} fontSize={14}>
                    Package: {a.package.name}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    includes {a.package.roomDays ?? 0} ward day(s){b.roomIncluded ? ` (${formatRs(b.roomIncluded)} of room)` : ''} and the lines marked “in package”
                  </Typography>
                </Box>
                <Typography fontWeight={800}>{formatRs(b.package)}</Typography>
              </Stack>
            )}
            {b.roomLines.map((r, i) => (
              <Stack key={`room-${i}`} direction="row" justifyContent="space-between" sx={{ py: 0.75, borderBottom: '1px solid', borderColor: 'divider' }}>
                <Box>
                  <Typography fontWeight={600} fontSize={14}>
                    Room: {r.label}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    {r.units} {r.unitName}
                    {r.units === 1 ? '' : 's'} × {formatRs(r.rate)} ({data.settings.roomChargeRule === 'calendar' ? 'calendar days' : '24-hour days'}){open ? ' · still running' : ''}
                  </Typography>
                </Box>
                <Typography fontWeight={800}>{formatRs(r.amount)}</Typography>
              </Stack>
            ))}
            {a.charges.map((c) => {
              const ref = c.refunds.reduce((s, r) => s + r.amount, 0);
              const net = Math.max(0, c.price - c.discount - ref);
              return (
                <Box key={c._id} sx={{ py: 0.75, borderBottom: '1px solid', borderColor: 'divider' }}>
                  <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1}>
                    <Box sx={{ minWidth: 0 }}>
                      <Typography fontWeight={600} fontSize={14} noWrap>
                        {c.label}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        {[c.packageId ? 'in package' : '', c.date, formatRs(c.price), c.discount ? `disc ${formatRs(c.discount)}` : '', c.status, c.payerShare === 'scheme' ? 'scheme' : '', c.addedByName].filter(Boolean).join(' · ')}
                      </Typography>
                    </Box>
                    <Stack direction="row" alignItems="center" spacing={0.5}>
                      <Box sx={{ textAlign: 'right' }}>
                        <Typography fontWeight={800} sx={c.packageId ? { textDecoration: 'line-through', opacity: 0.5 } : undefined}>
                          {formatRs(net)}
                        </Typography>
                        {ref > 0 && (
                          <Typography variant="caption" color="error.main" fontWeight={700}>
                            −{formatRs(ref)} refunded
                          </Typography>
                        )}
                      </Box>
                      {open && user.permissions.canRefund && net > 0 && (
                        <Tooltip title="Refund this line">
                          <IconButton size="small" onClick={() => setAction({ refund: c })}>
                            <UndoOutlinedIcon fontSize="small" />
                          </IconButton>
                        </Tooltip>
                      )}
                    </Stack>
                  </Stack>
                  {c.refunds.map((r) => (
                    <Typography key={r._id} variant="caption" color="text.secondary" sx={{ display: 'block', pl: 1 }}>
                      ↩ {formatRs(r.amount)} · {r.reason} · {r.byName}
                    </Typography>
                  ))}
                </Box>
              );
            })}
            <Stack spacing={0.5} sx={{ mt: 1.5 }}>
              {[
                ['Room', b.room],
                ['Doctor visits', b.visits],
                ['Tests & services', b.services],
                ['Medicines', b.medicines],
                ['OT', b.procedures],
                ['Other', b.other],
              ]
                .filter(([, v]) => (v as number) > 0)
                .map(([k, v]) => (
                  <Stack key={k as string} direction="row" justifyContent="space-between">
                    <Typography variant="body2" color="text.secondary">
                      {k}
                    </Typography>
                    <Typography variant="body2">{formatRs(v)}</Typography>
                  </Stack>
                ))}
              <Divider />
              <Stack direction="row" justifyContent="space-between">
                <Typography fontWeight={700}>Gross</Typography>
                <Typography fontWeight={700}>{formatRs(b.gross)}</Typography>
              </Stack>
              {b.billDiscount > 0 && (
                <Stack direction="row" justifyContent="space-between">
                  <Typography color="text.secondary">Bill discount{a.discount.reason ? ` (${a.discount.reason})` : ''}</Typography>
                  <Typography>−{formatRs(b.billDiscount)}</Typography>
                </Stack>
              )}
              <Stack direction="row" justifyContent="space-between">
                <Typography fontWeight={900} fontSize={18}>
                  Net bill
                </Typography>
                <Typography fontWeight={900} fontSize={18}>
                  {formatRs(b.net)}
                </Typography>
              </Stack>
            </Stack>
          </Paper>

          <Paper elevation={0} sx={card}>
            <Typography fontWeight={800} sx={{ mb: 1 }}>
              Payments
            </Typography>
            {a.payments.length === 0 && (
              <Typography variant="body2" color="text.secondary">
                {isGovt ? 'Govt card: no payment from the patient.' : 'Nothing paid yet.'}
              </Typography>
            )}
            {a.payments.map((p) => (
              <Stack key={p._id} direction="row" justifyContent="space-between" alignItems="center" sx={{ py: 0.75, borderBottom: '1px solid', borderColor: 'divider' }}>
                <Box>
                  <Typography fontWeight={600} fontSize={14}>
                    {PAY_LABEL[p.kind]} {p.receiptNumber ? `#${p.receiptNumber}` : ''}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    {PAYMENT_METHOD_LABEL[p.method as PaymentMethod] ?? p.method} · {formatPkDateTime(p.at)} · {p.byName}
                    {p.note ? ` · ${p.note}` : ''}
                  </Typography>
                </Box>
                <Stack direction="row" alignItems="center">
                  <Typography fontWeight={800} color={p.kind === 'returned' ? 'error.main' : 'text.primary'}>
                    {p.kind === 'returned' ? '−' : ''}
                    {formatRs(p.amount)}
                  </Typography>
                  <Tooltip title="Print receipt">
                    <IconButton size="small" onClick={() => business && print(paymentReceiptHtml(data, p._id, business))}>
                      <ReceiptOutlinedIcon fontSize="small" />
                    </IconButton>
                  </Tooltip>
                </Stack>
              </Stack>
            ))}
            <Stack direction="row" justifyContent="space-between" sx={{ mt: 1.5 }}>
              <Typography fontWeight={800}>Paid</Typography>
              <Typography fontWeight={800}>{formatRs(b.paid)}</Typography>
            </Stack>
            {a.discharge?.creditAmount ? (
              <Alert severity="warning" sx={{ mt: 1.5 }}>
                {formatRs(a.discharge.creditAmount)} went to the patient’s khata at discharge.
              </Alert>
            ) : null}
            {a.attendant?.name && (
              <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 2 }}>
                Attendant: {[a.attendant.name, a.attendant.relation, a.attendant.phone].filter(Boolean).join(' · ')}
              </Typography>
            )}
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>
              Beds: {a.stays.map((s) => `${s.wardName} · ${s.bedName} (${formatPkDateTime(s.from)}${s.to ? ` → ${formatPkDateTime(s.to)}` : ''})`).join(' | ')}
            </Typography>
          </Paper>
        </Box>
      )}

      {tab === 'vitals' && (
        <Paper elevation={0} sx={card}>
          {a.vitals.length === 0 ? (
            <Typography color="text.secondary">No vitals yet.</Typography>
          ) : (
            [...a.vitals].reverse().map((v) => (
              <Stack key={v._id} direction="row" spacing={2} sx={{ py: 0.75, borderBottom: '1px solid', borderColor: 'divider' }}>
                <Typography variant="body2" sx={{ width: 170 }} color="text.secondary">
                  {formatPkDateTime(v.at)}
                </Typography>
                <Typography variant="body2" fontWeight={600}>
                  {[v.bp && `BP ${v.bp}`, v.pulse && `P ${v.pulse}`, v.temp && `T ${v.temp}°F`, v.spo2 && `SpO₂ ${v.spo2}%`, v.resp && `R ${v.resp}`, v.sugar && `Sugar ${v.sugar}`].filter(Boolean).join(' · ')}
                  {v.note ? ` · ${v.note}` : ''}
                </Typography>
                <Typography variant="caption" color="text.secondary" sx={{ ml: 'auto' }}>
                  {v.byName}
                </Typography>
              </Stack>
            ))
          )}
        </Paper>
      )}

      {tab === 'lab' && (
        <Paper elevation={0} sx={card}>
          {data.orders.length === 0 ? (
            <Typography color="text.secondary">No tests ordered. Use “Test / service”.</Typography>
          ) : (
            data.orders.map((o) => (
              <Stack key={o._id} direction="row" justifyContent="space-between" sx={{ py: 0.75, borderBottom: '1px solid', borderColor: 'divider' }}>
                <Box>
                  <Typography fontWeight={700} fontSize={14}>
                    {labNo(o.labNumber)} · {o.testName}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    {o.results.filter((r) => r.value).map((r) => `${r.name} ${r.value}${r.flag ? ` (${r.flag})` : ''}`).join(' · ') || o.impression || formatPkDateTime(o.createdAt)}
                  </Typography>
                </Box>
                <Chip size="small" label={o.status} color={o.status === 'ready' ? 'success' : o.status === 'cancelled' ? 'default' : 'warning'} />
              </Stack>
            ))
          )}
        </Paper>
      )}

      {tab === 'ot' && (
        <Paper elevation={0} sx={card}>
          {data.procedures.length === 0 ? (
            <Typography color="text.secondary">No OT bookings. Use “Book OT”.</Typography>
          ) : (
            data.procedures.map((p) => (
              <Stack key={p._id} direction="row" justifyContent="space-between" sx={{ py: 0.75, borderBottom: '1px solid', borderColor: 'divider' }}>
                <Box>
                  <Typography fontWeight={700} fontSize={14}>
                    {p.name} · {p.roomName}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    {formatPkDateTime(p.scheduledAt)} · {p.surgeonName} · {formatRs(p.charge)}
                    {p.cancelReason ? ` · ${p.cancelReason}` : ''}
                  </Typography>
                </Box>
                <Chip size="small" label={p.status} color={p.status === 'completed' ? 'success' : p.status === 'cancelled' ? 'default' : 'info'} />
              </Stack>
            ))
          )}
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>
            Mark bookings Completed / Cancelled on the OT schedule. Completed adds the OT charge to this bill.
          </Typography>
        </Paper>
      )}

      <Menu anchorEl={printMenu} open={Boolean(printMenu)} onClose={() => setPrintMenu(null)}>
        <MenuItem onClick={() => { setPrintMenu(null); if (business) print(admissionSlipHtml(data, business)); }}>Admission slip</MenuItem>
        <MenuItem onClick={() => { setPrintMenu(null); if (business) print(dischargeBillHtml(data, business)); }}>{open ? 'Running bill (A4)' : 'Discharge bill (A4)'}</MenuItem>
        {!open && <MenuItem onClick={() => { setPrintMenu(null); if (business) print(dischargeSummaryHtml(data, business)); }}>Discharge summary (A4)</MenuItem>}
        {!open && a.discharge?.gatePassNumber && <MenuItem onClick={() => { setPrintMenu(null); if (business) print(gatePassHtml(data, business)); }}>Gate pass</MenuItem>}
      </Menu>

      {pkgOpen && <PackageDialog admissionId={a._id} current={a.package?.packageId ?? null} onClose={() => (setPkgOpen(false), void refetch())} />}
      {bookOt && <BookProcedureDialog target={{ admissionId: a._id }} title={`Book OT / procedure: ${a.patientSnapshot.name}`} onClose={() => (setBookOt(false), void refetch())} />}
      {action && (
        <AdmissionActionDialog
          kind={action}
          detail={data}
          onClose={() => setAction(null)}
          onDone={async (paymentId) => {
            const done = action;
            setAction(null);
            const fresh = (await refetch()).data;
            if (!fresh || !business) return;
            if (paymentId) print(paymentReceiptHtml(fresh, paymentId, business));
            if (done === 'discharge') {
              print(dischargeBillHtml(fresh, business));
              setTimeout(() => print(dischargeSummaryHtml(fresh, business)), 1500);
              if (fresh.admission.discharge?.gatePassNumber) setTimeout(() => print(gatePassHtml(fresh, business)), 3000);
            }
          }}
        />
      )}
    </Stack>
  );
}

export default function AdmissionPage() {
  return (
    <Suspense fallback={<ListCardsSkeleton count={4} />}>
      <AdmissionInner />
    </Suspense>
  );
}
