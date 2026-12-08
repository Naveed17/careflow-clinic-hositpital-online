'use client';

import {
  Alert,
  Box,
  Button,
  Chip,
  Collapse,
  Dialog,
  DialogActions,
  DialogContent,
  ListSubheader,
  MenuItem,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { FormDialogTitle, SubmitButton, dialogActionsSx, dialogCancelBtnSx, dialogContentSx, dialogPaperProps } from '@/components/DialogUI';
import { PatientPicker } from '@/features/patients/PatientPicker';
import { useBusinessSettings, useDepartments, useDoctors } from '@/features/opd/queries';
import { api, errorMessage } from '@/lib/api-client';
import { PanelPicker } from '@/features/panels/PanelPicker';
import type { PatientView } from '@/lib/client-types';
import { formatRs } from '@/lib/money';
import { REGION_LABEL, regionFromCnic } from '@/lib/opd';
import type { AdmissionView, BoardView } from './types';
import { TRIAGE_COLOR } from './types';
import { PhoneField, CnicField } from '@/components/PkFields';
import { cnicError, mobileError } from '@/lib/pk';

export function useBoard() {
  return useQuery({ queryKey: ['bed-board'], queryFn: () => api<BoardView>('/api/bed-board'), refetchInterval: 30_000 });
}

const METHODS = [
  { value: 'cash', label: 'Cash' },
  { value: 'easypaisa', label: 'Easypaisa' },
  { value: 'jazzcash', label: 'JazzCash' },
] as const;

/** Free beds as a grouped select (emergency = ER bays only). */
function BedSelect({ value, onChange, emergency, label }: { value: string; onChange: (v: string) => void; emergency: boolean; label: string }) {
  const { data } = useBoard();
  const wards = (data?.wards ?? []).filter((w) => w.isActive && w.isEmergency === emergency);
  const items = wards.flatMap((w) => {
    const free = w.beds.filter((b) => b.isActive && (b.status === 'available' || b.status === 'reserved'));
    if (free.length === 0) return [];
    return [
      <ListSubheader key={`h-${w._id}`}>
        {w.name} · {formatRs(w.rate)}/{w.rateType === 'hourly' ? 'hour' : 'day'}
      </ListSubheader>,
      ...free.map((b) => (
        <MenuItem key={b._id} value={b._id}>
          {b.name}
          {b.status === 'reserved' ? ` (reserved: ${b.reservedFor?.name ?? ''})` : ''}
        </MenuItem>
      )),
    ];
  });
  return (
    <TextField select label={label} value={value} onChange={(e) => onChange(e.target.value)} helperText={items.length === 0 ? (emergency ? 'No free ER bay. Add an Emergency ward in Bed Board → Setup.' : 'No free bed. Add wards in Bed Board → Setup.') : ' '}>
      {items}
    </TextField>
  );
}

function PayerBlock({
  allowed,
  scheme,
  payer,
  setPayer,
  cnic,
  setCnic,
  region,
  setRegion,
}: {
  allowed: boolean;
  scheme: string;
  payer: 'cash' | 'govt_card';
  setPayer: (v: 'cash' | 'govt_card') => void;
  cnic: string;
  setCnic: (v: string) => void;
  region: string;
  setRegion: (v: string) => void;
}) {
  if (!allowed) return null;
  return (
    <Box sx={{ p: 1.5, borderRadius: 2, border: '1px solid', borderColor: 'divider' }}>
      <ToggleButtonGroup exclusive size="small" value={payer} onChange={(_, v) => v && setPayer(v)}>
        <ToggleButton value="cash" sx={{ fontWeight: 700 }}>
          Cash patient
        </ToggleButton>
        <ToggleButton value="govt_card" sx={{ fontWeight: 700 }}>
          {scheme}
        </ToggleButton>
      </ToggleButtonGroup>
      <Collapse in={payer === 'govt_card'}>
        <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: '1fr 1fr', mt: 1.5 }}>
          <CnicField size="small" label="CNIC" value={cnic} onChange={(v) => { setCnic(v); const g = regionFromCnic(v); if (g) setRegion(g); }} />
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
  );
}

