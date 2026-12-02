'use client';

import AddOutlinedIcon from '@mui/icons-material/AddOutlined';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import PrintOutlinedIcon from '@mui/icons-material/PrintOutlined';
import WhatsAppIcon from '@mui/icons-material/WhatsApp';
import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  IconButton,
  MenuItem,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { FormDialogTitle, SubmitButton, dialogActionsSx, dialogCancelBtnSx, dialogContentSx, dialogPaperProps } from '@/components/DialogUI';
import { showAppToast } from '@/components/AppToast';
import { printHtml } from '@/features/opd/printToken';
import { BUSINESS_TYPE_LABEL, type BusinessType } from '@/lib/access';
import { api, errorMessage } from '@/lib/api-client';
import { formatRs, PAYMENT_METHOD_LABEL, type PaymentMethod } from '@/lib/money';
import { BILLING_DURATIONS, DURATION_LABEL, periodLines, type BillingDuration } from '@/lib/subscription';
import { formatPkDateTime, pkDate } from '@/lib/tz';
import { PhoneField } from '@/components/PkFields';

interface Sub {
  plan: 'trial' | 'premium';
  billingDuration: BillingDuration;
  billingAmount?: number;
  standardAmount?: number;
  monthlyDiscount?: number;
  customAmount?: number;
  addOns?: { label: string; monthly: number }[];
  startDate?: string;
  endDate?: string;
  outstandingBalance?: number;
  pendingInvoice?: string;
  setupPrice?: number;
  setupAdvance?: number;
}
interface TenantRow {
  _id: string;
  name: string;
  slug: string;
  type: BusinessType;
  phone?: string;
  isActive: boolean;
  subscription?: Sub;
  users: number;
}
interface Invoice {
  _id: string;
  invoiceNumber: string;
  billingDuration?: string;
  lines: { label: string; amount: number }[];
  periodAmount: number;
  previousBalance: number;
  totalDue: number;
  payBy?: string;
  periodFrom?: string;
  periodTo?: string;
  status: 'due' | 'paid' | 'partially_paid' | 'cancelled';
  paidAmount: number;
  method?: string;
  paidAt?: string;
  createdAt: string;
}
interface Detail {
  tenant: TenantRow & { address?: string; subscription: Sub };
  invoices: Invoice[];
  entries: { _id: string; kind: 'charge' | 'payment'; amount: number; invoiceNumber?: string; method?: string; note?: string; byName?: string; createdAt: string }[];
  owners: { name: string; email: string; lastLoginAt?: string }[];
}

