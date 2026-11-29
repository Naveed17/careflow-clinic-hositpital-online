'use client';

import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  FormControlLabel,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { FormDialogTitle, SubmitButton, dialogActionsSx, dialogCancelBtnSx, dialogContentSx, dialogPaperProps } from '@/components/DialogUI';
import { useDoctors, useServices } from '@/features/opd/queries';
import { useSession } from '@/app/_providers/SessionContext';
import { api, errorMessage } from '@/lib/api-client';
import type { ServiceView } from '@/lib/client-types';
import { formatRs } from '@/lib/money';
import { pkDate } from '@/lib/tz';
import { DISCHARGE_TYPE_LABEL, type DischargeType } from '@/lib/ipd';
import { useBoard } from './AdmitDialogs';
import type { AdmissionDetailView, ChargeView } from './types';

export type ActionKind = 'visit' | 'service' | 'pharmacy' | 'other' | 'deposit' | 'returned' | 'discount' | 'transfer' | 'convert' | 'vitals' | 'ot' | 'discharge' | { refund: ChargeView };

const TITLES: Record<string, string> = {
  visit: 'Doctor visit',
  service: 'Test / service',
  pharmacy: 'Medicines',
  other: 'Other charge',
  deposit: 'Deposit',
  returned: 'Return money to patient',
  discount: 'Bill discount',
  transfer: 'Move to another bed',
  convert: 'Convert ER → IPD',
  vitals: 'Vitals',
  ot: 'Book OT',
  discharge: 'Discharge',
};

const METHODS = ['cash', 'easypaisa', 'jazzcash', 'bank', 'cheque'] as const;

function BedPicker({ value, onChange, emergency }: { value: string; onChange: (v: string) => void; emergency: boolean }) {
  const { data } = useBoard();
  const beds = (data?.wards ?? [])
    .filter((w) => w.isActive && w.isEmergency === emergency)
    .flatMap((w) => w.beds.filter((b) => b.isActive && (b.status === 'available' || b.status === 'reserved')).map((b) => ({ id: b._id, label: `${w.name} · ${b.name} (${formatRs(w.rate)}/${w.rateType === 'hourly' ? 'h' : 'day'})` })));
  return (
    <TextField select label="New bed" value={value} onChange={(e) => onChange(e.target.value)} helperText={beds.length ? ' ' : 'No free bed.'}>
      {beds.map((b) => (
        <MenuItem key={b.id} value={b.id}>
          {b.label}
        </MenuItem>
      ))}
    </TextField>
  );
}