/** Reception: patient → department → doctor → ward → bed → payer → advance (handover 5). */
export function AdmitDialog({
  initialBedId,
  initialPatient,
  initialDoctorId,
  initialComplaint,
  onClose,
  onDone,
}: {
  initialBedId?: string;
  /** OT "Admit for surgery": patient, surgeon and procedure already known. */
  initialPatient?: PatientView;
  initialDoctorId?: string;
  initialComplaint?: string;
  onClose: () => void;
  onDone: (a: AdmissionView) => void;
}) {
  const qc = useQueryClient();
  const { data: doctors = [] } = useDoctors();
  const { data: departments = [] } = useDepartments();
  const { data: business } = useBusinessSettings();
  const [patient, setPatient] = useState<PatientView | null>(initialPatient ?? null);
  const [departmentId, setDepartmentId] = useState('');
  const [doctorId, setDoctorId] = useState(initialDoctorId ?? '');
  const [bedId, setBedId] = useState(initialBedId ?? '');
  const [payer, setPayer] = useState<'cash' | 'govt_card'>('cash');
  const [panelId, setPanelId] = useState('');
  const [memberNo, setMemberNo] = useState('');
  const [cnic, setCnic] = useState(initialPatient?.cnic ?? '');
  const [region, setRegion] = useState(initialPatient?.cnic ? (regionFromCnic(initialPatient.cnic) ?? '') : '');
  const [advance, setAdvance] = useState('');
  const [method, setMethod] = useState<'cash' | 'easypaisa' | 'jazzcash'>('cash');
  const [complaint, setComplaint] = useState(initialComplaint ?? '');
  const [diagnosis, setDiagnosis] = useState('');
  const [attName, setAttName] = useState('');
  const [attRel, setAttRel] = useState('');
  const [attPhone, setAttPhone] = useState('');

  const save = useMutation({
    mutationFn: () =>
      api<AdmissionView>('/api/admissions', {
        body: {
          patientId: patient?._id,
          departmentId: departmentId || undefined,
          doctorId,
          bedId,
          payer: panelId
            ? { type: 'panel', payerId: panelId, memberNo: memberNo || undefined }
            : payer === 'govt_card'
              ? { type: 'govt_card', cnic: cnic.replace(/\D/g, ''), region: region || undefined }
              : { type: 'cash' },
          advance: { amount: Number(advance || 0), method },
          complaint: complaint || undefined,
          diagnosis: diagnosis || undefined,
          attendant: attName ? { name: attName, relation: attRel || undefined, phone: attPhone || undefined } : undefined,
        },
      }),
    onSuccess: (a) => {
      void qc.invalidateQueries({ queryKey: ['bed-board'] });
      void qc.invalidateQueries({ queryKey: ['admissions'] });
      void qc.invalidateQueries({ queryKey: ['ot'] });
      onDone(a);
    },
  });

  const visibleDoctors = departmentId ? doctors.filter((d) => d.departmentId === departmentId) : doctors;
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm" PaperProps={dialogPaperProps}>
      <FormDialogTitle title="Admit patient" subtitle="Room charge starts now and runs on the bill automatically." />
      <DialogContent sx={dialogContentSx}>
        <Stack spacing={2} sx={{ pt: 0.5 }}>
          {save.isError && <Alert severity="error">{errorMessage(save.error)}</Alert>}
          <PatientPicker value={patient} onChange={(p) => { setPatient(p); if (p?.cnic) { setCnic(p.cnic); setRegion(regionFromCnic(p.cnic) ?? ''); } }} autoFocus />
          <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' } }}>
            <TextField select label="Department" value={departmentId} onChange={(e) => setDepartmentId(e.target.value)}>
              <MenuItem value="">Any</MenuItem>
              {departments.map((d) => (
                <MenuItem key={d._id} value={d._id}>
                  {d.name}
                </MenuItem>
              ))}
            </TextField>
            <TextField select label="Admitting doctor" value={doctorId} onChange={(e) => setDoctorId(e.target.value)}>
              {visibleDoctors.map((d) => (
                <MenuItem key={d._id} value={d._id}>
                  {d.name}
                </MenuItem>
              ))}
            </TextField>
          </Box>
          <BedSelect value={bedId} onChange={setBedId} emergency={false} label="Ward & bed" />
          {!panelId && <PayerBlock allowed={Boolean(business?.settings.govtCardIpd)} scheme={business?.settings.govtCardSchemeName || 'Sehat Card'} payer={payer} setPayer={setPayer} cnic={cnic} setCnic={setCnic} region={region} setRegion={setRegion} />}
          <PanelPicker where="ipd" payerId={panelId} setPayerId={setPanelId} memberNo={memberNo} setMemberNo={setMemberNo} />
          {payer === 'cash' && (
            <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: '1fr auto' }, alignItems: 'center' }}>
              <TextField label="Advance (Rs)" type="number" value={advance} onChange={(e) => setAdvance(e.target.value)} />
              <ToggleButtonGroup exclusive size="small" value={method} onChange={(_, v) => v && setMethod(v)}>
                {METHODS.map((m) => (
                  <ToggleButton key={m.value} value={m.value} sx={{ fontWeight: 700 }}>
                    {m.label}
                  </ToggleButton>
                ))}
              </ToggleButtonGroup>
            </Box>
          )}
          <TextField label="Complaint / reason for admission" value={complaint} onChange={(e) => setComplaint(e.target.value)} />
          <TextField label="Provisional diagnosis" value={diagnosis} onChange={(e) => setDiagnosis(e.target.value)} />
          <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: '1.4fr 1fr 1fr' } }}>
            <TextField size="small" label="Attendant name" value={attName} onChange={(e) => setAttName(e.target.value)} />
            <TextField size="small" label="Relation" value={attRel} onChange={(e) => setAttRel(e.target.value)} />
            <PhoneField size="small" label="Phone" value={attPhone} onChange={setAttPhone} />
          </Box>
        </Stack>
      </DialogContent>
      <DialogActions sx={dialogActionsSx}>
        <Button onClick={onClose} sx={dialogCancelBtnSx}>
          Cancel
        </Button>
        <SubmitButton loading={save.isPending} disabled={!patient || !doctorId || !bedId || (payer === 'govt_card' && Boolean(cnicError(cnic))) || Boolean(mobileError(attPhone))} onClick={() => save.mutate()}>
          Admit & print slip
        </SubmitButton>
      </DialogActions>
    </Dialog>
  );
}