const dateOnly = (d?: string) => (d ? pkDate(new Date(d)) : '—');
const daysLeft = (d?: string) => (d ? Math.ceil((+new Date(d) - Date.now()) / 86400000) : null);
function esc(s: unknown): string {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

/** Two-step invoice print (A4): DUE first, then the same number PAID / PARTIALLY PAID. */
function invoiceHtml(inv: Invoice, t: Detail['tenant']): string {
  const stamp = inv.status === 'due' ? 'DUE' : inv.status === 'paid' ? 'PAID' : inv.status === 'partially_paid' ? 'PARTIALLY PAID' : 'CANCELLED';
  const rows = inv.lines.map((l) => `<tr><td>${esc(l.label)}</td><td class="r">${formatRs(l.amount)}</td></tr>`).join('');
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(inv.invoiceNumber)}</title>
<style>
  @page { size: A4; margin: 16mm; } * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  html, body { background: #fff; color: #000; margin: 0; } body { font: 13px/1.5 Arial, sans-serif; }
  h1 { margin: 0; font-size: 22px; } table { width: 100%; border-collapse: collapse; } td, th { padding: 2mm 1mm; border-bottom: 1px solid #ddd; text-align: left; }
  .r { text-align: right; } .tot td { font-weight: 700; font-size: 15px; border-bottom: 2px solid #000; } .stamp { display: inline-block; border: 3px solid #000; padding: 2mm 5mm; font-weight: 800; letter-spacing: 2px; }
  .sm { font-size: 11px; color: #333; }
</style></head><body>
  <table><tr><td style="border:0"><h1>Carefellow</h1><div class="sm">Codegater · carefellow.pk</div></td><td class="r" style="border:0"><div class="stamp">${stamp}</div><div><b>${esc(inv.invoiceNumber)}</b></div><div class="sm">Issued ${esc(dateOnly(inv.createdAt))}</div></td></tr></table>
  <br><div><b>Bill to:</b> ${esc(t.name)} (${esc(BUSINESS_TYPE_LABEL[t.type])})<br><span class="sm">${esc(t.address)} ${esc(t.phone)}</span></div><br>
  <table><thead><tr><th>Description</th><th class="r">Amount</th></tr></thead><tbody>${rows}
  <tr><td>Subscription period ${esc(dateOnly(inv.periodFrom))} → ${esc(dateOnly(inv.periodTo))}</td><td class="r">${formatRs(inv.periodAmount)}</td></tr>
  ${inv.previousBalance ? `<tr><td>Previous balance</td><td class="r">${formatRs(inv.previousBalance)}</td></tr>` : ''}
  <tr class="tot"><td>Total due</td><td class="r">${formatRs(inv.totalDue)}</td></tr>
  ${inv.status !== 'due' ? `<tr><td>Paid ${esc(dateOnly(inv.paidAt))} (${esc(PAYMENT_METHOD_LABEL[inv.method as PaymentMethod] ?? inv.method)})</td><td class="r">${formatRs(inv.paidAmount)}</td></tr><tr class="tot"><td>Balance</td><td class="r">${formatRs(inv.totalDue - inv.paidAmount)}</td></tr>` : ''}
  </tbody></table>
  ${inv.status === 'due' ? `<p><b>Please pay by ${esc(inv.payBy)}.</b> Bank transfer, Easypaisa or JazzCash to Codegater; send the receipt on WhatsApp with the invoice number.</p>` : '<p>Thank you.</p>'}
</body></html>`;
}

function whatsappLink(inv: Invoice, t: Detail['tenant']): string | null {
  const digits = (t.phone ?? '').replace(/\D/g, '');
  if (digits.length < 10) return null;
  const phone = digits.startsWith('0') ? `92${digits.slice(1)}` : digits;
  const text = `Carefellow invoice ${inv.invoiceNumber} for ${t.name}: ${formatRs(inv.totalDue)} ${inv.status === 'due' ? `due by ${inv.payBy}` : `(${inv.status.replace('_', ' ')})`}. Thank you.`;
  return `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
}

/* ── New tenant ──────────────────────────────────────────── */

function NewTenantDialog({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ name: '', slug: '', type: 'hospital', phone: '', address: '', ownerName: '', ownerEmail: '', ownerPassword: '', plan: 'trial', trialDays: '14' });
  const set = (k: keyof typeof f, v: string) => setF((x) => ({ ...x, [k]: v }));
  const save = useMutation({
    mutationFn: () => api('/api/admin/tenants', { body: { ...f, trialDays: Number(f.trialDays || 0), phone: f.phone || undefined, address: f.address || undefined } }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['admin-tenants'] });
      showAppToast({ type: 'success', message: 'Tenant created' });
      onClose();
    },
  });
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm" PaperProps={dialogPaperProps}>
      <FormDialogTitle title="New tenant" subtitle="Type can't be changed later. The owner changes the password after first login." />
      <DialogContent sx={dialogContentSx}>
        <Stack spacing={2} sx={{ pt: 0.5 }}>
          {save.isError && <Alert severity="error">{errorMessage(save.error)}</Alert>}
          <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' } }}>
            <TextField
              label="Name"
              autoFocus
              value={f.name}
              onChange={(e) =>
                setF((x) => ({ ...x, name: e.target.value, slug: x.slug && x.slug !== slugify(x.name) ? x.slug : slugify(e.target.value) }))
              }
            />
            <TextField label="Slug" value={f.slug} onChange={(e) => set('slug', e.target.value)} />
            <TextField select label="Type" value={f.type} onChange={(e) => set('type', e.target.value)}>
              {Object.entries(BUSINESS_TYPE_LABEL).map(([k, v]) => (
                <MenuItem key={k} value={k}>
                  {v}
                </MenuItem>
              ))}
            </TextField>
            <PhoneField label="Mobile (WhatsApp)" value={f.phone} onChange={(v) => set('phone', v)} />
            <TextField label="Address" value={f.address} onChange={(e) => set('address', e.target.value)} sx={{ gridColumn: { sm: '1 / -1' } }} />
            <TextField label="Owner name" value={f.ownerName} onChange={(e) => set('ownerName', e.target.value)} />
            <TextField label="Owner email (login)" value={f.ownerEmail} onChange={(e) => set('ownerEmail', e.target.value)} />
            <TextField label="First password (8+)" type="password" value={f.ownerPassword} onChange={(e) => set('ownerPassword', e.target.value)} autoComplete="new-password" />
            <Stack direction="row" spacing={1}>
              <TextField select label="Plan" value={f.plan} onChange={(e) => set('plan', e.target.value)} sx={{ flex: 1 }}>
                <MenuItem value="trial">Trial</MenuItem>
                <MenuItem value="premium">Premium</MenuItem>
              </TextField>
              {f.plan === 'trial' && <TextField label="Trial days" type="number" value={f.trialDays} onChange={(e) => set('trialDays', e.target.value)} sx={{ width: 110 }} />}
            </Stack>
          </Box>
        </Stack>
      </DialogContent>
      <DialogActions sx={dialogActionsSx}>
        <Button onClick={onClose} sx={dialogCancelBtnSx}>
          Cancel
        </Button>
        <SubmitButton loading={save.isPending} disabled={f.name.length < 2 || !f.slug || !f.ownerEmail || f.ownerPassword.length < 8} onClick={() => save.mutate()}>
          Create
        </SubmitButton>
      </DialogActions>
    </Dialog>
  );
}

