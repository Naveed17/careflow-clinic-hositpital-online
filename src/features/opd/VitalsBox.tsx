'use client';

import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import { Alert, Box, Button, IconButton, Stack, TextField, Tooltip, Typography } from '@mui/material';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { showAppToast } from '@/components/AppToast';
import { api, errorMessage } from '@/lib/api-client';
import type { TokenView } from '@/lib/client-types';

type Vitals = NonNullable<TokenView['vitals']>;
const FIELDS: { key: keyof Vitals; label: string; unit: string; text?: boolean }[] = [
  { key: 'bp', label: 'BP', unit: 'mmHg', text: true },
  { key: 'pulse', label: 'Pulse', unit: '/min' },
  { key: 'temp', label: 'Temp', unit: '°F' },
  { key: 'spo2', label: 'SpO₂', unit: '%' },
  { key: 'sugar', label: 'Sugar', unit: 'mg/dL' },
  { key: 'weight', label: 'Weight', unit: 'kg' },
  { key: 'height', label: 'Height', unit: 'cm' },
];

/** Vitals on an OPD token: nurse / reception fill them before the doctor sees the patient. */
export function VitalsBox({ token, disabled }: { token: TokenView; disabled?: boolean }) {
  const qc = useQueryClient();
  const v = token.vitals ?? {};
  const [edit, setEdit] = useState<Record<string, string> | null>(null);
  const save = useMutation({
    mutationFn: () =>
      api(`/api/tokens/${token._id}/vitals`, {
        method: 'PATCH',
        body: Object.fromEntries(
          FIELDS.filter((f) => edit![f.key]?.trim()).map((f) => [f.key, f.text ? edit![f.key].trim() : Number(edit![f.key])]),
        ),
      }),
    onSuccess: () => {
      setEdit(null);
      void qc.invalidateQueries({ queryKey: ['token', token._id] });
      void qc.invalidateQueries({ queryKey: ['tokens'] });
      showAppToast({ type: 'success', message: 'Vitals saved' });
    },
  });
  const filled = FIELDS.filter((f) => v[f.key] !== undefined && v[f.key] !== null && v[f.key] !== '');

  if (edit) {
    return (
      <Box sx={{ p: 1.5, border: '1px solid', borderColor: 'primary.main', borderRadius: 2 }}>
        {save.isError && <Alert severity="error" sx={{ mb: 1 }}>{errorMessage(save.error)}</Alert>}
        <Box sx={{ display: 'grid', gap: 1, gridTemplateColumns: { xs: '1fr 1fr', sm: 'repeat(4, 1fr)' } }}>
          {FIELDS.map((f) => (
            <TextField
              key={f.key}
              size="small"
              label={`${f.label} (${f.unit})`}
              type={f.text ? 'text' : 'number'}
              placeholder={f.key === 'bp' ? '120/80' : undefined}
              value={edit[f.key] ?? ''}
              onChange={(e) => setEdit({ ...edit, [f.key]: e.target.value })}
            />
          ))}
        </Box>
        <Stack direction="row" spacing={1} justifyContent="flex-end" sx={{ mt: 1 }}>
          <Button size="small" onClick={() => setEdit(null)}>
            Cancel
          </Button>
          <Button size="small" variant="contained" disabled={save.isPending} onClick={() => save.mutate()}>
            Save vitals
          </Button>
        </Stack>
      </Box>
    );
  }
  return (
    <Stack direction="row" alignItems="center" spacing={1} sx={{ px: 1.5, py: 1, border: '1px dashed', borderColor: 'divider', borderRadius: 2 }}>
      <Typography variant="body2" fontWeight={700}>
        Vitals
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ flex: 1 }}>
        {filled.length ? filled.map((f) => `${f.label} ${v[f.key]}${f.text ? '' : ` ${f.unit}`}`).join(' · ') : 'Not taken yet'}
      </Typography>
      {!disabled && (
        <Tooltip title="Enter vitals">
          <IconButton size="small" onClick={() => setEdit(Object.fromEntries(FIELDS.map((f) => [f.key, v[f.key] !== undefined ? String(v[f.key]) : ''])))}>
            <EditOutlinedIcon fontSize="small" />
          </IconButton>
        </Tooltip>
      )}
    </Stack>
  );
}
