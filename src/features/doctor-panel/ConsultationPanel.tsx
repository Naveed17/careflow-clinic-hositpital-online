'use client';

import AddOutlinedIcon from '@mui/icons-material/AddOutlined';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import PrintOutlinedIcon from '@mui/icons-material/PrintOutlined';
import BookmarkAddOutlinedIcon from '@mui/icons-material/BookmarkAddOutlined';
import CheckCircleOutlinedIcon from '@mui/icons-material/CheckCircleOutlined';
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Chip,
  Divider,
  IconButton,
  MenuItem,
  Paper,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { showAppToast } from '@/components/AppToast';
import { api, errorMessage } from '@/lib/api-client';
import type { ServiceView } from '@/lib/client-types';
import { DOSAGE_PRESETS, DURATION_PRESETS, INSTRUCTION_PRESETS, urduFor } from '@/lib/rx';
import { ageLabel, padToken } from '@/lib/opd';
import { formatPkDateTime, pkDate } from '@/lib/tz';
import { useBusinessSettings, useServices } from '@/features/opd/queries';
import { printHtml } from '@/features/opd/printToken';
import { labNo } from '@/features/lab/types';
import { prescriptionHtml } from './printPrescription';
import { OtSection } from './AdviseOt';
import { emptyMedicine, type ConsultView, type MedicineForm, type RxForm, type SavedPrescription, type TemplateView } from './types';

interface MedicineOption {
  name: string;
  genericName: string;
  form: string;
  urduName: string;
}
const FORM_ABBR: Record<string, string> = { Tablet: 'Tab', Capsule: 'Cap', Syrup: 'Syp', Suspension: 'Susp', Injection: 'Inj', Drip: 'Inf', Drops: 'Drops', Cream: 'Cream', Ointment: 'Oint', Sachet: 'Sachet', Inhaler: 'Inhaler', Suppository: 'Supp' };
/** "Tab Panadol 500mg": the form prefix as doctors write it, unless the name already has one. */
function rxName(o: MedicineOption): string {
  const ab = FORM_ABBR[o.form];
  return ab && !o.name.toLowerCase().startsWith(ab.toLowerCase()) ? `${ab} ${o.name}` : o.name;
}

const str = (v: unknown) => (v === undefined || v === null ? '' : String(v));

function toForm(c: ConsultView): RxForm {
  const p = c.prescription;
  const v = p?.vitals ?? c.token.vitals ?? {};
  return {
    vitals: { bp: str(v.bp), pulse: str(v.pulse), temp: str(v.temp), weight: str(v.weight), height: str(v.height), spo2: str(v.spo2), sugar: str(v.sugar) },
    complaint: p?.complaint ?? c.token.reason ?? '',
    diagnosis: p?.diagnosis ?? '',
    notes: p?.notes ?? '',
    advice: p?.advice ?? '',
    medicines: p?.medicines.length ? p.medicines.map((m) => ({ ...emptyMedicine(), ...m }) as MedicineForm) : [emptyMedicine()],
    testIds: c.token.charges.filter((l) => l.kind === 'service' && l.serviceId).map((l) => l.serviceId!),
    followUpDate: p?.followUpDate ?? '',
    referral: p?.referral ?? '',
  };
}

const sectionSx = { p: 2, borderRadius: '20px', border: '1px solid', borderColor: 'divider', bgcolor: 'background.paper' } as const;

