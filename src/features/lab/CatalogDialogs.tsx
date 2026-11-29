'use client';

import { guessNarrativeType, NARRATIVE_LABEL, NARRATIVE_TYPES } from '@/lib/labNarrative';
import AddOutlinedIcon from '@mui/icons-material/AddOutlined';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  IconButton,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { FormDialogTitle, SubmitButton, dialogActionsSx, dialogCancelBtnSx, dialogContentSx, dialogPaperProps } from '@/components/DialogUI';
import { showAppToast } from '@/components/AppToast';
import { api, errorMessage } from '@/lib/api-client';
import type { ServiceView } from '@/lib/client-types';
import type { LabParameter, Range } from '@/lib/lab';

type RangeKey = 'all' | 'male' | 'female' | 'child';
const RANGE_KEYS: { key: RangeKey; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'male', label: 'Male' },
  { key: 'female', label: 'Female' },
  { key: 'child', label: 'Child <12' },
];

const num = (v: string) => (v.trim() === '' || !Number.isFinite(Number(v)) ? null : Number(v));
const str = (v?: number | null) => (v == null ? '' : String(v));

/** Report format, specimen and parameter ranges of one lab/radiology test. */
export function ParametersDialog({ service, onClose }: { service: ServiceView & { parameters?: LabParameter[]; reportFormat?: string; specimen?: string; turnaroundHours?: number; narrativeType?: string }; onClose: () => void }) {
  const qc = useQueryClient();
  const [format, setFormat] = useState(service.reportFormat ?? (service.category === 'radiology' ? 'narrative' : 'numeric'));
  const [specimen, setSpecimen] = useState(service.specimen ?? '');
  const [tat, setTat] = useState(str(service.turnaroundHours));
  const [narrativeType, setNarrativeType] = useState<string>(service.narrativeType ?? guessNarrativeType(service.name));
  const [params, setParams] = useState<LabParameter[]>(service.parameters ?? []);

  const setParam = (i: number, patch: Partial<LabParameter>) => setParams((ps) => ps.map((p, j) => (j === i ? { ...p, ...patch } : p)));
  const setRange = (i: number, key: RangeKey, side: keyof Range, value: string) =>
    setParams((ps) => ps.map((p, j) => (j === i ? { ...p, ranges: { ...p.ranges, [key]: { ...(p.ranges?.[key] ?? {}), [side]: num(value) } } } : p)));

  const save = useMutation({
    mutationFn: () =>
      api(`/api/services/${service._id}`, {
        method: 'PATCH',
        body: {
          name: service.name,
          shortName: service.shortName,
          category: service.category,
          price: service.price,
          earningDoctorId: service.earningDoctorId,
          isActive: service.isActive,
          reportFormat: format,
          specimen: specimen || undefined,
          ...(format === 'narrative' ? { narrativeType } : {}),
          turnaroundHours: tat === '' ? undefined : Number(tat),
          parameters: params.map((p, i) => ({ ...p, key: p.key || `p${i + 1}`, name: p.name.trim() })).filter((p) => p.name),
        },
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['services'] });
      showAppToast({ type: 'success', message: 'Test saved' });
      onClose();
    },
  });

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="lg" PaperProps={dialogPaperProps}>
      <FormDialogTitle title={`${service.name}: report setup`} subtitle="Parameters and normal ranges. The lab screen flags High/Low from these." />
      <DialogContent sx={dialogContentSx}>
        <Stack spacing={2} sx={{ pt: 0.5 }}>
          {save.isError && <Alert severity="error">{errorMessage(save.error)}</Alert>}
          <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: format === 'narrative' ? '1fr 1fr 1.5fr 1fr' : '1fr 1.5fr 1fr' } }}>
            <TextField select label="Report type" value={format} onChange={(e) => setFormat(e.target.value)}>
              <MenuItem value="numeric">Results table (numbers)</MenuItem>
              <MenuItem value="narrative">Written report (findings / impression)</MenuItem>
            </TextField>
            {format === 'narrative' && (
              <TextField select label="Template" value={narrativeType} onChange={(e) => setNarrativeType(e.target.value)}>
                {NARRATIVE_TYPES.map((t) => (
                  <MenuItem key={t} value={t}>
                    {NARRATIVE_LABEL[t]}
                  </MenuItem>
                ))}
              </TextField>
            )}
            <TextField label="Specimen" value={specimen} onChange={(e) => setSpecimen(e.target.value)} placeholder="Serum, EDTA blood, Urine…" />
            <TextField label="Turnaround (hours)" type="number" value={tat} onChange={(e) => setTat(e.target.value)} />
          </Box>

          {format === 'numeric' && (
            <Box sx={{ overflowX: 'auto' }}>
              <Box sx={{ minWidth: 1150 }}>
                <Stack direction="row" spacing={1} sx={{ px: 0.5, pb: 0.5, color: 'text.secondary', fontSize: 11, fontWeight: 800, textTransform: 'uppercase' }}>
                  <Box sx={{ width: 180 }}>Parameter</Box>
                  <Box sx={{ width: 90 }}>Unit</Box>
                  <Box sx={{ width: 100 }}>Type</Box>
                  {RANGE_KEYS.map((r) => (
                    <Box key={r.key} sx={{ width: 130 }}>
                      {r.label} low–high
                    </Box>
                  ))}
                  <Box sx={{ width: 130, color: 'error.main' }}>Critical below–above</Box>
                  <Box sx={{ width: 110 }}>Normal text / label</Box>
                </Stack>
                <Stack spacing={0.75}>
                  {params.map((p, i) => (
                    <Stack key={i} direction="row" spacing={1} alignItems="center">
                      <TextField size="small" sx={{ width: 180 }} value={p.name} onChange={(e) => setParam(i, { name: e.target.value })} placeholder="Hemoglobin" />
                      <TextField size="small" sx={{ width: 90 }} value={p.unit ?? ''} onChange={(e) => setParam(i, { unit: e.target.value })} placeholder="g/dL" />
                      <TextField size="small" select sx={{ width: 100 }} value={p.input} onChange={(e) => setParam(i, { input: e.target.value as LabParameter['input'] })}>
                        <MenuItem value="number">Number</MenuItem>
                        <MenuItem value="text">Text</MenuItem>
                      </TextField>
                      {RANGE_KEYS.map((r) => (
                        <Stack key={r.key} direction="row" spacing={0.5} sx={{ width: 130 }}>
                          <TextField size="small" value={str(p.ranges?.[r.key]?.low)} onChange={(e) => setRange(i, r.key, 'low', e.target.value)} disabled={p.input === 'text'} slotProps={{ htmlInput: { inputMode: 'decimal' } }} />
                          <TextField size="small" value={str(p.ranges?.[r.key]?.high)} onChange={(e) => setRange(i, r.key, 'high', e.target.value)} disabled={p.input === 'text'} slotProps={{ htmlInput: { inputMode: 'decimal' } }} />
                        </Stack>
                      ))}
                      <Stack direction="row" spacing={0.5} sx={{ width: 130 }}>
                        <TextField size="small" color="error" value={str(p.critical?.low)} onChange={(e) => setParam(i, { critical: { ...(p.critical ?? {}), low: num(e.target.value) } })} disabled={p.input === 'text'} slotProps={{ htmlInput: { inputMode: 'decimal' } }} />
                        <TextField size="small" color="error" value={str(p.critical?.high)} onChange={(e) => setParam(i, { critical: { ...(p.critical ?? {}), high: num(e.target.value) } })} disabled={p.input === 'text'} slotProps={{ htmlInput: { inputMode: 'decimal' } }} />
                      </Stack>
                      <TextField
                        size="small"
                        sx={{ width: 110 }}
                        value={p.input === 'text' ? (p.normalText ?? '') : (p.rangeLabel ?? '')}
                        onChange={(e) => setParam(i, p.input === 'text' ? { normalText: e.target.value } : { rangeLabel: e.target.value })}
                        placeholder={p.input === 'text' ? 'Negative' : '< 5.0'}
                      />
                      <IconButton size="small" color="error" onClick={() => setParams((ps) => ps.filter((_, j) => j !== i))} aria-label="Remove parameter">
                        <DeleteOutlineIcon fontSize="small" />
                      </IconButton>
                    </Stack>
                  ))}
                </Stack>
                <Button size="small" startIcon={<AddOutlinedIcon />} sx={{ mt: 1 }} onClick={() => setParams((ps) => [...ps, { key: `p${Date.now()}`, name: '', unit: '', input: 'number', ranges: {} }])}>
                  Add parameter
                </Button>
              </Box>
            </Box>
          )}
          <Typography variant="caption" color="text.secondary">
            Range used for a patient: child range (under 12) if filled, else male/female, else All. Critical limits: a value below / above them is marked CRITICAL and the lab must note who was informed.
          </Typography>
        </Stack>
      </DialogContent>
      <DialogActions sx={dialogActionsSx}>
        <Button onClick={onClose} sx={dialogCancelBtnSx}>
          Cancel
        </Button>
        <SubmitButton loading={save.isPending} onClick={() => save.mutate()}>
          Save
        </SubmitButton>
      </DialogActions>
    </Dialog>
  );
}