export function AdmissionActionDialog({ kind, detail, onClose, onDone }: { kind: ActionKind; detail: AdmissionDetailView; onClose: () => void; onDone: (paymentId?: string) => void }) {
  const theme = useTheme();
  const qc = useQueryClient();
  const user = useSession();
  const { data: doctors = [] } = useDoctors();
  const { data: services = [] } = useServices();
  const board = useBoard();
  const a = detail.admission;
  const isGovt = a.payer.type === 'govt_card';
  const isEr = a.kind === 'er' && !a.admissionNumber;
  const key = typeof kind === 'string' ? kind : 'refund';

  const [f, setF] = useState<Record<string, string>>({
    doctorId: a.doctorId ?? '',
    date: pkDate(),
    amount: '',
    discount: '',
    note: '',
    method: 'cash',
    reason: '',
    bedId: '',
    roomId: '',
    name: '',
    when: '',
    duration: '60',
    bp: '',
    pulse: '',
    temp: '',
    spo2: '',
    resp: '',
    sugar: '',
    type: 'normal',
    condition: 'satisfactory',
    referredTo: '',
    diagnosis: a.diagnosis ?? '',
    procedures: detail.procedures.filter((p) => p.status === 'completed').map((p) => p.name).join(', '),
    treatment: '',
    advice: '',
    followUp: '',
    override: '',
  });
  const set = (k: string, v: string) => setF((x) => ({ ...x, [k]: v }));
  const [svc, setSvc] = useState<ServiceView | null>(null);
  const [toKhata, setToKhata] = useState(false);

  const balance = detail.bill.balance;
  // Empty = pay the full balance now (unless it goes to the khata).
  const finalPay = f.amount === '' ? (toKhata ? 0 : Math.max(0, balance)) : Math.max(0, Number(f.amount));
  const after = balance - finalPay;

  const request = (): { path: string; body: unknown } => {
    const base = `/api/admissions/${a._id}`;
    switch (key) {
      case 'visit':
        return { path: `${base}/charges`, body: { kind: 'doctor_visit', doctorId: f.doctorId, date: f.date, amount: Number(f.amount || 0) } };
      case 'service':
        return { path: `${base}/charges`, body: { kind: 'service', serviceId: svc?._id, discount: Number(f.discount || 0) } };
      case 'pharmacy':
        return { path: `${base}/charges`, body: { kind: 'pharmacy', amount: Number(f.amount || 0), discount: Number(f.discount || 0), note: f.note || undefined } };
      case 'other':
        return { path: `${base}/charges`, body: { kind: 'other', label: f.note, amount: Number(f.amount || 0) } };
      case 'deposit':
      case 'returned':
        return { path: `${base}/payments`, body: { kind: key, amount: Number(f.amount || 0), method: f.method, note: f.note || undefined } };
      case 'discount':
        return { path: `${base}/discount`, body: { amount: Number(f.amount || 0), reason: f.reason } };
      case 'refund':
        return { path: `${base}/refund`, body: { lineId: (kind as { refund: ChargeView }).refund._id, amount: Number(f.amount || 0), reason: f.reason } };
      case 'transfer':
        return { path: `${base}/transfer`, body: { bedId: f.bedId, reason: f.reason || undefined } };
      case 'convert':
        return { path: `${base}/convert`, body: { bedId: f.bedId, doctorId: f.doctorId || undefined, diagnosis: f.diagnosis || undefined } };
      case 'vitals':
        return {
          path: `${base}/vitals`,
          body: Object.fromEntries(Object.entries({ bp: f.bp, pulse: f.pulse, temp: f.temp, spo2: f.spo2, resp: f.resp, sugar: f.sugar, note: f.note }).filter(([, v]) => v !== '')),
        };
      case 'ot':
        return { path: `${base}/ot`, body: { roomId: f.roomId, surgeonId: f.doctorId, name: f.name, scheduledAt: new Date(`${f.when}:00+05:00`).toISOString(), durationMin: Number(f.duration || 60), charge: Number(f.amount || 0), notes: f.note || undefined } };
      case 'discharge':
      default:
        return {
          path: `${base}/discharge`,
          body: {
            type: f.type,
            condition: f.condition,
            referredTo: f.referredTo || undefined,
            summary: { diagnosis: f.diagnosis || undefined, procedures: f.procedures || undefined, treatment: f.treatment || undefined, advice: f.advice || undefined, followUp: f.followUp || undefined },
            finalPayment: !isGovt && finalPay > 0 ? { amount: finalPay, method: f.method } : undefined,
            balanceToKhata: toKhata,
            overrideReason: f.override || undefined,
          },
        };
    }
  };

  const save = useMutation({
    mutationFn: () => {
      const r = request();
      return api<{ payments?: { _id: string }[] }>(r.path, { body: r.body });
    },
    onSuccess: (res) => {
      void qc.invalidateQueries({ queryKey: ['admission', a._id] });
      void qc.invalidateQueries({ queryKey: ['admissions'] });
      void qc.invalidateQueries({ queryKey: ['bed-board'] });
      void qc.invalidateQueries({ queryKey: ['ot'] });
      const lastPayment = key === 'deposit' || key === 'returned' ? res?.payments?.at(-1)?._id : undefined;
      onDone(lastPayment);
    },
  });

  const otRooms = (board.data?.otRooms ?? []).filter((r) => r.isActive);
  const refundLine = typeof kind === 'object' ? kind.refund : null;
  const refundLeft = refundLine ? Math.max(0, refundLine.price - refundLine.discount - refundLine.refunds.reduce((s, r) => s + r.amount, 0)) : 0;

  const valid = (() => {
    switch (key) {
      case 'visit':
        return Boolean(f.doctorId) && Number(f.amount) >= 0 && f.amount !== '';
      case 'service':
        return Boolean(svc);
      case 'pharmacy':
        return Number(f.amount) > 0;
      case 'other':
        return f.note.trim().length >= 2 && Number(f.amount) > 0;
      case 'deposit':
        return Number(f.amount) > 0;
      case 'returned':
        return Number(f.amount) > 0 && f.note.trim().length >= 3;
      case 'discount':
        return f.amount !== '' && f.reason.trim().length >= 3;
      case 'refund':
        return Number(f.amount) > 0 && f.reason.trim().length >= 3;
      case 'transfer':
      case 'convert':
        return Boolean(f.bedId);
      case 'ot':
        return Boolean(f.roomId && f.doctorId && f.name.trim().length >= 2 && f.when && f.amount !== '');
      case 'discharge':
        return f.type !== 'referred' || f.referredTo.trim().length > 1;
      default:
        return true;
    }
  })();

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth={key === 'discharge' ? 'md' : 'xs'} PaperProps={dialogPaperProps}>
      <FormDialogTitle title={refundLine ? `Refund: ${refundLine.label}` : TITLES[key]} subtitle={`${detail.number} · ${a.patientSnapshot.name}`} />
      <DialogContent sx={dialogContentSx}>
        <Stack spacing={2} sx={{ pt: 0.5 }}>
          {save.isError && <Alert severity="error">{errorMessage(save.error)}</Alert>}

          {key === 'visit' && (
            <>
              <TextField select label="Doctor" value={f.doctorId} onChange={(e) => { set('doctorId', e.target.value); const d = doctors.find((x) => x._id === e.target.value); if (d && !f.amount) set('amount', String(d.consultationFee)); }}>
                {doctors.map((d) => (
                  <MenuItem key={d._id} value={d._id}>
                    {d.name}
                  </MenuItem>
                ))}
              </TextField>
              <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: '1fr 1fr' }}>
                <TextField label="Date" type="date" value={f.date} onChange={(e) => set('date', e.target.value)} />
                <TextField label="Amount (Rs)" type="number" value={f.amount} onChange={(e) => set('amount', e.target.value)} />
              </Box>
            </>
          )}
          {key === 'service' && (
            <>
              <Autocomplete options={services} value={svc} onChange={(_, v) => setSvc(v)} getOptionLabel={(s) => `${s.name} · ${formatRs(s.price)}`} isOptionEqualToValue={(x, y) => x._id === y._id} renderInput={(p) => <TextField {...p} label="Test / service" autoFocus helperText="Lab and X-ray tests go to the lab queue" />} />
              {!isGovt && <TextField label="Discount (Rs)" type="number" value={f.discount} onChange={(e) => set('discount', e.target.value)} />}
            </>
          )}
          {(key === 'pharmacy' || key === 'other') && (
            <>
              <TextField label={key === 'other' ? 'What for' : 'Note (optional)'} value={f.note} onChange={(e) => set('note', e.target.value)} autoFocus={key === 'other'} placeholder={key === 'pharmacy' ? 'e.g. slip #123, drips' : 'e.g. Oxygen, nebulisation'} />
              <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: '1fr 1fr' }}>
                <TextField label="Amount (Rs)" type="number" value={f.amount} onChange={(e) => set('amount', e.target.value)} autoFocus={key === 'pharmacy'} />
                {key === 'pharmacy' && !isGovt && <TextField label="Discount (Rs)" type="number" value={f.discount} onChange={(e) => set('discount', e.target.value)} />}
              </Box>
            </>
          )}
          {(key === 'deposit' || key === 'returned') && (
            <>
              <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: '1fr 1fr' }}>
                <TextField label="Amount (Rs)" type="number" autoFocus value={f.amount} onChange={(e) => set('amount', e.target.value)} />
                <TextField select label={key === 'returned' ? 'Given back by' : 'Paid by'} value={f.method} onChange={(e) => set('method', e.target.value)}>
                  {METHODS.map((m) => (
                    <MenuItem key={m} value={m}>
                      {m === 'easypaisa' ? 'Easypaisa' : m === 'jazzcash' ? 'JazzCash' : m[0].toUpperCase() + m.slice(1)}
                    </MenuItem>
                  ))}
                </TextField>
              </Box>
              <TextField label={key === 'returned' ? 'Reason (required)' : 'Note (optional)'} value={f.note} onChange={(e) => set('note', e.target.value)} />
              {key === 'returned' && (
                <Typography variant="caption" color="text.secondary">
                  Paid so far {formatRs(detail.bill.paid)}. {balance < 0 ? `Refund due ${formatRs(-balance)}.` : ''}
                </Typography>
              )}
            </>
          )}
          {key === 'discount' && (
            <>
              <TextField label="Discount on whole bill (Rs)" type="number" autoFocus value={f.amount} onChange={(e) => set('amount', e.target.value)} helperText={`Gross ${formatRs(detail.bill.gross)} · you can give up to ${user.permissions.maxDiscountPercent}%`} />
              <TextField label="Reason" value={f.reason} onChange={(e) => set('reason', e.target.value)} />
            </>
          )}
          {refundLine && (
            <>
              <TextField label={`Amount (up to ${formatRs(refundLeft)})`} type="number" autoFocus value={f.amount} onChange={(e) => set('amount', e.target.value)} />
              <TextField label="Reason" value={f.reason} onChange={(e) => set('reason', e.target.value)} />
              <Typography variant="caption" color="text.secondary">
                This lowers the bill. To hand cash back, use “Return money”.
              </Typography>
            </>
          )}
          {key === 'transfer' && (
            <>
              <BedPicker value={f.bedId} onChange={(v) => set('bedId', v)} emergency={isEr} />
              <TextField label="Reason (optional)" value={f.reason} onChange={(e) => set('reason', e.target.value)} />
              <Typography variant="caption" color="text.secondary">
                Each bed is billed at its own rate. The old bed goes to {detail.settings ? 'Available or Cleaning (setting)' : 'Available'}.
              </Typography>
            </>
          )}
          {key === 'convert' && (
            <>
              <BedPicker value={f.bedId} onChange={(v) => set('bedId', v)} emergency={false} />
              <TextField select label="Admitting doctor" value={f.doctorId} onChange={(e) => set('doctorId', e.target.value)}>
                <MenuItem value="">Keep</MenuItem>
                {doctors.map((d) => (
                  <MenuItem key={d._id} value={d._id}>
                    {d.name}
                  </MenuItem>
                ))}
              </TextField>
              <TextField label="Diagnosis" value={f.diagnosis} onChange={(e) => set('diagnosis', e.target.value)} />
              <Typography variant="caption" color="text.secondary">
                Same record and bill: gets an ADM number “via {detail.erNumber}”.
              </Typography>
            </>
          )}
          {key === 'vitals' && (
            <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: 'repeat(3, 1fr)' }}>
              {[
                ['bp', 'BP'],
                ['pulse', 'Pulse'],
                ['temp', 'Temp °F'],
                ['spo2', 'SpO₂ %'],
                ['resp', 'Resp /min'],
                ['sugar', 'Sugar'],
              ].map(([k, l]) => (
                <TextField key={k} size="small" label={l} value={f[k]} onChange={(e) => set(k, e.target.value)} />
              ))}
              <TextField size="small" label="Note" value={f.note} onChange={(e) => set('note', e.target.value)} sx={{ gridColumn: '1 / -1' }} />
            </Box>
          )}
          {key === 'ot' && (
            <>
              <TextField label="Procedure" autoFocus value={f.name} onChange={(e) => set('name', e.target.value)} placeholder="Appendectomy, C-section…" />
              <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: '1fr 1fr' }}>
                <TextField select label="OT room" value={f.roomId} onChange={(e) => set('roomId', e.target.value)} helperText={otRooms.length ? ' ' : 'Add OT rooms in Bed Board → Setup'}>
                  {otRooms.map((r) => (
                    <MenuItem key={r._id} value={r._id}>
                      {r.name}
                    </MenuItem>
                  ))}
                </TextField>
                <TextField select label="Surgeon" value={f.doctorId} onChange={(e) => set('doctorId', e.target.value)}>
                  {doctors.map((d) => (
                    <MenuItem key={d._id} value={d._id}>
                      {d.name}
                    </MenuItem>
                  ))}
                </TextField>
                <TextField label="Date & time" type="datetime-local" value={f.when} onChange={(e) => set('when', e.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
                <TextField label="Minutes" type="number" value={f.duration} onChange={(e) => set('duration', e.target.value)} />
              </Box>
              <TextField label="OT charge (Rs)" type="number" value={f.amount} onChange={(e) => set('amount', e.target.value)} helperText="Added to the bill when marked Completed" />
            </>
          )}
          {key === 'discharge' && (
            <>
              {detail.blockers.length > 0 && (
                <Alert severity="warning">
                  <b>Before discharge:</b>
                  <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>
                    {detail.blockers.map((b) => (
                      <li key={b}>{b}</li>
                    ))}
                  </ul>
                </Alert>
              )}
              <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr 1fr' } }}>
                <TextField select label="Discharge type" value={f.type} onChange={(e) => set('type', e.target.value)}>
                  {(Object.keys(DISCHARGE_TYPE_LABEL) as DischargeType[]).map((t) => (
                    <MenuItem key={t} value={t}>
                      {DISCHARGE_TYPE_LABEL[t]}
                    </MenuItem>
                  ))}
                </TextField>
                <TextField select label="Condition" value={f.condition} onChange={(e) => set('condition', e.target.value)}>
                  {['satisfactory', 'stable', 'guarded', 'critical', 'expired'].map((c) => (
                    <MenuItem key={c} value={c} sx={{ textTransform: 'capitalize' }}>
                      {c}
                    </MenuItem>
                  ))}
                </TextField>
                {f.type === 'referred' && <TextField label="Referred to" value={f.referredTo} onChange={(e) => set('referredTo', e.target.value)} />}
              </Box>
              <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' } }}>
                <TextField label="Final diagnosis" value={f.diagnosis} onChange={(e) => set('diagnosis', e.target.value)} />
                <TextField label="Procedures" value={f.procedures} onChange={(e) => set('procedures', e.target.value)} />
                <TextField label="Treatment given" multiline minRows={2} value={f.treatment} onChange={(e) => set('treatment', e.target.value)} />
                <TextField label="Advice on discharge" multiline minRows={2} value={f.advice} onChange={(e) => set('advice', e.target.value)} />
                <TextField label="Follow-up" value={f.followUp} onChange={(e) => set('followUp', e.target.value)} placeholder="After 7 days in OPD" />
              </Box>
              <Box sx={{ p: 2, borderRadius: 2, bgcolor: alpha(theme.palette.primary.main, 0.06) }}>
                <Stack direction="row" justifyContent="space-between">
                  <Typography fontWeight={700}>Net bill</Typography>
                  <Typography fontWeight={800}>{formatRs(detail.bill.net)}</Typography>
                </Stack>
                <Stack direction="row" justifyContent="space-between">
                  <Typography color="text.secondary">Paid</Typography>
                  <Typography>{formatRs(detail.bill.paid)}</Typography>
                </Stack>
                {isGovt ? (
                  <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                    {a.payer.scheme} owes {formatRs(detail.bill.schemeDue)}. Patient pays nothing.
                  </Typography>
                ) : (
                  <>
                    <Stack direction="row" justifyContent="space-between" sx={{ mb: 1.5 }}>
                      <Typography fontWeight={800} color={balance < 0 ? 'error.main' : 'warning.dark'}>
                        {balance < 0 ? 'Refund due' : 'Balance'}
                      </Typography>
                      <Typography fontWeight={900} color={balance < 0 ? 'error.main' : 'warning.dark'}>
                        {formatRs(Math.abs(balance))}
                      </Typography>
                    </Stack>
                    {balance > 0 && (
                      <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: '1fr 1fr' }}>
                        <TextField size="small" label="Final payment now (Rs)" type="number" value={f.amount} onChange={(e) => set('amount', e.target.value)} placeholder={String(balance)} />
                        <TextField size="small" select label="Paid by" value={f.method} onChange={(e) => set('method', e.target.value)}>
                          {METHODS.map((m) => (
                            <MenuItem key={m} value={m}>
                              {m}
                            </MenuItem>
                          ))}
                        </TextField>
                      </Box>
                    )}
                    {balance < 0 && (
                      <Typography variant="caption" color="error.main">
                        Close this and use “Return money” first.
                      </Typography>
                    )}
                    {after > 0 && (
                      <FormControlLabel
                        control={<Checkbox checked={toKhata} onChange={(e) => setToKhata(e.target.checked)} />}
                        label={`Put the remaining ${formatRs(after)} on the patient’s khata${detail.settings.requireFullPaymentAtDischarge ? ' (needs owner override: full payment is required)' : ''}`}
                      />
                    )}
                  </>
                )}
              </Box>
              {user.role === 'owner' && (
                <TextField
                  label="Owner override reason (only if something above blocks discharge)"
                  value={f.override}
                  onChange={(e) => set('override', e.target.value)}
                  helperText="Written to the activity log"
                />
              )}
            </>
          )}
        </Stack>
      </DialogContent>
      <DialogActions sx={dialogActionsSx}>
        <Button onClick={onClose} disabled={save.isPending} sx={dialogCancelBtnSx}>
          Cancel
        </Button>
        <SubmitButton color={key === 'discharge' || key === 'returned' || key === 'refund' ? 'error' : 'primary'} loading={save.isPending} disabled={!valid} onClick={() => save.mutate()}>
          {key === 'discharge' ? 'Discharge & print' : 'Save'}
        </SubmitButton>
      </DialogActions>
    </Dialog>
  );
}
