'use client';

import PersonSearchOutlinedIcon from '@mui/icons-material/PersonSearchOutlined';
import { Autocomplete, Box, Button, Chip, CircularProgress, List, ListItemButton, ListItemText, MenuItem, Stack, TextField, Typography } from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { GenderRadioGroup } from '@/components/GenderRadioGroup';
import { CnicField, PhoneField } from '@/components/PkFields';
import { useDebounce } from '@/hooks/useDebounce';
import { api } from '@/lib/api-client';
import type { PatientView } from '@/lib/client-types';
import { ageLabel, patientDisplayName } from '@/lib/opd';
import { cnicError, formatCnic, mobileError } from '@/lib/pk';

/** Every field of the patient form. Shared by Add/Edit patient and Issue Token. */
export interface PatientFormState {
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

export function patientToForm(p?: PatientView | null, preset?: Partial<PatientFormState>): PatientFormState {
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

/** Request body for POST /api/patients and PATCH /api/patients/:id. */
export function patientFormBody(form: PatientFormState) {
  return {
    name: form.name.trim(),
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
}

/** True when the form differs from the saved patient (digits-only compare for numbers). */
export function patientFormChanged(form: PatientFormState, p: PatientView): boolean {
  const norm = (f: PatientFormState) => {
    const b = patientFormBody(f);
    return JSON.stringify({ ...b, phone: b.phone.replace(/\D/g, ''), whatsapp: b.whatsapp.replace(/\D/g, ''), cnic: b.cnic.replace(/\D/g, ''), emergencyPhone: b.emergencyPhone.replace(/\D/g, '') });
  };
  return norm(form) !== norm(patientToForm(p));
}

/** Form can be saved: name, gender, age, mobile and address filled in, and every number valid. */
export function patientFormValid(form: PatientFormState): boolean {
  return (
    form.name.trim().length >= 2 &&
    Boolean(form.gender) &&
    form.age !== '' &&
    Number(form.age) >= 0 &&
    form.address.trim().length >= 2 &&
    !mobileError(form.phone, true) &&
    !mobileError(form.whatsapp) &&
    !mobileError(form.emergencyPhone) &&
    !cnicError(form.cnic)
  );
}

const BLOOD_GROUPS = ['', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

function PatientOption({ p }: { p: PatientView }) {
  return (
    <>
      <Typography fontWeight={900} fontSize={13} sx={{ width: 56, color: 'primary.main', flexShrink: 0 }}>
        {p.mrNumber}
      </Typography>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography fontSize={13.5} fontWeight={600} noWrap>
          {patientDisplayName(p)}
        </Typography>
        <Typography fontSize={12} color="text.secondary" noWrap>
          {[ageLabel(p), p.gender, p.phone, p.cnic ? `CNIC ${formatCnic(p.cnic)}` : ''].filter(Boolean).join(' · ')}
        </Typography>
      </Box>
    </>
  );
}

/** Address: type a new one, or search and pick one already used (most used first). */
function AddressField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const q = useDebounce(value.trim(), 200);
  const { data = [], isFetching } = useQuery({
    queryKey: ['patients', 'addresses', q],
    queryFn: () => api<string[]>(`/api/patients/addresses?q=${encodeURIComponent(q)}`),
    staleTime: 60_000,
  });
  // Hide the list when what is typed is already exactly one of the options.
  const options = data.some((a) => a.toLowerCase() === value.trim().toLowerCase()) && data.length === 1 ? [] : data;
  return (
    <Autocomplete<string, false, false, true>
      freeSolo
      fullWidth
      options={options}
      filterOptions={(x) => x}
      loading={isFetching}
      inputValue={value}
      onInputChange={(_, v, reason) => {
        if (reason !== 'reset') onChange(v);
      }}
      onChange={(_, v) => onChange(v ?? '')}
      renderInput={(params) => <TextField {...params} required label="Address" placeholder="Type or pick, e.g. Bhera" />}
    />
  );
}

/**
 * The patient form. With `onSelect`, "Full name" searches as you type (name, phone, MR or CNIC)
 * and picking a patient fills every field; a typed phone also lists family members already registered.
 */
export function PatientFields({
  form,
  setForm,
  selected,
  onSelect,
  autoFocus,
  compact,
}: {
  form: PatientFormState;
  setForm: (updater: (f: PatientFormState) => PatientFormState) => void;
  /** Existing patient whose data is in the form (null = new patient). */
  selected?: PatientView | null;
  /** Turns on search. Called with the picked patient, or null for "new patient". */
  onSelect?: (p: PatientView | null) => void;
  autoFocus?: boolean;
  /** Narrow column (Issue Token): two-column grids only. */
  compact?: boolean;
}) {
  const theme = useTheme();
  const searchable = Boolean(onSelect);
  // Open the extra fields when the patient already has something in them.
  const [showMore, setShowMore] = useState(() => Boolean(form.whatsapp || form.bloodGroup || form.allergies || form.chronicConditions || form.emergencyName || form.emergencyPhone || form.notes));
  const set = <K extends keyof PatientFormState>(key: K, value: PatientFormState[K]) => setForm((f) => ({ ...f, [key]: value }));

  // Name search (only while entering a new patient).
  const nameQ = useDebounce(form.name.trim(), 250);
  const nameSearch = useQuery({
    queryKey: ['patients', 'pick', nameQ],
    queryFn: () => api<PatientView[]>(`/api/patients?q=${encodeURIComponent(nameQ)}&limit=15`),
    enabled: searchable && !selected && nameQ.length >= 2,
  });

  // Same phone = same family: show who is already registered on it.
  const phoneDigits = form.phone.replace(/\D/g, '');
  const phoneQ = useDebounce(phoneDigits.length >= 7 ? phoneDigits : '', 350);
  const { data: family = [] } = useQuery({
    queryKey: ['patients', 'dup', phoneQ],
    queryFn: () => api<PatientView[]>(`/api/patients?q=${encodeURIComponent(phoneQ)}&limit=8`),
    enabled: searchable && !selected && phoneQ.length > 0,
  });

  const three = compact ? { xs: '1fr 1fr', sm: '90px 110px minmax(0, 1fr)' } : { xs: '1fr 1fr', sm: '100px 120px minmax(0, 1fr)' };

  return (
    <Stack spacing={2}>
      {searchable && selected && (
        <Stack
          direction="row"
          alignItems="center"
          spacing={1}
          sx={{ p: 1, pl: 1.5, borderRadius: 2, bgcolor: alpha(theme.palette.success.main, 0.08), border: '1px solid', borderColor: alpha(theme.palette.success.main, 0.3) }}
        >
          <Chip label={`MR ${selected.mrNumber}`} color="success" size="small" sx={{ fontWeight: 800 }} />
          <Typography variant="body2" fontWeight={600} sx={{ flex: 1, minWidth: 0 }} noWrap>
            Existing patient{selected.credit?.currentBalance ? ` · khata Rs ${selected.credit.currentBalance}` : ''}. Changes you make are saved to the record.
          </Typography>
          <Button size="small" onClick={() => onSelect!(null)}>
            New patient
          </Button>
        </Stack>
      )}

      <GenderRadioGroup required value={form.gender} onChange={(v) => set('gender', v)} />

      {searchable && !selected ? (
        <Autocomplete<PatientView, false, false, true>
          freeSolo
          options={nameSearch.data ?? []}
          filterOptions={(x) => x}
          loading={nameSearch.isFetching}
          inputValue={form.name}
          onInputChange={(_, v, reason) => {
            if (reason !== 'reset') set('name', v);
          }}
          onChange={(_, v) => {
            if (v && typeof v !== 'string') onSelect!(v);
          }}
          getOptionLabel={(p) => (typeof p === 'string' ? p : p.name)}
          isOptionEqualToValue={(a, b) => a._id === b._id}
          renderOption={(props, p) => {
            const { key, ...rest } = props as typeof props & { key: string };
            return (
              <Box component="li" key={key} {...rest} sx={{ display: 'flex', gap: 1.5 }}>
                <PatientOption p={p} />
              </Box>
            );
          }}
          renderInput={(params) => (
            <TextField
              {...params}
              autoFocus={autoFocus}
              required
              label="Patient full name"
              placeholder="Type to search: name, phone, MR or CNIC"
              helperText={nameQ.length >= 2 && !nameSearch.isFetching && (nameSearch.data?.length ?? 0) === 0 ? 'No match: fill in the form to register a new patient.' : 'Pick from the list for an existing patient, or keep typing for a new one.'}
              InputProps={{
                ...params.InputProps,
                endAdornment: (
                  <>
                    {nameSearch.isFetching ? <CircularProgress color="inherit" size={16} /> : null}
                    {params.InputProps.endAdornment}
                  </>
                ),
              }}
            />
          )}
        />
      ) : (
        <TextField fullWidth autoFocus={autoFocus} label="Patient full name" required value={form.name} onChange={(e) => set('name', e.target.value)} />
      )}

      <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: '120px minmax(0, 1fr)' } }}>
        <TextField select fullWidth label="Relation" value={form.guardianRelation} onChange={(e) => set('guardianRelation', e.target.value as PatientFormState['guardianRelation'])}>
          <MenuItem value="">None</MenuItem>
          <MenuItem value="S/O">S/O</MenuItem>
          <MenuItem value="D/O">D/O</MenuItem>
          <MenuItem value="W/O">W/O</MenuItem>
          <MenuItem value="B/O">B/O</MenuItem>
        </TextField>
        <TextField fullWidth label="Father / husband / guardian name" value={form.guardianName} onChange={(e) => set('guardianName', e.target.value)} />
      </Box>

      <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: three, alignItems: 'start' }}>
        <TextField fullWidth required label="Age" type="number" slotProps={{ htmlInput: { min: 0, max: 150 } }} value={form.age} onChange={(e) => set('age', e.target.value)} />
        <TextField select fullWidth label="Unit" value={form.ageUnit} onChange={(e) => set('ageUnit', e.target.value as PatientFormState['ageUnit'])}>
          <MenuItem value="years">Years</MenuItem>
          <MenuItem value="months">Months</MenuItem>
          <MenuItem value="days">Days</MenuItem>
        </TextField>
        <PhoneField fullWidth required label="Mobile" value={form.phone} onChange={(v) => set('phone', v)} sx={{ gridColumn: { xs: '1 / -1', sm: 'auto' } }} />
      </Box>

      {searchable && !selected && family.length > 0 && (
        <Box sx={{ border: '1px solid', borderColor: alpha(theme.palette.warning.main, 0.4), bgcolor: alpha(theme.palette.warning.main, 0.06), borderRadius: 2, p: 1 }}>
          <Stack direction="row" alignItems="center" spacing={1} sx={{ px: 1, pb: 0.5 }}>
            <PersonSearchOutlinedIcon fontSize="small" color="warning" />
            <Typography variant="caption" fontWeight={700}>
              Already registered on this number? Pick the patient, or carry on to add a new family member:
            </Typography>
          </Stack>
          <List dense disablePadding>
            {family.map((m) => (
              <ListItemButton key={m._id} onClick={() => onSelect!(m)} sx={{ borderRadius: 1.5 }}>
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
        <CnicField fullWidth label="CNIC (optional)" value={form.cnic} onChange={(v) => set('cnic', v)} />
        <AddressField value={form.address} onChange={(v) => set('address', v)} />
      </Box>

      {!showMore ? (
        <Button size="small" onClick={() => setShowMore(true)} sx={{ alignSelf: 'flex-start' }}>
          + WhatsApp, blood group, allergies, emergency contact
        </Button>
      ) : (
        <>
          <PhoneField fullWidth label="WhatsApp (optional)" value={form.whatsapp} onChange={(v) => set('whatsapp', v)} />
          <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: compact ? { xs: '1fr', sm: '110px 1fr' } : { xs: '1fr', sm: '120px 1fr 1fr' } }}>
            <TextField select fullWidth label="Blood group" value={form.bloodGroup} onChange={(e) => set('bloodGroup', e.target.value)}>
              {BLOOD_GROUPS.map((g) => (
                <MenuItem key={g || 'none'} value={g}>
                  {g || 'Unknown'}
                </MenuItem>
              ))}
            </TextField>
            <TextField fullWidth label="Allergies" value={form.allergies} onChange={(e) => set('allergies', e.target.value)} />
            <TextField fullWidth label="Chronic conditions" value={form.chronicConditions} onChange={(e) => set('chronicConditions', e.target.value)} sx={compact ? { gridColumn: '1 / -1' } : undefined} />
          </Box>
          <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' } }}>
            <TextField fullWidth label="Emergency contact name" value={form.emergencyName} onChange={(e) => set('emergencyName', e.target.value)} />
            <PhoneField fullWidth label="Emergency contact mobile" value={form.emergencyPhone} onChange={(v) => set('emergencyPhone', v)} />
          </Box>
          <TextField fullWidth multiline minRows={2} label="Notes" value={form.notes} onChange={(e) => set('notes', e.target.value)} />
        </>
      )}
    </Stack>
  );
}