function slugify(s: string) {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

/* ── Tenant detail ───────────────────────────────────────── */

function TenantDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const qc = useQueryClient();
  const { data, isLoading, isError, error } = useQuery({ queryKey: ['admin-tenant', id], queryFn: () => api<Detail>(`/api/admin/tenants/${id}`) });
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['admin-tenant', id] });
    void qc.invalidateQueries({ queryKey: ['admin-tenants'] });
  };
  const [plan, setPlan] = useState<null | {
    plan: string;
    billingDuration: BillingDuration;
    standardAmount: string;
    monthlyDiscount: string;
    customAmount: string;
    addOns: { label: string; monthly: string }[];
    endDate: string;
    setupPrice: string;
    setupAdvance: string;
  }>(null);
  const [pay, setPay] = useState<{ amount: string; method: string; note: string } | null>(null);
  const [reason, setReason] = useState('');
  const t = data?.tenant;
  const s = t?.subscription;
  const openPlan = () =>
    s &&
    setPlan({
      plan: s.plan,
      billingDuration: s.billingDuration ?? 'monthly',
      standardAmount: String(s.standardAmount ?? 0),
      monthlyDiscount: String(s.monthlyDiscount ?? 0),
      customAmount: String(s.customAmount ?? 0),
      addOns: (s.addOns ?? []).map((a) => ({ label: a.label, monthly: String(a.monthly) })),
      endDate: s.endDate ? pkDate(new Date(s.endDate)) : '',
      setupPrice: String(s.setupPrice ?? 0),
      setupAdvance: String(s.setupAdvance ?? 0),
    });
  const preview = plan
    ? periodLines({
        standardAmount: Number(plan.standardAmount || 0),
        monthlyDiscount: Number(plan.monthlyDiscount || 0),
        customAmount: Number(plan.customAmount || 0),
        addOns: plan.addOns.map((a) => ({ label: a.label, monthly: Number(a.monthly || 0) })),
        billingDuration: plan.billingDuration,
      })
    : null;
  const savePlan = useMutation({
    mutationFn: () =>
      api(`/api/admin/tenants/${id}`, {
        method: 'PATCH',
        body: {
          subscription: {
            ...plan!,
            standardAmount: Number(plan!.standardAmount || 0),
            monthlyDiscount: Number(plan!.monthlyDiscount || 0),
            customAmount: Number(plan!.customAmount || 0),
            setupPrice: Number(plan!.setupPrice || 0),
            setupAdvance: Number(plan!.setupAdvance || 0),
            addOns: plan!.addOns.filter((a) => a.label.trim()).map((a) => ({ label: a.label, monthly: Number(a.monthly || 0) })),
            endDate: plan!.endDate || undefined,
          },
        },
      }),
    onSuccess: () => (setPlan(null), refresh(), showAppToast({ type: 'success', message: 'Plan saved' })),
  });
  const toggle = useMutation({
    mutationFn: () => api(`/api/admin/tenants/${id}`, { method: 'PATCH', body: { isActive: !t!.isActive, reason: reason || undefined } }),
    onSuccess: () => (setReason(''), refresh()),
  });
  const invoice = useMutation({
    mutationFn: () => api<Invoice>(`/api/admin/tenants/${id}/invoice`, { body: {} }),
    onSuccess: (inv) => {
      refresh();
      printHtml(invoiceHtml(inv, t!));
    },
  });
  const renew = useMutation({
    mutationFn: () => api<Invoice>(`/api/admin/tenants/${id}/renew`, { body: { amount: Number(pay!.amount || 0), method: pay!.method, note: pay!.note || undefined } }),
    onSuccess: (inv) => {
      setPay(null);
      refresh();
      showAppToast({ type: 'success', message: `${inv.invoiceNumber} ${inv.status.replace('_', ' ')}` });
      printHtml(invoiceHtml(inv, t!));
    },
  });
  const imp = useMutation({
    mutationFn: () => api<{ redirect: string }>(`/api/admin/tenants/${id}/impersonate`, { body: { reason } }),
    onSuccess: (r) => window.location.assign(r.redirect),
  });
  const err = error ?? savePlan.error ?? toggle.error ?? invoice.error ?? renew.error ?? imp.error;
  const left = daysLeft(s?.endDate);
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="md" PaperProps={dialogPaperProps}>
      <FormDialogTitle
        title={t ? `${t.name}` : 'Tenant'}
        subtitle={t ? `${BUSINESS_TYPE_LABEL[t.type]} · ${t.slug} · owner ${data?.owners.map((o) => o.email).join(', ') || '—'}` : undefined}
      />
      <DialogContent sx={dialogContentSx}>
        {isLoading && <Typography sx={{ py: 3 }}>Loading…</Typography>}
        {(isError || err) && <Alert severity="error" sx={{ mb: 2 }}>{errorMessage(err)}</Alert>}
        {t && s && (
          <Stack spacing={2.5}>
            <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: { xs: '1fr 1fr', sm: 'repeat(4, 1fr)' } }}>
              {[
                ['Plan', `${s.plan === 'premium' ? 'Premium' : 'Trial'} · ${DURATION_LABEL[s.billingDuration ?? 'monthly']}`],
                ['Per period', formatRs(s.billingAmount ?? 0)],
                ['Paid until', `${dateOnly(s.endDate)}${left !== null ? ` (${left}d)` : ''}`],
                ['Outstanding', formatRs(s.outstandingBalance ?? 0)],
              ].map(([l, v]) => (
                <Paper key={l} elevation={0} sx={{ p: 1.5, borderRadius: '14px', border: '1px solid', borderColor: 'divider' }}>
                  <Typography variant="caption" color="text.secondary" fontWeight={700}>
                    {l}
                  </Typography>
                  <Typography fontWeight={800}>{v}</Typography>
                </Paper>
              ))}
            </Box>

            {plan ? (
              <Paper elevation={0} sx={{ p: 2, borderRadius: '16px', border: '1px solid', borderColor: 'primary.main' }}>
                <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: { xs: '1fr', sm: 'repeat(3, 1fr)' } }}>
                  <TextField select size="small" label="Plan" value={plan.plan} onChange={(e) => setPlan({ ...plan, plan: e.target.value })}>
                    <MenuItem value="trial">Trial</MenuItem>
                    <MenuItem value="premium">Premium</MenuItem>
                  </TextField>
                  <TextField select size="small" label="Billing" value={plan.billingDuration} onChange={(e) => setPlan({ ...plan, billingDuration: e.target.value as BillingDuration })}>
                    {BILLING_DURATIONS.map((d) => (
                      <MenuItem key={d} value={d}>
                        {DURATION_LABEL[d]}
                      </MenuItem>
                    ))}
                  </TextField>
                  <TextField size="small" type="date" label="Paid until" value={plan.endDate} onChange={(e) => setPlan({ ...plan, endDate: e.target.value })} slotProps={{ inputLabel: { shrink: true } }} />
                  <TextField size="small" type="number" label="Monthly price" value={plan.standardAmount} onChange={(e) => setPlan({ ...plan, standardAmount: e.target.value })} />
                  <TextField size="small" type="number" label="Monthly discount" value={plan.monthlyDiscount} onChange={(e) => setPlan({ ...plan, monthlyDiscount: e.target.value })} />
                  <TextField size="small" type="number" label="Custom period amount (wins)" value={plan.customAmount} onChange={(e) => setPlan({ ...plan, customAmount: e.target.value })} />
                  <TextField size="small" type="number" label="Setup contract price" value={plan.setupPrice} onChange={(e) => setPlan({ ...plan, setupPrice: e.target.value })} />
                  <TextField size="small" type="number" label="Setup advance paid" value={plan.setupAdvance} onChange={(e) => setPlan({ ...plan, setupAdvance: e.target.value })} />
                </Box>
                <Typography variant="caption" color="text.secondary" fontWeight={700} sx={{ display: 'block', mt: 2 }}>
                  Add-ons (monthly)
                </Typography>
                <Stack spacing={1} sx={{ mt: 1 }}>
                  {plan.addOns.map((a, i) => (
                    <Stack key={i} direction="row" spacing={1}>
                      <TextField size="small" label="Add-on" value={a.label} onChange={(e) => setPlan({ ...plan, addOns: plan.addOns.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)) })} sx={{ flex: 1 }} />
                      <TextField size="small" type="number" label="Rs / month" value={a.monthly} onChange={(e) => setPlan({ ...plan, addOns: plan.addOns.map((x, j) => (j === i ? { ...x, monthly: e.target.value } : x)) })} sx={{ width: 140 }} />
                      <IconButton onClick={() => setPlan({ ...plan, addOns: plan.addOns.filter((_, j) => j !== i) })}>
                        <DeleteOutlineIcon fontSize="small" />
                      </IconButton>
                    </Stack>
                  ))}
                  <Button size="small" startIcon={<AddOutlinedIcon />} onClick={() => setPlan({ ...plan, addOns: [...plan.addOns, { label: '', monthly: '' }] })} sx={{ alignSelf: 'flex-start' }}>
                    Add-on
                  </Button>
                </Stack>
                {preview && (
                  <Box sx={{ mt: 1.5 }}>
                    {preview.lines.map((l) => (
                      <Stack key={l.label} direction="row" justifyContent="space-between">
                        <Typography variant="body2">{l.label}</Typography>
                        <Typography variant="body2">{formatRs(l.amount)}</Typography>
                      </Stack>
                    ))}
                    <Stack direction="row" justifyContent="space-between">
                      <Typography fontWeight={800}>Per period</Typography>
                      <Typography fontWeight={900}>{formatRs(preview.total)}</Typography>
                    </Stack>
                  </Box>
                )}
                <Stack direction="row" spacing={1} justifyContent="flex-end" sx={{ mt: 2 }}>
                  <Button onClick={() => setPlan(null)}>Cancel</Button>
                  <Button variant="contained" disabled={savePlan.isPending} onClick={() => savePlan.mutate()}>
                    Save plan
                  </Button>
                </Stack>
              </Paper>
            ) : pay ? (
              <Paper elevation={0} sx={{ p: 2, borderRadius: '16px', border: '1px solid', borderColor: 'primary.main' }}>
                <Typography variant="body2" sx={{ mb: 1.5 }}>
                  Renews for one period ({DURATION_LABEL[s.billingDuration ?? 'monthly']}, {formatRs(s.billingAmount ?? 0)}) plus outstanding {formatRs(s.outstandingBalance ?? 0)}. Unpaid part stays as balance.
                  {s.pendingInvoice ? ` Uses invoice ${s.pendingInvoice}.` : ' A new invoice number is made.'}
                </Typography>
                <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr 2fr' } }}>
                  <TextField size="small" type="number" label="Amount received" value={pay.amount} onChange={(e) => setPay({ ...pay, amount: e.target.value })} />
                  <TextField select size="small" label="Method" value={pay.method} onChange={(e) => setPay({ ...pay, method: e.target.value })}>
                    {(['bank', 'easypaisa', 'jazzcash', 'cash', 'cheque'] as const).map((m) => (
                      <MenuItem key={m} value={m}>
                        {PAYMENT_METHOD_LABEL[m]}
                      </MenuItem>
                    ))}
                  </TextField>
                  <TextField size="small" label="Note / transaction no." value={pay.note} onChange={(e) => setPay({ ...pay, note: e.target.value })} />
                </Box>
                <Stack direction="row" spacing={1} justifyContent="flex-end" sx={{ mt: 2 }}>
                  <Button onClick={() => setPay(null)}>Cancel</Button>
                  <Button variant="contained" disabled={renew.isPending} onClick={() => renew.mutate()}>
                    Renew & print
                  </Button>
                </Stack>
              </Paper>
            ) : (
              <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                <Button variant="outlined" onClick={openPlan}>
                  Plan & pricing
                </Button>
                <Button variant="outlined" disabled={invoice.isPending} onClick={() => invoice.mutate()}>
                  {s.pendingInvoice ? `Reprint ${s.pendingInvoice}` : 'Send invoice'}
                </Button>
                <Button variant="contained" onClick={() => setPay({ amount: String((s.billingAmount ?? 0) + (s.outstandingBalance ?? 0)), method: 'bank', note: '' })}>
                  Renew / record payment
                </Button>
              </Stack>
            )}

            <Box>
              <Typography fontWeight={800} sx={{ mb: 1 }}>
                Invoices
              </Typography>
              {data.invoices.length === 0 ? (
                <Typography variant="body2" color="text.secondary">
                  None yet.
                </Typography>
              ) : (
                <Table size="small">
                  <TableBody>
                    {data.invoices.map((inv) => {
                      const wa = whatsappLink(inv, t);
                      return (
                        <TableRow key={inv._id}>
                          <TableCell sx={{ fontWeight: 800 }}>{inv.invoiceNumber}</TableCell>
                          <TableCell>{dateOnly(inv.createdAt)}</TableCell>
                          <TableCell>
                            {dateOnly(inv.periodFrom)} → {dateOnly(inv.periodTo)}
                          </TableCell>
                          <TableCell align="right">{formatRs(inv.totalDue)}</TableCell>
                          <TableCell>
                            <Chip size="small" label={inv.status.replace('_', ' ')} color={inv.status === 'paid' ? 'success' : inv.status === 'due' ? 'warning' : 'info'} sx={{ textTransform: 'capitalize' }} />
                          </TableCell>
                          <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                            <Tooltip title="Print / PDF">
                              <IconButton size="small" onClick={() => printHtml(invoiceHtml(inv, t))}>
                                <PrintOutlinedIcon fontSize="small" />
                              </IconButton>
                            </Tooltip>
                            {wa && (
                              <Tooltip title="WhatsApp">
                                <IconButton size="small" component="a" href={wa} target="_blank" rel="noopener noreferrer">
                                  <WhatsAppIcon fontSize="small" />
                                </IconButton>
                              </Tooltip>
                            )}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              )}
            </Box>

            <Box>
              <Typography fontWeight={800} sx={{ mb: 1 }}>
                Subscription ledger
              </Typography>
              {data.entries.length === 0 ? (
                <Typography variant="body2" color="text.secondary">
                  No charges or payments yet.
                </Typography>
              ) : (
                <Table size="small">
                  <TableBody>
                    {data.entries.map((e) => (
                      <TableRow key={e._id}>
                        <TableCell>{formatPkDateTime(e.createdAt)}</TableCell>
                        <TableCell sx={{ textTransform: 'capitalize' }}>{e.kind}</TableCell>
                        <TableCell>
                          {e.invoiceNumber} {e.method ? `· ${PAYMENT_METHOD_LABEL[e.method as PaymentMethod] ?? e.method}` : ''} {e.note ? `· ${e.note}` : ''}
                        </TableCell>
                        <TableCell align="right" sx={{ fontWeight: 800, color: e.kind === 'payment' ? 'success.main' : 'text.primary' }}>
                          {e.kind === 'payment' ? '−' : '+'}
                          {formatRs(e.amount)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </Box>

            <Paper elevation={0} sx={{ p: 2, borderRadius: '16px', border: '1px dashed', borderColor: 'divider' }}>
              <Typography fontWeight={800} sx={{ mb: 1 }}>
                Support actions (audited)
              </Typography>
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
                <TextField size="small" label="Reason" value={reason} onChange={(e) => setReason(e.target.value)} sx={{ flex: 1 }} />
                <Button variant="outlined" disabled={reason.trim().length < 3 || !t.isActive || imp.isPending} onClick={() => imp.mutate()}>
                  Log in as owner
                </Button>
                <Button variant="outlined" color={t.isActive ? 'error' : 'success'} disabled={(t.isActive && reason.trim().length < 3) || toggle.isPending} onClick={() => toggle.mutate()}>
                  {t.isActive ? 'Suspend' : 'Activate'}
                </Button>
              </Stack>
            </Paper>
          </Stack>
        )}
      </DialogContent>
      <DialogActions sx={dialogActionsSx}>
        <Button onClick={onClose} sx={dialogCancelBtnSx}>
          Close
        </Button>
      </DialogActions>
    </Dialog>
  );
}

/* ── Console ─────────────────────────────────────────────── */

export function AdminConsole() {
  const [creating, setCreating] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const { data = [], isLoading, isError, error } = useQuery({ queryKey: ['admin-tenants'], queryFn: () => api<TenantRow[]>('/api/admin/tenants') });
  const outstanding = data.reduce((s, t) => s + (t.subscription?.outstandingBalance ?? 0), 0);
  return (
    <Stack spacing={2}>
      <Stack direction="row" justifyContent="space-between" alignItems="flex-end">
        <Typography color="text.secondary">
          {data.length} tenants · {data.filter((t) => t.isActive).length} active · outstanding {formatRs(outstanding)}
        </Typography>
        <Button variant="contained" startIcon={<AddOutlinedIcon />} onClick={() => setCreating(true)}>
          New tenant
        </Button>
      </Stack>
      {isError && <Alert severity="error">{errorMessage(error)}</Alert>}
      <Paper elevation={0} sx={{ borderRadius: '24px', border: '1px solid', borderColor: 'divider', overflow: 'auto' }}>
        <Table>
          <TableHead>
            <TableRow>
              <TableCell>Name</TableCell>
              <TableCell>Type</TableCell>
              <TableCell>Plan</TableCell>
              <TableCell>Paid until</TableCell>
              <TableCell align="right">Outstanding</TableCell>
              <TableCell align="right">Users</TableCell>
              <TableCell>Status</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {isLoading ? (
              <TableRow>
                <TableCell colSpan={7}>Loading…</TableCell>
              </TableRow>
            ) : (
              data.map((t) => {
                const left = daysLeft(t.subscription?.endDate);
                return (
                  <TableRow key={t._id} hover sx={{ cursor: 'pointer' }} onClick={() => setOpen(t._id)}>
                    <TableCell>
                      <Typography fontWeight={800}>{t.name}</Typography>
                      <Typography variant="caption" color="text.secondary">
                        {t.slug}
                      </Typography>
                    </TableCell>
                    <TableCell>{BUSINESS_TYPE_LABEL[t.type]}</TableCell>
                    <TableCell sx={{ textTransform: 'capitalize' }}>
                      {t.subscription?.plan ?? 'trial'} · {DURATION_LABEL[t.subscription?.billingDuration ?? 'monthly']}
                    </TableCell>
                    <TableCell sx={{ color: left !== null && left < 7 ? 'error.main' : 'text.primary', whiteSpace: 'nowrap' }}>
                      {dateOnly(t.subscription?.endDate)}
                      {left !== null ? ` (${left}d)` : ''}
                    </TableCell>
                    <TableCell align="right">{formatRs(t.subscription?.outstandingBalance ?? 0)}</TableCell>
                    <TableCell align="right">{t.users}</TableCell>
                    <TableCell>
                      <Chip size="small" label={t.isActive ? 'Active' : 'Suspended'} color={t.isActive ? 'success' : 'default'} />
                      {t.subscription?.pendingInvoice && <Chip size="small" label={`${t.subscription.pendingInvoice} due`} color="warning" sx={{ ml: 0.5 }} />}
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </Paper>
      {creating && <NewTenantDialog onClose={() => setCreating(false)} />}
      {open && <TenantDialog id={open} onClose={() => setOpen(null)} />}
    </Stack>
  );
}
