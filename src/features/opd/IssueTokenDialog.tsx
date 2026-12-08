'use client';

import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Chip,
  Collapse,
  Dialog,
  DialogActions,
  DialogContent,
  MenuItem,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useSession } from '@/app/_providers/SessionContext';
import { ListCardsSkeleton } from '@/components/LoadingUI';
import { useMemo, useState } from 'react';
import {
  FormDialogTitle,
  SubmitButton,
  dialogActionsSx,
  dialogCancelBtnSx,
  dialogContentSx,
  dialogPaperProps,
} from '@/components/DialogUI';
import { DoctorAvatar } from '@/components/DoctorAvatar';
import { PatientFields, patientFormBody, patientFormChanged, patientFormValid, patientToForm, type PatientFormState } from '@/features/patients/PatientFields';
import { api, errorMessage } from '@/lib/api-client';
import { PanelPicker, usePayers } from '@/features/panels/PanelPicker';
import type { PatientView, ServiceView, TokenView } from '@/lib/client-types';
import { formatRs, rs } from '@/lib/money';
import {
  FEE_TYPE_LABEL,
  REGION_LABEL,
  TOKEN_TYPE_LABEL,
  consultationPrice,
  isTestToken,
  regionFromCnic,
  type FeeType,
  type TokenType,
} from '@/lib/opd';
import { useBusinessSettings, useDepartments, useDoctors, useServices } from './queries';
import { CnicField } from '@/components/PkFields';
import { showAppToast } from '@/components/AppToast';
import { cnicError } from '@/lib/pk';

const RECEIVE_METHODS = [
  { value: 'cash', label: 'Cash' },
  { value: 'easypaisa', label: 'Easypaisa' },
  { value: 'jazzcash', label: 'JazzCash' },
  { value: 'credit', label: 'Khata' },
] as const;

