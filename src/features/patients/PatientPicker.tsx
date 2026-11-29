'use client';

import PersonAddAlt1OutlinedIcon from '@mui/icons-material/PersonAddAlt1Outlined';
import { Autocomplete, Box, Button, Stack, TextField, Typography } from '@mui/material';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useDebounce } from '@/hooks/useDebounce';
import { api } from '@/lib/api-client';
import type { PatientView } from '@/lib/client-types';
import { ageLabel, patientDisplayName } from '@/lib/opd';
import { PatientDialog } from './PatientDialog';

/**
 * Counter patient search: MR, phone (whole family), CNIC or name.
 * "New patient" opens the add form with what was typed.
 */
export function PatientPicker({
  value,
  onChange,
  autoFocus,
}: {
  value: PatientView | null;
  onChange: (p: PatientView | null) => void;
  autoFocus?: boolean;
}) {
  const [input, setInput] = useState('');
  const q = useDebounce(input, 250);
  const [adding, setAdding] = useState(false);
  const { data = [], isFetching } = useQuery({
    queryKey: ['patients', 'pick', q],
    queryFn: () => api<PatientView[]>(`/api/patients?q=${encodeURIComponent(q)}&limit=15`),
    enabled: q.trim().length >= 2,
  });

  const typedDigits = input.replace(/\D/g, '');
  const preset = typedDigits.length >= 7 ? { phone: typedDigits } : /[a-z]/i.test(input) ? { name: input.trim() } : {};

  return (
    <>
      <Stack direction="row" spacing={1} alignItems="flex-start">
        <Autocomplete
          fullWidth
          value={value}
          onChange={(_, v) => onChange(v)}
          inputValue={input}
          onInputChange={(_, v) => setInput(v)}
          options={value && !data.some((d) => d._id === value._id) ? [value, ...data] : data}
          loading={isFetching}
          filterOptions={(x) => x}
          getOptionLabel={(p) => `${patientDisplayName(p)} · MR ${p.mrNumber}`}
          isOptionEqualToValue={(a, b) => a._id === b._id}
          noOptionsText={q.trim().length < 2 ? 'Type phone, MR, CNIC or name' : 'No match. Add a new patient.'}
          renderOption={(props, p) => {
            const { key, ...rest } = props as typeof props & { key: string };
            return (
              <Box component="li" key={key} {...rest} sx={{ display: 'flex', gap: 1.5 }}>
                <Typography fontWeight={900} fontSize={13} sx={{ width: 56, color: 'primary.main' }}>
                  {p.mrNumber}
                </Typography>
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography fontSize={13.5} fontWeight={600} noWrap>
                    {patientDisplayName(p)}
                  </Typography>
                  <Typography fontSize={12} color="text.secondary" noWrap>
                    {[ageLabel(p), p.gender, p.phone].filter(Boolean).join(' · ')}
                  </Typography>
                </Box>
              </Box>
            );
          }}
          renderInput={(params) => <TextField {...params} label="Patient" autoFocus={autoFocus} placeholder="Phone, MR, CNIC or name" />}
        />
        <Button variant="outlined" onClick={() => setAdding(true)} sx={{ minWidth: 0, height: 56, px: 1.5, borderRadius: 2 }} title="New patient">
          <PersonAddAlt1OutlinedIcon />
        </Button>
      </Stack>
      {adding && (
        <PatientDialog
          open
          preset={preset}
          onClose={() => setAdding(false)}
          onSaved={(p) => {
            setAdding(false);
            onChange(p);
          }}
        />
      )}
    </>
  );
}
