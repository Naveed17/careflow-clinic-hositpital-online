'use client';

import PersonSearchOutlinedIcon from '@mui/icons-material/PersonSearchOutlined';
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  List,
  ListItemButton,
  ListItemText,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import {
  FormDialogTitle,
  SubmitButton,
  dialogActionsSx,
  dialogCancelBtnSx,
  dialogContentSx,
  dialogPaperProps,
} from '@/components/DialogUI';
import { GenderRadioGroup } from '@/components/GenderRadioGroup';
import { useDebounce } from '@/hooks/useDebounce';
import { api, errorMessage } from '@/lib/api-client';
import type { PatientView } from '@/lib/client-types';
import { ageLabel, patientDisplayName } from '@/lib/opd';
import { showAppToast } from '@/components/AppToast';

interface FormState {
  name: string;
  guardianRelation: '' | 'S/O' | 'D/O' | 'W/O' | 'B/O';
  guardianName: string;
  gender: string;
  age: string;
  ageUnit: 'years' | 'months' | 'days';
  phone: string;
  whatsapp: string;
  cnic: string;
  address: string;
  city: string;
  bloodGroup: string;
  allergies: string;
  chronicConditions: string;
  emergencyName: string;
  emergencyPhone: string;
  notes: string;
}

function toForm(p?: PatientView | null, preset?: Partial<FormState>): FormState {
  return {
    name: p?.name ?? '',
    guardianRelation: p?.guardianRelation ?? '',
    guardianName: p?.guardianName ?? '',
    gender: p?.gender ? p.gender[0].toUpperCase() + p.gender.slice(1) : '',
    age: p?.age != null ? String(p.age) : '',
    ageUnit: p?.ageUnit ?? 'years',
    phone: p?.phone ?? '',
    whatsapp: p?.whatsapp ?? '',
    cnic: p?.cnic ?? '',
    address: p?.address ?? '',
    city: p?.city ?? '',
    bloodGroup: p?.bloodGroup ?? '',
    allergies: p?.medical?.allergies ?? '',
    chronicConditions: p?.medical?.chronicConditions ?? '',
    emergencyName: p?.emergencyContact?.name ?? '',
    emergencyPhone: p?.emergencyContact?.phone ?? '',
    notes: p?.notes ?? '',
    ...preset,
  };
}