export function IssueTokenDialog({
  initialPatient,
  initialDoctorId,
  initialType,
  title,
  onClose,
  onIssued,
}: {
  initialPatient?: PatientView | null;
  initialDoctorId?: string;
  initialType?: TokenType;
  title?: string;
  onClose: () => void;
  onIssued: (token: TokenView) => void;
}) {
  const theme = useTheme();
  const qc = useQueryClient();
  const router = useRouter();
  const user = useSession();
  const canOpenShift = user.modules.includes('cash_shifts');
  const shift = useQuery({ queryKey: ['my-shift'], queryFn: () => api<{ open: boolean; shiftNumber: number | null }>('/api/cash-shifts/mine') });
  const { data: doctors = [] } = useDoctors();
  const { data: departments = [] } = useDepartments();
  const { data: services = [] } = useServices();
  const { data: business } = useBusinessSettings();
  const settings = business?.settings ?? {};

  // Patient: an existing record (picked by name / phone search) or a new one typed in the form.
  const [patient, setPatient] = useState<PatientView | null>(initialPatient ?? null);
  const [form, setFormState] = useState<PatientFormState>(() => patientToForm(initialPatient));
  const setForm = (updater: (f: PatientFormState) => PatientFormState) =>
    setFormState((f) => {
      const next = updater(f);
      // The CNIC also decides the govt card region.
      if (next.cnic !== f.cnic) {
        const guess = regionFromCnic(next.cnic);
        if (guess) setRegion(guess);
      }
      return next;
    });
  const [type, setType] = useState<TokenType>(initialType ?? 'regular');
  const [departmentId, setDepartmentId] = useState('');
  const [doctorId, setDoctorId] = useState(initialDoctorId ?? '');
  const [feeType, setFeeType] = useState<FeeType>('full');
  const [customFee, setCustomFee] = useState('');
  const [discount, setDiscount] = useState('');
  const [picked, setPicked] = useState<ServiceView[]>([]);
  const [payer, setPayer] = useState<'cash' | 'govt_card'>('cash');
  const [region, setRegion] = useState(regionFromCnic(initialPatient?.cnic) ?? '');
  const [panelId, setPanelId] = useState('');
  const [memberNo, setMemberNo] = useState('');
  const { data: payers = [] } = usePayers();
  const panel = payers.find((p) => p._id === panelId) ?? null;
  const [referredBy, setReferredBy] = useState('');
  const [reason, setReason] = useState('');
  const [notes, setNotes] = useState('');
  const [method, setMethod] = useState<(typeof RECEIVE_METHODS)[number]['value']>('cash');
  const [received, setReceived] = useState('');
  const [more, setMore] = useState(false);

  const testOnly = isTestToken(type);
  const xray = type === 'xray';
  const visibleDoctors = departmentId ? doctors.filter((d) => d.departmentId === departmentId) : doctors;
  const doctor = doctors.find((d) => d._id === doctorId) ?? null;
  const department = departments.find((d) => d._id === (departmentId || doctor?.departmentId));
  const govtAllowed = Boolean(settings.govtCardOpd && department?.govtCard.enabled);
  const isGovt = payer === 'govt_card' && govtAllowed && !panelId;

  const consult = !testOnly && doctor ? consultationPrice(feeType, doctor.consultationFee, Number(customFee || 0)) : 0;
  const consultDiscount = isGovt ? 0 : Math.min(rs(discount || 0), consult);
  const servicesTotal = picked.reduce((s, x) => s + x.price, 0);
  const total = consult - consultDiscount + servicesTotal;
  const receivedNum = received === '' ? total : Math.min(rs(received), total);
  const toKhata = isGovt ? 0 : method === 'credit' ? total : Math.max(0, total - receivedNum);

  const onSelectPatient = (p: PatientView | null) => {
    setPatient(p);
    setFormState(patientToForm(p));
    setRegion(regionFromCnic(p?.cnic) ?? '');
  };

  const mutation = useMutation({
    mutationFn: async () => {
      // 1. Save the patient: register a new one, or update the record if the counter changed it.
      let p = patient;
      if (!p) {
        p = await api<PatientView>('/api/patients', { body: patientFormBody(form) });
        showAppToast({ type: 'success', message: `Patient added · MR ${p.mrNumber}` });
      } else if (patientFormChanged(form, p)) {
        p = await api<PatientView>(`/api/patients/${p._id}`, { method: 'PATCH', body: patientFormBody(form) });
      }
      // Keep it, so a retry after a token error does not register the patient twice.
      setPatient(p);
      setFormState(patientToForm(p));
      // 2. Issue the token.
      return api<TokenView>('/api/tokens', {
        body: {
          patientId: p._id,
          type,
          departmentId: departmentId || doctor?.departmentId || undefined,
          doctorId: testOnly ? undefined : doctorId || undefined,
          orderedByDoctorId: testOnly ? doctorId || undefined : undefined,
          feeType,
          customFee: feeType === 'custom' ? Number(customFee || 0) : undefined,
          discount: consultDiscount,
          services: picked.map((s) => ({ serviceId: s._id, discount: 0 })),
          payer: panel
            ? { type: 'panel', payerId: panel._id, memberNo: memberNo || undefined }
            : isGovt
              ? { type: 'govt_card', region: region || undefined, cnic: form.cnic.replace(/\D/g, '') || undefined }
              : { type: 'cash' },
          referredBy: referredBy || undefined,
          reason: reason || undefined,
          notes: notes || undefined,
          // Panel: the server works out the co-pay from the rate card; take it in full by the chosen method.
          payment: isGovt ? undefined : panel ? { method } : { method, amount: method === 'credit' ? undefined : receivedNum },
        },
      });
    },
    onSuccess: (token) => {
      void qc.invalidateQueries({ queryKey: ['tokens'] });
      void qc.invalidateQueries({ queryKey: ['patients'] });
      onIssued(token);
    },
  });

  const canSubmit = patientFormValid(form) && (testOnly ? picked.length > 0 : Boolean(doctorId)) && !(feeType === 'custom' && customFee === '' && !testOnly) && !(isGovt && cnicError(form.cnic, true));

  const serviceOptions = useMemo(() => services.filter((s) => (!xray || s.category === 'radiology') && !picked.some((p) => p._id === s._id)), [services, picked, xray]);

  // A token is issued only from the issuer's open cash shift: check before showing the form.
  if (shift.isLoading || !shift.data?.open) {
    return (
      <Dialog open onClose={onClose} fullWidth maxWidth="sm" PaperProps={dialogPaperProps}>
        <FormDialogTitle title={title ?? 'Issue Token'} subtitle="Checking your cash shift…" />
        <DialogContent sx={dialogContentSx}>
          {shift.isLoading ? (
            <ListCardsSkeleton count={2} />
          ) : shift.isError ? (
            <Alert severity="error">{errorMessage(shift.error)}</Alert>
          ) : (
            <Alert severity="warning">
              <Typography fontWeight={700}>Your cash shift is not open.</Typography>
              <Typography variant="body2">
                Tokens can only be issued from an open cash shift. {canOpenShift ? 'Open your shift with the opening float, then issue the token.' : 'Ask the owner to give you the Cash Shifts screen.'}
              </Typography>
            </Alert>
          )}
        </DialogContent>
        <DialogActions sx={dialogActionsSx}>
          <Button onClick={onClose} sx={dialogCancelBtnSx}>
            Close
          </Button>
          {!shift.isLoading && !shift.isError && canOpenShift && (
            <SubmitButton onClick={() => router.push('/cash-shifts')}>Open cash shift</SubmitButton>
          )}
        </DialogActions>
      </Dialog>
    );
  }

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="lg" PaperProps={dialogPaperProps}>
      <FormDialogTitle title={title ?? (xray ? 'Issue X-Ray Token' : 'Issue Token')} subtitle={xray ? 'Search or register the patient → X-Ray tests → token printed.' : 'Search or register the patient → department → doctor → fee → token printed.'} />
      <DialogContent sx={dialogContentSx}>
        {mutation.isError && <Alert severity="error" sx={{ mb: 2 }}>{errorMessage(mutation.error)}</Alert>}
        <Box sx={{ display: 'grid', gap: 3, gridTemplateColumns: { xs: '1fr', md: 'minmax(0, 1fr) minmax(0, 1fr)' }, alignItems: 'start', pt: 0.5 }}>
          {/* Left: patient (search by name / phone, or register new) */}
          <Box sx={{ p: 2, borderRadius: 2, border: '1px solid', borderColor: 'divider' }}>
            <Typography fontWeight={800} sx={{ mb: 1.5 }}>
              Patient
            </Typography>
            <PatientFields key={patient?._id ?? 'new'} form={form} setForm={setForm} selected={patient} onSelect={onSelectPatient} autoFocus={!initialPatient} compact />
          </Box>

          {/* Right: visit, fee and payment */}
          <Stack spacing={2}>
          <Typography fontWeight={800}>Visit</Typography>

          <Stack direction="row" flexWrap="wrap" gap={0.75}>
            {(Object.keys(TOKEN_TYPE_LABEL) as TokenType[]).filter((t) => t !== 'xray' || user.modules.includes('xray') || type === 'xray').map((t) => (
              <Chip
                key={t}
                label={TOKEN_TYPE_LABEL[t]}
                onClick={() => {
                  setType(t);
                  // X-Ray tokens take X-Ray tests only.
                  if (t === 'xray') setPicked((cur) => cur.filter((x) => x.category === 'radiology'));
                }}
                color={type === t ? (t === 'emergency' ? 'error' : t === 'priority' ? 'warning' : 'primary') : 'default'}
                variant={type === t ? 'filled' : 'outlined'}
                sx={{ fontWeight: 600 }}
              />
            ))}
          </Stack>

          <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: '1fr 1.4fr' } }}>
            <TextField
              select
              label="Department"
              value={departmentId}
              onChange={(e) => {
                setDepartmentId(e.target.value);
                if (doctor && e.target.value && doctor.departmentId !== e.target.value) setDoctorId('');
              }}
            >
              <MenuItem value="">All departments</MenuItem>
              {departments.map((d) => (
                <MenuItem key={d._id} value={d._id}>
                  {d.name}
                </MenuItem>
              ))}
            </TextField>
            <Autocomplete
              options={visibleDoctors}
              value={doctor}
              onChange={(_, v) => setDoctorId(v?._id ?? '')}
              getOptionLabel={(d) => d.name}
              isOptionEqualToValue={(a, b) => a._id === b._id}
              renderOption={(props, d) => {
                const { key, ...rest } = props as typeof props & { key: string };
                return (
                  <Box component="li" key={key} {...rest} sx={{ display: 'flex', alignItems: 'center', gap: 1.25 }}>
                    <DoctorAvatar src={d.avatar} name={d.name} size={30} />
                    <Typography fontSize={13.5} fontWeight={600} sx={{ flex: 1 }} noWrap>
                      {d.name}
                    </Typography>
                    {!testOnly && (
                      <Typography fontSize={13} fontWeight={700} color="text.secondary">
                        {formatRs(d.consultationFee)}
                      </Typography>
                    )}
                  </Box>
                );
              }}
              renderInput={(params) =>
                testOnly ? (
                  <TextField {...params} label="Ordered by doctor (optional)" helperText="No consultation fee; shown on the slip and lab report" />
                ) : (
                  <TextField {...params} required label="Doctor" />
                )
              }
            />
          </Box>

          {!testOnly && doctor && (
            <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: 'auto 1fr 1fr' }, alignItems: 'center' }}>
              <ToggleButtonGroup exclusive size="small" value={feeType} onChange={(_, v: FeeType | null) => v && setFeeType(v)}>
                {(Object.keys(FEE_TYPE_LABEL) as FeeType[]).map((f) => (
                  <ToggleButton key={f} value={f} sx={{ px: 1.5, fontWeight: 700 }}>
                    {FEE_TYPE_LABEL[f]}
                  </ToggleButton>
                ))}
              </ToggleButtonGroup>
              {feeType === 'custom' ? (
                <TextField size="small" required label="Fee (Rs)" type="number" value={customFee} onChange={(e) => setCustomFee(e.target.value)} />
              ) : (
                <Typography fontWeight={700}>Fee: {formatRs(consult)}</Typography>
              )}
              {!isGovt && consult > 0 && (
                <TextField size="small" label="Discount (Rs)" type="number" value={discount} onChange={(e) => setDiscount(e.target.value)} />
              )}
            </Box>
          )}

          <Autocomplete
            multiple
            options={serviceOptions}
            value={picked}
            onChange={(_, v) => setPicked(v)}
            getOptionLabel={(s) => `${s.name} · ${formatRs(s.price)}`}
            isOptionEqualToValue={(a, b) => a._id === b._id}
            renderInput={(params) => <TextField {...params} required={testOnly} label={xray ? 'X-Ray tests' : testOnly ? 'Tests / services' : 'Tests / services (optional)'} />}
          />

          {govtAllowed && (
            <Box sx={{ p: 1.5, borderRadius: 2, border: '1px solid', borderColor: 'divider' }}>
              <ToggleButtonGroup exclusive size="small" value={payer} onChange={(_, v) => v && setPayer(v)}>
                <ToggleButton value="cash" sx={{ fontWeight: 700 }}>
                  Cash patient
                </ToggleButton>
                <ToggleButton value="govt_card" sx={{ fontWeight: 700 }}>
                  {settings.govtCardSchemeName || 'Sehat Card'}
                </ToggleButton>
              </ToggleButtonGroup>
              <Collapse in={isGovt}>
                <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, mt: 1.5 }}>
                  <CnicField size="small" label="Patient CNIC" required value={form.cnic} onChange={(v) => setForm((f) => ({ ...f, cnic: v }))} />
                  <TextField size="small" select label="Region" value={region} onChange={(e) => setRegion(e.target.value)}>
                    {Object.entries(REGION_LABEL).map(([k, l]) => (
                      <MenuItem key={k} value={k}>
                        {l}
                      </MenuItem>
                    ))}
                  </TextField>
                </Box>
              </Collapse>
            </Box>
          )}

          <PanelPicker where="opd" payerId={panelId} setPayerId={setPanelId} memberNo={memberNo} setMemberNo={setMemberNo} />

          {!more ? (
            <Button size="small" onClick={() => setMore(true)} sx={{ alignSelf: 'flex-start' }}>
              + Referred by, reason, notes
            </Button>
          ) : (
            <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' } }}>
              <TextField size="small" label="Referred by" value={referredBy} onChange={(e) => setReferredBy(e.target.value)} />
              <TextField size="small" select label="Reason" value={reason} onChange={(e) => setReason(e.target.value)}>
                <MenuItem value="">None</MenuItem>
                {['Checkup', 'Follow-up', 'Urgent', 'Consultation', 'Lab Results', 'Vaccination'].map((r) => (
                  <MenuItem key={r} value={r}>
                    {r}
                  </MenuItem>
                ))}
              </TextField>
              <TextField size="small" label="Notes" value={notes} onChange={(e) => setNotes(e.target.value)} sx={{ gridColumn: '1 / -1' }} />
            </Box>
          )}

          {/* Bill summary + payment */}
          <Box sx={{ p: 2, borderRadius: 2, bgcolor: alpha(theme.palette.primary.main, 0.06) }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Typography fontWeight={700}>Total</Typography>
              <Typography fontWeight={900} fontSize={22}>
                {isGovt ? 'Rs. 0' : panel ? `≈ ${formatRs(Math.round((total * panel.coPayPercent) / 100))}` : formatRs(total)}
              </Typography>
            </Stack>
            {panel && (
              <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                Patient pays the {panel.coPayPercent}% co-pay (exact amount from {panel.name} rates on the receipt); the rest is claimed from the panel.
              </Typography>
            )}
            {isGovt ? (
              <Typography variant="caption" color="text.secondary">
                Patient pays nothing. {formatRs(total)} is claimed from {settings.govtCardSchemeName || 'the scheme'}.
              </Typography>
            ) : (
              total > 0 && (
                <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: { xs: '1fr', sm: 'auto 1fr' }, alignItems: 'center', mt: 1.5 }}>
                  <ToggleButtonGroup exclusive size="small" value={method} onChange={(_, v) => v && setMethod(v)}>
                    {RECEIVE_METHODS.map((m) => (
                      <ToggleButton key={m.value} value={m.value} sx={{ px: 1.25, fontWeight: 700 }}>
                        {m.label}
                      </ToggleButton>
                    ))}
                  </ToggleButtonGroup>
                  {method !== 'credit' && (
                    <TextField size="small" label="Received (Rs)" type="number" value={received} placeholder={String(total)} onChange={(e) => setReceived(e.target.value)} />
                  )}
                  {toKhata > 0 && (
                    <Typography variant="caption" color="warning.dark" fontWeight={700} sx={{ gridColumn: '1 / -1' }}>
                      {formatRs(toKhata)} goes to the patient’s khata.
                    </Typography>
                  )}
                </Box>
              )
            )}
          </Box>
          </Stack>
        </Box>
      </DialogContent>
      <DialogActions sx={dialogActionsSx}>
        <Button onClick={onClose} disabled={mutation.isPending} sx={dialogCancelBtnSx}>
          Cancel
        </Button>
        <SubmitButton disabled={!canSubmit} loading={mutation.isPending} onClick={() => mutation.mutate()}>
          Issue & print
        </SubmitButton>
      </DialogActions>
    </Dialog>
  );
}