/** One-click import of CareFlow's common tests with their parameters. */
export function ImportTestsDialog({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const { data = [] } = useQuery({ queryKey: ['lab-catalog'], queryFn: () => api<{ key: string; name: string; specimen: string; parameterCount: number }[]>('/api/lab/catalog') });
  const [picked, setPicked] = useState<Record<string, string>>({});
  const imp = useMutation({
    mutationFn: () => api<{ added: number; skipped: number }>('/api/lab/catalog', { body: { tests: Object.entries(picked).map(([key, price]) => ({ key, price: Number(price || 0) })) } }),
    onSuccess: (r) => {
      void qc.invalidateQueries({ queryKey: ['services'] });
      showAppToast({ type: 'success', message: `${r.added} added${r.skipped ? `, ${r.skipped} already there` : ''}` });
      onClose();
    },
  });
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm" PaperProps={dialogPaperProps}>
      <FormDialogTitle title="Add common tests" subtitle="Ready-made tests with parameters and normal ranges. Tick and set your price." />
      <DialogContent sx={dialogContentSx}>
        {imp.isError && <Alert severity="error" sx={{ mb: 1.5 }}>{errorMessage(imp.error)}</Alert>}
        <Stack spacing={0.5}>
          {data.map((t) => (
            <Stack key={t.key} direction="row" alignItems="center" spacing={1}>
              <Checkbox
                checked={t.key in picked}
                onChange={(e) =>
                  setPicked((p) => {
                    const next = { ...p };
                    if (e.target.checked) next[t.key] = '';
                    else delete next[t.key];
                    return next;
                  })
                }
              />
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Typography fontWeight={700} fontSize={14}>
                  {t.name}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {t.parameterCount} parameter{t.parameterCount === 1 ? '' : 's'} · {t.specimen}
                </Typography>
              </Box>
              {t.key in picked && (
                <TextField size="small" label="Price" type="number" value={picked[t.key]} onChange={(e) => setPicked((p) => ({ ...p, [t.key]: e.target.value }))} sx={{ width: 110 }} />
              )}
            </Stack>
          ))}
        </Stack>
      </DialogContent>
      <DialogActions sx={dialogActionsSx}>
        <Button onClick={onClose} sx={dialogCancelBtnSx}>
          Cancel
        </Button>
        <SubmitButton loading={imp.isPending} disabled={Object.keys(picked).length === 0} onClick={() => imp.mutate()}>
          Add {Object.keys(picked).length || ''} test{Object.keys(picked).length === 1 ? '' : 's'}
        </SubmitButton>
      </DialogActions>
    </Dialog>
  );
}