const BLOOD_GROUPS = ['', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

/** "35301-1234567-1" while typing. */
function formatCnic(v: string): string {
  const d = v.replace(/\D/g, '').slice(0, 13);
  if (d.length <= 5) return d;
  if (d.length <= 12) return `${d.slice(0, 5)}-${d.slice(5)}`;
  return `${d.slice(0, 5)}-${d.slice(5, 12)}-${d.slice(12)}`;
}

/**
 * Add / edit patient. While adding, phone/name/guardian are searched and
 * existing matches listed (families share a phone: pick one, or add a new member).
 */
export function PatientDialog({
  open,
  patient,
  preset,
  onClose,
  onSaved,
}: {
  open: boolean;
  patient?: PatientView | null;
  preset?: Partial<FormState>;
  onClose: () => void;
  onSaved: (patient: PatientView) => void;
}) {
  const theme = useTheme();
  const qc = useQueryClient();
  const isEditing = Boolean(patient);
  const [form, setForm] = useState<FormState>(() => toForm(patient, preset));
  const [showMore, setShowMore] = useState(Boolean(patient?.address || patient?.medical?.allergies));
  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((f) => ({ ...f, [key]: value }));

  // Duplicate check: phone first (whole family), else name.
  const phoneDigits = form.phone.replace(/\D/g, '');
  const dupQuery = useDebounce(phoneDigits.length >= 7 ? phoneDigits : form.name.trim().length >= 3 ? form.name.trim() : '', 350);
  const { data: matches = [] } = useQuery({
    queryKey: ['patients', 'dup', dupQuery],
    queryFn: () => api<PatientView[]>(`/api/patients?q=${encodeURIComponent(dupQuery)}&limit=8`),
    enabled: open && !isEditing && dupQuery.length > 0,
  });

  const mutation = useMutation({
    mutationFn: () => {
      const body = {
        name: form.name,
        guardianRelation: form.guardianRelation || undefined,
        guardianName: form.guardianName,
        gender: form.gender ? form.gender.toLowerCase() : undefined,
        age: form.age === '' ? undefined : Number(form.age),
        ageUnit: form.ageUnit,
        phone: form.phone,
        whatsapp: form.whatsapp,
        cnic: form.cnic,
        address: form.address,
        city: form.city,
        bloodGroup: form.bloodGroup,
        allergies: form.allergies,
        chronicConditions: form.chronicConditions,
        emergencyName: form.emergencyName,
        emergencyPhone: form.emergencyPhone,
        notes: form.notes,
      };
      return isEditing
        ? api<PatientView>(`/api/patients/${patient!._id}`, { method: 'PATCH', body })
        : api<PatientView>('/api/patients', { body });
    },
    onSuccess: (saved) => {
      void qc.invalidateQueries({ queryKey: ['patients'] });
      void qc.invalidateQueries({ queryKey: ['patient', saved._id] });
      showAppToast({ type: 'success', message: isEditing ? 'Patient updated' : `Patient added · MR ${saved.mrNumber}` });
      onSaved(saved);
    },
  });

  return (
    <Dialog fullWidth maxWidth="sm" open={open} onClose={onClose} PaperProps={dialogPaperProps}>
      <FormDialogTitle
        title={isEditing ? 'Edit patient' : 'Add patient'}
        subtitle={isEditing ? `MR ${patient!.mrNumber}` : 'Register a new patient. Existing matches show below as you type.'}
      />
      <Box
        component="form"
        onSubmit={(e) => {
          e.preventDefault();
          mutation.mutate();
        }}
      >
        <DialogContent sx={dialogContentSx}>
          <Stack spacing={2.25} sx={{ pt: 0.5 }}>
            {mutation.isError && <Alert severity="error">{errorMessage(mutation.error)}</Alert>}

            <GenderRadioGroup value={form.gender} onChange={(v) => set('gender', v)} />

            <TextField fullWidth autoFocus label="Patient name" required value={form.name} onChange={(e) => set('name', e.target.value)} />

            <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: '120px minmax(0, 1fr)' } }}>
              <TextField select fullWidth label="Relation" value={form.guardianRelation} onChange={(e) => set('guardianRelation', e.target.value as FormState['guardianRelation'])}>
                <MenuItem value="">None</MenuItem>
                <MenuItem value="S/O">S/O</MenuItem>
                <MenuItem value="D/O">D/O</MenuItem>
                <MenuItem value="W/O">W/O</MenuItem>
                <MenuItem value="B/O">B/O</MenuItem>
              </TextField>
              <TextField fullWidth label="Father / husband / guardian name" value={form.guardianName} onChange={(e) => set('guardianName', e.target.value)} />
            </Box>

            <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr 1fr', sm: '100px 120px minmax(0, 1fr)' }, alignItems: 'start' }}>
              <TextField fullWidth label="Age" type="number" slotProps={{ htmlInput: { min: 0, max: 150 } }} value={form.age} onChange={(e) => set('age', e.target.value)} />
              <TextField select fullWidth label="Unit" value={form.ageUnit} onChange={(e) => set('ageUnit', e.target.value as FormState['ageUnit'])}>
                <MenuItem value="years">Years</MenuItem>
                <MenuItem value="months">Months</MenuItem>
                <MenuItem value="days">Days</MenuItem>
              </TextField>
              <TextField
                fullWidth
                label="Phone"
                placeholder="03XXXXXXXXX"
                value={form.phone}
                onChange={(e) => set('phone', e.target.value)}
                sx={{ gridColumn: { xs: '1 / -1', sm: 'auto' } }}
                slotProps={{ htmlInput: { inputMode: 'tel' } }}
              />
            </Box>

            {!isEditing && matches.length > 0 && (
              <Box sx={{ border: '1px solid', borderColor: alpha(theme.palette.warning.main, 0.4), bgcolor: alpha(theme.palette.warning.main, 0.06), borderRadius: 2, p: 1 }}>
                <Stack direction="row" alignItems="center" spacing={1} sx={{ px: 1, pb: 0.5 }}>
                  <PersonSearchOutlinedIcon fontSize="small" color="warning" />
                  <Typography variant="caption" fontWeight={700}>
                    Already registered? Pick the patient instead of adding again:
                  </Typography>
                </Stack>
                <List dense disablePadding>
                  {matches.map((m) => (
                    <ListItemButton key={m._id} onClick={() => onSaved(m)} sx={{ borderRadius: 1.5 }}>
                      <ListItemText
                        primary={`${patientDisplayName(m)}${m.age != null ? ` · ${ageLabel(m)}` : ''}`}
                        secondary={`MR ${m.mrNumber}${m.phone ? ` · ${m.phone}` : ''}${m.cnic ? ` · CNIC ${formatCnic(m.cnic)}` : ''}`}
                        slotProps={{ primary: { fontWeight: 600, fontSize: 13.5 }, secondary: { fontSize: 12 } }}
                      />
                      <Typography variant="caption" color="primary" fontWeight={700}>
                        Use
                      </Typography>
                    </ListItemButton>
                  ))}
                </List>
              </Box>
            )}

            <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' } }}>
              <TextField fullWidth label="CNIC (optional)" placeholder="35301-1234567-1" value={formatCnic(form.cnic)} onChange={(e) => set('cnic', e.target.value)} />
              <TextField fullWidth label="WhatsApp (optional)" value={form.whatsapp} onChange={(e) => set('whatsapp', e.target.value)} />
            </Box>

            {!showMore ? (
              <Button size="small" onClick={() => setShowMore(true)} sx={{ alignSelf: 'flex-start' }}>
                + Address, blood group, allergies
              </Button>
            ) : (
              <>
                <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: '2fr 1fr' } }}>
                  <TextField fullWidth label="Address" value={form.address} onChange={(e) => set('address', e.target.value)} />
                  <TextField fullWidth label="City" value={form.city} onChange={(e) => set('city', e.target.value)} />
                </Box>
                <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: '120px 1fr 1fr' } }}>
                  <TextField select fullWidth label="Blood group" value={form.bloodGroup} onChange={(e) => set('bloodGroup', e.target.value)}>
                    {BLOOD_GROUPS.map((g) => (
                      <MenuItem key={g || 'none'} value={g}>
                        {g || 'Unknown'}
                      </MenuItem>
                    ))}
                  </TextField>
                  <TextField fullWidth label="Allergies" value={form.allergies} onChange={(e) => set('allergies', e.target.value)} />
                  <TextField fullWidth label="Chronic conditions" value={form.chronicConditions} onChange={(e) => set('chronicConditions', e.target.value)} />
                </Box>
                <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' } }}>
                  <TextField fullWidth label="Emergency contact name" value={form.emergencyName} onChange={(e) => set('emergencyName', e.target.value)} />
                  <TextField fullWidth label="Emergency contact phone" value={form.emergencyPhone} onChange={(e) => set('emergencyPhone', e.target.value)} />
                </Box>
                <TextField fullWidth multiline minRows={2} label="Notes" value={form.notes} onChange={(e) => set('notes', e.target.value)} />
              </>
            )}
          </Stack>
        </DialogContent>
        <DialogActions sx={dialogActionsSx}>
          <Button onClick={onClose} disabled={mutation.isPending} sx={dialogCancelBtnSx}>
            Cancel
          </Button>
          <SubmitButton type="submit" loading={mutation.isPending} disabled={form.name.trim().length < 2}>
            {isEditing ? 'Save' : 'Add patient'}
          </SubmitButton>
        </DialogActions>
      </Box>
    </Dialog>
  );
}