/** Quick ER registration: name, guardian, phone, triage, bay, complaint (handover 6.8). */
export function ErDialog({ initialBedId, onClose, onDone }: { initialBedId?: string; onClose: () => void; onDone: (a: AdmissionView) => void }) {
  const qc = useQueryClient();
  const { data: doctors = [] } = useDoctors();
  const { data: business } = useBusinessSettings();
  const [mode, setMode] = useState<'existing' | 'new'>('new');
  const [patient, setPatient] = useState<PatientView | null>(null);
  const [np, setNp] = useState({ name: '', guardianRelation: '', guardianName: '', phone: '', age: '', gender: '' });
  const [triage, setTriage] = useState<'red' | 'yellow' | 'green'>('yellow');
  const [bedId, setBedId] = useState(initialBedId ?? '');
  const [doctorId, setDoctorId] = useState('');
  const [complaint, setComplaint] = useState('');
  const [v, setV] = useState({ bp: '', pulse: '', temp: '', spo2: '' });
  const [payer, setPayer] = useState<'cash' | 'govt_card'>('cash');
  const [panelId, setPanelId] = useState('');
  const [memberNo, setMemberNo] = useState('');
  const [cnic, setCnic] = useState('');
  const [region, setRegion] = useState('');
  const [advance, setAdvance] = useState('');

  const save = useMutation({
    mutationFn: () =>
      api<AdmissionView>('/api/er', {
        body: {
          patientId: mode === 'existing' ? patient?._id : undefined,
          newPatient:
            mode === 'new'
              ? {
                  name: np.name,
                  guardianRelation: np.guardianRelation || undefined,
                  guardianName: np.guardianName || undefined,
                  phone: np.phone || undefined,
                  age: np.age ? Number(np.age) : undefined,
                  gender: np.gender || undefined,
                }
              : undefined,
          triage,
          bedId,
          doctorId: doctorId || undefined,
          complaint: complaint || undefined,
          vitals: Object.fromEntries(Object.entries(v).filter(([, x]) => x !== '')),
          payer: panelId
            ? { type: 'panel', payerId: panelId, memberNo: memberNo || undefined }
            : payer === 'govt_card'
              ? { type: 'govt_card', cnic: cnic.replace(/\D/g, ''), region: region || undefined }
              : { type: 'cash' },
          advance: { amount: Number(advance || 0), method: 'cash' },
        },
      }),
    onSuccess: (a) => {
      void qc.invalidateQueries({ queryKey: ['bed-board'] });
      void qc.invalidateQueries({ queryKey: ['admissions'] });
      onDone(a);
    },
  });

  const ok = (mode === 'existing' ? Boolean(patient) : np.name.trim().length >= 2) && Boolean(bedId) && !(payer === 'govt_card' && cnicError(cnic)) && !(mode === 'new' && mobileError(np.phone));
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm" PaperProps={dialogPaperProps}>
      <FormDialogTitle title="Emergency registration" subtitle={`Bay charge runs by the hour${business?.settings.erFee ? `, plus ER fee ${formatRs(business.settings.erFee)}` : ''}.`} />
      <DialogContent sx={dialogContentSx}>
        <Stack spacing={2} sx={{ pt: 0.5 }}>
          {save.isError && <Alert severity="error">{errorMessage(save.error)}</Alert>}
          <Stack direction="row" spacing={1} alignItems="center">
            <Typography fontWeight={700} sx={{ mr: 1 }}>
              Triage
            </Typography>
            {(['red', 'yellow', 'green'] as const).map((t) => (
              <Chip
                key={t}
                label={t.toUpperCase()}
                onClick={() => setTriage(t)}
                sx={{ fontWeight: 900, color: triage === t ? '#fff' : TRIAGE_COLOR[t], bgcolor: triage === t ? TRIAGE_COLOR[t] : 'transparent', border: `2px solid ${TRIAGE_COLOR[t]}` }}
              />
            ))}
          </Stack>
          <ToggleButtonGroup exclusive size="small" value={mode} onChange={(_, m) => m && setMode(m)}>
            <ToggleButton value="new" sx={{ fontWeight: 700 }}>
              New patient
            </ToggleButton>
            <ToggleButton value="existing" sx={{ fontWeight: 700 }}>
              Registered patient
            </ToggleButton>
          </ToggleButtonGroup>
          {mode === 'existing' ? (
            <PatientPicker value={patient} onChange={setPatient} />
          ) : (
            <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: { xs: '1fr', sm: '2fr 90px 1.4fr' } }}>
              <TextField label="Name" autoFocus value={np.name} onChange={(e) => setNp({ ...np, name: e.target.value })} sx={{ gridColumn: { sm: '1 / -1' } }} />
              <TextField select label="Rel." value={np.guardianRelation} onChange={(e) => setNp({ ...np, guardianRelation: e.target.value })}>
                <MenuItem value="">—</MenuItem>
                {['S/O', 'D/O', 'W/O', 'B/O'].map((r) => (
                  <MenuItem key={r} value={r}>
                    {r}
                  </MenuItem>
                ))}
              </TextField>
              <TextField label="Guardian name" value={np.guardianName} onChange={(e) => setNp({ ...np, guardianName: e.target.value })} sx={{ gridColumn: { sm: 'span 2' } }} />
              <PhoneField label="Phone" value={np.phone} onChange={(v) => setNp({ ...np, phone: v })} />
              <TextField label="Age" type="number" value={np.age} onChange={(e) => setNp({ ...np, age: e.target.value })} />
              <TextField select label="Sex" value={np.gender} onChange={(e) => setNp({ ...np, gender: e.target.value })}>
                <MenuItem value="">—</MenuItem>
                <MenuItem value="male">Male</MenuItem>
                <MenuItem value="female">Female</MenuItem>
              </TextField>
            </Box>
          )}
          <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' } }}>
            <BedSelect value={bedId} onChange={setBedId} emergency label="ER bay" />
            <TextField select label="Doctor (optional)" value={doctorId} onChange={(e) => setDoctorId(e.target.value)}>
              <MenuItem value="">—</MenuItem>
              {doctors.map((d) => (
                <MenuItem key={d._id} value={d._id}>
                  {d.name}
                </MenuItem>
              ))}
            </TextField>
          </Box>
          <TextField label="Complaint" value={complaint} onChange={(e) => setComplaint(e.target.value)} />
          <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: 'repeat(4, 1fr)' }}>
            <TextField size="small" label="BP" value={v.bp} onChange={(e) => setV({ ...v, bp: e.target.value })} />
            <TextField size="small" label="Pulse" value={v.pulse} onChange={(e) => setV({ ...v, pulse: e.target.value })} />
            <TextField size="small" label="Temp °F" value={v.temp} onChange={(e) => setV({ ...v, temp: e.target.value })} />
            <TextField size="small" label="SpO₂" value={v.spo2} onChange={(e) => setV({ ...v, spo2: e.target.value })} />
          </Box>
          {!panelId && <PayerBlock allowed={Boolean(business?.settings.govtCardIpd)} scheme={business?.settings.govtCardSchemeName || 'Sehat Card'} payer={payer} setPayer={setPayer} cnic={cnic} setCnic={setCnic} region={region} setRegion={setRegion} />}
          <PanelPicker where="ipd" payerId={panelId} setPayerId={setPanelId} memberNo={memberNo} setMemberNo={setMemberNo} />
          {payer === 'cash' && <TextField label="Advance (cash, optional)" type="number" value={advance} onChange={(e) => setAdvance(e.target.value)} />}
        </Stack>
      </DialogContent>
      <DialogActions sx={dialogActionsSx}>
        <Button onClick={onClose} sx={dialogCancelBtnSx}>
          Cancel
        </Button>
        <SubmitButton loading={save.isPending} disabled={!ok} onClick={() => save.mutate()}>
          Register
        </SubmitButton>
      </DialogActions>
    </Dialog>
  );
}