export function ConsultationPanel({ consult, doctorId, onFinished }: { consult: ConsultView; doctorId: string; onFinished: () => void }) {
  const theme = useTheme();
  const qc = useQueryClient();
  const { data: business } = useBusinessSettings();
  const { data: services = [] } = useServices();
  // Lab, X-Ray, procedures and doctor tests (ECG, Echo, ETT, USG… saved as Other).
  const tests = services.filter((s) => s.isActive && (s.category === 'lab' || s.category === 'radiology' || s.category === 'procedure' || s.category === 'other'));
  const [rx, setRx] = useState<RxForm>(() => toForm(consult));
  const [templateName, setTemplateName] = useState('');
  const t = consult.token;
  const p = consult.patient;
  const locked = t.status === 'cancelled';

  const templates = useQuery({
    queryKey: ['rx-templates', doctorId],
    queryFn: () => api<TemplateView[]>(`/api/doctor-panel/templates?doctorId=${doctorId}`),
  });
  const { data: medicineOptions = [] } = useQuery({
    queryKey: ['rx-medicines'],
    queryFn: () => api<MedicineOption[]>('/api/doctor-panel/medicines'),
    staleTime: 5 * 60_000,
  });

  const setV = (k: keyof RxForm['vitals'], v: string) => setRx((r) => ({ ...r, vitals: { ...r.vitals, [k]: v } }));
  const setMed = (i: number, patch: Partial<MedicineForm>) =>
    setRx((r) => ({
      ...r,
      medicines: r.medicines.map((m, j) => {
        if (j !== i) return m;
        const next = { ...m, ...patch };
        // Urdu follows the presets unless the doctor typed their own.
        if (!('urdu' in patch) && (m.urdu === '' || m.urdu === urduFor(m))) next.urdu = urduFor(next);
        return next;
      }),
    }));

  const body = () => ({
    vitals: Object.fromEntries(Object.entries(rx.vitals).filter(([, v]) => v !== '')),
    complaint: rx.complaint,
    diagnosis: rx.diagnosis,
    notes: rx.notes,
    advice: rx.advice,
    medicines: rx.medicines.filter((m) => m.name.trim()),
    testIds: rx.testIds,
    followUpDate: rx.followUpDate,
    referral: rx.referral,
  });

  const save = useMutation({
    mutationFn: async (mode: 'save' | 'print' | 'finish') => {
      await api<SavedPrescription>(`/api/doctor-panel/consult/${t._id}`, { method: 'PUT', body: body() });
      if (mode === 'finish') await api(`/api/tokens/${t._id}/status`, { method: 'PATCH', body: { status: 'done' } });
      return mode;
    },
    onSuccess: (mode) => {
      void qc.invalidateQueries({ queryKey: ['doctor-queue'] });
      void qc.invalidateQueries({ queryKey: ['consult', t._id] });
      void qc.invalidateQueries({ queryKey: ['tokens'] });
      void qc.invalidateQueries({ queryKey: ['lab-orders'] });
      if (mode !== 'save' && business) {
        const names = services.filter((s) => rx.testIds.includes(s._id)).map((s) => s.name);
        printHtml(prescriptionHtml(consult, rx, business, names));
      }
      showAppToast({ type: 'success', message: mode === 'finish' ? 'Saved, patient done' : 'Prescription saved' });
      if (mode === 'finish') onFinished();
    },
  });

  const saveTemplate = useMutation({
    mutationFn: () =>
      api('/api/doctor-panel/templates', {
        body: { doctorId, name: templateName.trim(), diagnosis: rx.diagnosis || undefined, advice: rx.advice || undefined, medicines: rx.medicines.filter((m) => m.name.trim()) },
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['rx-templates', doctorId] });
      setTemplateName('');
      showAppToast({ type: 'success', message: 'Template saved' });
    },
    onError: (e) => showAppToast({ type: 'error', message: errorMessage(e) }),
  });

  const applyTemplate = (tpl: TemplateView) =>
    setRx((r) => ({
      ...r,
      diagnosis: r.diagnosis || tpl.diagnosis || '',
      advice: r.advice || tpl.advice || '',
      medicines: [...r.medicines.filter((m) => m.name.trim()), ...tpl.medicines.map((m) => ({ ...emptyMedicine(), ...m }) as MedicineForm)],
    }));

  const pickedTests = tests.filter((s) => rx.testIds.includes(s._id));
  const billedIds = new Set(t.charges.filter((l) => l.serviceId).map((l) => l.serviceId!));

  return (
    <Stack spacing={2}>
      {/* Patient header */}
      <Paper elevation={0} sx={{ ...sectionSx, background: `linear-gradient(120deg, ${alpha(theme.palette.primary.main, 0.1)}, ${alpha(theme.palette.secondary.main, 0.06)})` }}>
        <Stack direction={{ xs: 'column', md: 'row' }} justifyContent="space-between" spacing={1}>
          <Box>
            <Typography variant="h5">
              #{padToken(t.tokenNumber)} · {t.patientSnapshot.name}
            </Typography>
            <Typography color="text.secondary" variant="body2">
              {[t.patientSnapshot.guardian, p ? ageLabel(p) : t.patientSnapshot.age, p?.gender, `MR ${t.patientSnapshot.mrNumber}`, p?.phone].filter(Boolean).join(' · ')}
            </Typography>
          </Box>
          <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap alignItems="flex-start">
            {p?.bloodGroup && <Chip size="small" label={`Blood ${p.bloodGroup}`} />}
            {p?.medical?.allergies && <Chip size="small" color="error" label={`Allergy: ${p.medical.allergies}`} />}
            {p?.medical?.chronicConditions && <Chip size="small" color="warning" label={p.medical.chronicConditions} />}
          </Stack>
        </Stack>
      </Paper>
      {locked && <Alert severity="warning">This token is cancelled.</Alert>}
      {save.isError && <Alert severity="error">{errorMessage(save.error)}</Alert>}

      {/* Vitals */}
      <Paper elevation={0} sx={sectionSx}>
        <Typography fontWeight={800} sx={{ mb: 1.25 }}>
          Vitals
        </Typography>
        <Box sx={{ display: 'grid', gap: 1.25, gridTemplateColumns: { xs: 'repeat(2, 1fr)', sm: 'repeat(4, 1fr)', lg: 'repeat(7, 1fr)' } }}>
          {(
            [
              ['bp', 'BP', '120/80'],
              ['pulse', 'Pulse', '/min'],
              ['temp', 'Temp °F', '98.6'],
              ['spo2', 'SpO₂ %', '98'],
              ['weight', 'Weight kg', ''],
              ['height', 'Height cm', ''],
              ['sugar', 'Sugar mg/dL', ''],
            ] as const
          ).map(([k, label, ph]) => (
            <TextField key={k} size="small" label={label} placeholder={ph} value={rx.vitals[k]} onChange={(e) => setV(k, e.target.value)} disabled={locked} />
          ))}
        </Box>
      </Paper>

      <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', xl: '1fr 1.6fr' } }}>
        {/* Notes and tests */}
        <Paper elevation={0} sx={sectionSx}>
          <Stack spacing={1.75}>
            <TextField label="Complaint" multiline minRows={2} value={rx.complaint} onChange={(e) => setRx({ ...rx, complaint: e.target.value })} disabled={locked} />
            <TextField label="Diagnosis" value={rx.diagnosis} onChange={(e) => setRx({ ...rx, diagnosis: e.target.value })} disabled={locked} />
            <Autocomplete
              multiple
              options={tests}
              value={pickedTests}
              onChange={(_, v: ServiceView[]) => setRx({ ...rx, testIds: [...new Set([...v.map((s) => s._id), ...[...billedIds].filter((id) => rx.testIds.includes(id))])] })}
              getOptionLabel={(s) => s.name}
              isOptionEqualToValue={(a, b) => a._id === b._id}
              disabled={locked}
              renderValue={(value, getItemProps) =>
                value.map((s, index) => {
                  const { key, ...rest } = getItemProps({ index });
                  return <Chip key={key} {...rest} size="small" label={s.name} color={billedIds.has(s._id) ? 'default' : 'primary'} onDelete={billedIds.has(s._id) ? undefined : rest.onDelete} />;
                })
              }
              renderInput={(params) => <TextField {...params} label="Tests / investigations" helperText="New tests go on the token bill and to the lab" />}
            />
            <TextField label="Advice" multiline minRows={2} value={rx.advice} onChange={(e) => setRx({ ...rx, advice: e.target.value })} disabled={locked} />
            <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: '1fr 1fr' }}>
              <TextField label="Follow-up" type="date" value={rx.followUpDate} onChange={(e) => setRx({ ...rx, followUpDate: e.target.value })} slotProps={{ inputLabel: { shrink: true }, htmlInput: { min: pkDate() } }} disabled={locked} />
              <TextField label="Refer to" value={rx.referral} onChange={(e) => setRx({ ...rx, referral: e.target.value })} disabled={locked} />
            </Box>
            <TextField label="Private notes (not printed)" multiline minRows={2} value={rx.notes} onChange={(e) => setRx({ ...rx, notes: e.target.value })} disabled={locked} />
          </Stack>
        </Paper>

        {/* Medicines */}
        <Paper elevation={0} sx={sectionSx}>
          <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1 }} spacing={1}>
            <Typography fontWeight={800} fontSize={18} fontFamily="Georgia, serif">
              ℞ Medicines
            </Typography>
            <TextField
              select
              size="small"
              label="Use template"
              value=""
              onChange={(e) => {
                const tpl = templates.data?.find((x) => x._id === e.target.value);
                if (tpl) applyTemplate(tpl);
              }}
              sx={{ minWidth: 180 }}
              disabled={locked || !templates.data?.length}
            >
              {(templates.data ?? []).map((tpl) => (
                <MenuItem key={tpl._id} value={tpl._id}>
                  {tpl.name} ({tpl.medicines.length})
                </MenuItem>
              ))}
            </TextField>
          </Stack>
          <Stack spacing={1.5} divider={<Divider flexItem />}>
            {rx.medicines.map((m, i) => (
              <Box key={i}>
                <Stack direction="row" spacing={1} alignItems="center">
                  <Typography fontWeight={800} color="text.secondary" sx={{ width: 18 }}>
                    {i + 1}.
                  </Typography>
                  <Autocomplete<MedicineOption, false, false, true>
                    freeSolo
                    fullWidth
                    size="small"
                    disabled={locked}
                    options={medicineOptions}
                    inputValue={m.name}
                    onInputChange={(_e, v, reason) => {
                      if (reason === 'input' || reason === 'clear') setMed(i, { name: v });
                    }}
                    onChange={(_e, v) => {
                      if (!v) return;
                      if (typeof v === 'string') return setMed(i, { name: v });
                      setMed(i, { name: rxName(v) });
                    }}
                    getOptionLabel={(o) => (typeof o === 'string' ? o : rxName(o))}
                    filterOptions={(opts, st) => {
                      const q = st.inputValue.trim().toLowerCase();
                      if (!q) return opts.slice(0, 50);
                      return opts.filter((o) => o.name.toLowerCase().includes(q) || o.genericName.toLowerCase().includes(q) || rxName(o).toLowerCase().includes(q)).slice(0, 50);
                    }}
                    renderOption={({ key, ...props }, o) => (
                      <li key={key} {...props}>
                        <Box>
                          <Typography variant="body2" fontWeight={600}>
                            {rxName(o)}
                          </Typography>
                          {o.genericName && (
                            <Typography variant="caption" color="text.secondary">
                              {o.genericName}
                            </Typography>
                          )}
                        </Box>
                      </li>
                    )}
                    renderInput={(params) => <TextField {...params} placeholder="Search medicine or type any name, e.g. Tab Panadol 500mg" />}
                  />
                  <IconButton size="small" color="error" aria-label="Remove medicine" disabled={locked} onClick={() => setRx((r) => ({ ...r, medicines: r.medicines.length > 1 ? r.medicines.filter((_, j) => j !== i) : [emptyMedicine()] }))}>
                    <DeleteOutlineIcon fontSize="small" />
                  </IconButton>
                </Stack>
                <Box sx={{ pl: 3.25, mt: 1, display: 'grid', gap: 1, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr 1fr' } }}>
                  <TextField size="small" label="Dose" value={m.dosage} onChange={(e) => setMed(i, { dosage: e.target.value })} disabled={locked} />
                  <TextField size="small" label="For" value={m.duration} onChange={(e) => setMed(i, { duration: e.target.value })} disabled={locked} />
                  <TextField size="small" label="How" value={m.instructions} onChange={(e) => setMed(i, { instructions: e.target.value })} disabled={locked} />
                </Box>
                {!locked && (
                  <Stack spacing={0.5} sx={{ pl: 3.25, mt: 0.75 }}>
                    {[
                      [DOSAGE_PRESETS, 'dosage'],
                      [DURATION_PRESETS, 'duration'],
                      [INSTRUCTION_PRESETS, 'instructions'],
                    ].map(([presets, field]) => (
                      <Stack key={field as string} direction="row" flexWrap="wrap" gap={0.5}>
                        {(presets as string[]).map((ps) => (
                          <Chip
                            key={ps}
                            label={ps}
                            size="small"
                            variant={m[field as keyof MedicineForm] === ps ? 'filled' : 'outlined'}
                            color={m[field as keyof MedicineForm] === ps ? 'primary' : 'default'}
                            onClick={() => setMed(i, { [field as string]: ps } as Partial<MedicineForm>)}
                            sx={{ height: 22, fontSize: 11.5 }}
                          />
                        ))}
                      </Stack>
                    ))}
                  </Stack>
                )}
                <TextField
                  size="small"
                  fullWidth
                  placeholder="اردو ہدایات"
                  value={m.urdu}
                  onChange={(e) => setMed(i, { urdu: e.target.value })}
                  disabled={locked}
                  sx={{ mt: 1, pl: 3.25 }}
                  slotProps={{ htmlInput: { dir: 'rtl', style: { fontFamily: "'Noto Nastaliq Urdu', 'Jameel Noori Nastaleeq', serif", fontSize: 15 } } }}
                />
              </Box>
            ))}
          </Stack>
          {!locked && (
            <Stack direction="row" spacing={1} sx={{ mt: 1.5 }} alignItems="center" flexWrap="wrap" useFlexGap>
              <Button size="small" startIcon={<AddOutlinedIcon />} onClick={() => setRx((r) => ({ ...r, medicines: [...r.medicines, emptyMedicine()] }))}>
                Add medicine
              </Button>
              <Box sx={{ flex: 1 }} />
              <TextField size="small" placeholder="Template name" value={templateName} onChange={(e) => setTemplateName(e.target.value)} sx={{ width: 170 }} />
              <Tooltip title="Save these medicines as a template">
                <span>
                  <Button size="small" startIcon={<BookmarkAddOutlinedIcon />} disabled={templateName.trim().length < 2 || !rx.medicines.some((m) => m.name.trim())} loading={saveTemplate.isPending} onClick={() => saveTemplate.mutate()}>
                    Save
                  </Button>
                </span>
              </Tooltip>
            </Stack>
          )}
        </Paper>
      </Box>

      {/* Operation / OT: advise → OT schedules */}
      <OtSection tokenId={t._id} cases={consult.otCases ?? []} locked={locked} sx={sectionSx} />

      {/* History */}
      {(consult.history.length > 0 || consult.labs.length > 0) && (
        <Paper elevation={0} sx={sectionSx}>
          <Typography fontWeight={800} sx={{ mb: 1 }}>
            Earlier visits & reports
          </Typography>
          <Stack spacing={1}>
            {consult.history.map((h) => (
              <Box key={h._id} sx={{ p: 1.25, borderRadius: 2, bgcolor: alpha(theme.palette.text.primary, 0.03) }}>
                <Typography variant="caption" color="text.secondary" fontWeight={700}>
                  {formatPkDateTime(h.createdAt)}
                </Typography>
                <Typography variant="body2">
                  <b>{h.diagnosis || 'No diagnosis'}</b>
                  {h.medicines.length ? ` · ${h.medicines.map((m) => m.name).join(', ')}` : ''}
                </Typography>
              </Box>
            ))}
            {consult.labs.map((o) => (
              <Box key={o._id} sx={{ p: 1.25, borderRadius: 2, bgcolor: alpha(theme.palette.info.main, 0.05) }}>
                <Typography variant="caption" color="text.secondary" fontWeight={700}>
                  {labNo(o.labNumber)} · {o.testName} · {o.reportedAt ? formatPkDateTime(o.reportedAt) : ''}
                </Typography>
                <Typography variant="body2">
                  {o.results.filter((r) => r.value).map((r) => `${r.name} ${r.value}${r.flag ? ` (${r.flag})` : ''}`).join(' · ') || o.impression}
                </Typography>
              </Box>
            ))}
          </Stack>
        </Paper>
      )}

      {/* Actions */}
      {!locked && (
        <Stack direction="row" spacing={1.5} justifyContent="flex-end" sx={{ position: 'sticky', bottom: 0, py: 1.5, bgcolor: 'background.default' }}>
          <Button variant="outlined" loading={save.isPending} onClick={() => save.mutate('save')} sx={{ borderRadius: 2, fontWeight: 700 }}>
            Save
          </Button>
          <Button variant="outlined" startIcon={<PrintOutlinedIcon />} loading={save.isPending} onClick={() => save.mutate('print')} sx={{ borderRadius: 2, fontWeight: 700 }}>
            Save & print
          </Button>
          {t.status !== 'done' && (
            <Button variant="contained" startIcon={<CheckCircleOutlinedIcon />} loading={save.isPending} onClick={() => save.mutate('finish')} sx={{ borderRadius: 2, fontWeight: 700 }}>
              Print & finish
            </Button>
          )}
        </Stack>
      )}
    </Stack>
  );
}
