'use client';

import { guessNarrativeType, NARRATIVE_LABEL, NARRATIVE_TYPES } from '@/lib/labNarrative';
import AddOutlinedIcon from '@mui/icons-material/AddOutlined';
import ArrowDownwardIcon from '@mui/icons-material/ArrowDownward';
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  FormControlLabel,
  IconButton,
  MenuItem,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { FormDialogTitle, SubmitButton, dialogActionsSx, dialogCancelBtnSx, dialogContentSx, dialogPaperProps } from '@/components/DialogUI';
import { showAppToast } from '@/components/AppToast';
import { SearchField } from '@/components/TableUI';
import { api, errorMessage } from '@/lib/api-client';
import type { ServiceView } from '@/lib/client-types';
import { AGE_UNITS, type AgeBand, type LabParameter, type Range } from '@/lib/lab';

type RangeKey = 'all' | 'male' | 'female' | 'child';
const RANGE_KEYS: { key: RangeKey; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'male', label: 'Male' },
  { key: 'female', label: 'Female' },
  { key: 'child', label: 'Child <12' },
];

const num = (v: string) => (v.trim() === '' || !Number.isFinite(Number(v)) ? null : Number(v));
const str = (v?: number | null) => (v == null ? '' : String(v));

export type LabServiceSetup = ServiceView & {
  parameters?: LabParameter[];
  reportFormat?: string;
  specimen?: string;
  method?: string;
  reportNote?: string;
  turnaroundHours?: number;
  narrativeType?: string;
};

const TYPE_LABEL: Record<LabParameter['input'], string> = { number: 'Number', text: 'Text / choice', heading: 'Heading' };

/** Age / gender bands of one parameter (ESR by age, Calcium for newborns…). */
function BandsEditor({ bands, onChange }: { bands: AgeBand[]; onChange: (b: AgeBand[]) => void }) {
  const set = (i: number, patch: Partial<AgeBand>) => onChange(bands.map((b, j) => (j === i ? { ...b, ...patch } : b)));
  return (
    <Box>
      <Typography variant="caption" color="text.secondary" fontWeight={700}>
        Ranges by age (checked first, top to bottom; the first that fits the patient is used)
      </Typography>
      <Stack spacing={0.75} sx={{ mt: 0.5 }}>
        {bands.map((b, i) => (
          <Stack key={i} direction="row" spacing={0.75} alignItems="center" flexWrap="wrap" useFlexGap>
            <TextField size="small" label="Label" value={b.label ?? ''} onChange={(e) => set(i, { label: e.target.value })} sx={{ width: 170 }} placeholder="Women over 50" />
            <TextField size="small" select label="Sex" value={b.gender ?? ''} onChange={(e) => set(i, { gender: e.target.value as AgeBand['gender'] })} sx={{ width: 100 }}>
              <MenuItem value="">Any</MenuItem>
              <MenuItem value="male">Male</MenuItem>
              <MenuItem value="female">Female</MenuItem>
            </TextField>
            <TextField size="small" label="Age from" value={str(b.ageFrom)} onChange={(e) => set(i, { ageFrom: num(e.target.value) })} sx={{ width: 85 }} slotProps={{ htmlInput: { inputMode: 'decimal' } }} />
            <TextField size="small" label="to (under)" value={str(b.ageTo)} onChange={(e) => set(i, { ageTo: num(e.target.value) })} sx={{ width: 85 }} slotProps={{ htmlInput: { inputMode: 'decimal' } }} />
            <TextField size="small" select label="Unit" value={b.ageUnit} onChange={(e) => set(i, { ageUnit: e.target.value as AgeBand['ageUnit'] })} sx={{ width: 100 }}>
              {AGE_UNITS.map((u) => (
                <MenuItem key={u} value={u}>
                  {u}
                </MenuItem>
              ))}
            </TextField>
            <TextField size="small" label="Low" value={str(b.low)} onChange={(e) => set(i, { low: num(e.target.value) })} sx={{ width: 80 }} slotProps={{ htmlInput: { inputMode: 'decimal' } }} />
            <TextField size="small" label="High" value={str(b.high)} onChange={(e) => set(i, { high: num(e.target.value) })} sx={{ width: 80 }} slotProps={{ htmlInput: { inputMode: 'decimal' } }} />
            <IconButton size="small" color="error" onClick={() => onChange(bands.filter((_, j) => j !== i))} aria-label="Remove age range">
              <DeleteOutlineIcon fontSize="small" />
            </IconButton>
          </Stack>
        ))}
      </Stack>
      <Button size="small" startIcon={<AddOutlinedIcon />} sx={{ mt: 0.5 }} onClick={() => onChange([...bands, { label: '', gender: '', ageFrom: null, ageTo: null, ageUnit: 'years', low: null, high: null }])}>
        Age range
      </Button>
    </Box>
  );
}

/**
 * Report setup of one lab / radiology test: parameters, units, normal ranges
 * (all / male / female / child, plus age bands), section headings, result
 * choices, printed range text and the note printed under the results.
 * Owner and manager only (the server checks).
 */
export function ParametersDialog({ service, onClose }: { service: LabServiceSetup; onClose: () => void }) {
  const theme = useTheme();
  const qc = useQueryClient();
  const [format, setFormat] = useState(service.reportFormat ?? (service.category === 'radiology' ? 'narrative' : 'numeric'));
  const [specimen, setSpecimen] = useState(service.specimen ?? '');
  const [method, setMethod] = useState(service.method ?? '');
  const [reportNote, setReportNote] = useState(service.reportNote ?? '');
  const [tat, setTat] = useState(str(service.turnaroundHours));
  const [narrativeType, setNarrativeType] = useState<string>(service.narrativeType ?? guessNarrativeType(service.name));
  const [params, setParams] = useState<LabParameter[]>(service.parameters ?? []);
  const [open, setOpen] = useState<Record<number, boolean>>({});
  // Choices are typed as "Negative, Positive"; kept as text while editing.
  const [choiceText, setChoiceText] = useState<Record<number, string>>(() => Object.fromEntries((service.parameters ?? []).map((p, i) => [i, (p.options ?? []).join(', ')])));

  const setParam = (i: number, patch: Partial<LabParameter>) => setParams((ps) => ps.map((p, j) => (j === i ? { ...p, ...patch } : p)));
  const setRange = (i: number, key: RangeKey, side: keyof Range, value: string) =>
    setParams((ps) => ps.map((p, j) => (j === i ? { ...p, ranges: { ...p.ranges, [key]: { ...(p.ranges?.[key] ?? {}), [side]: num(value) } } } : p)));
  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= params.length) return;
    const swap = <T,>(arr: T[]) => arr.map((x, k) => (k === i ? arr[j] : k === j ? arr[i] : x));
    setParams(swap(params));
    setChoiceText((c) => ({ ...c, [i]: c[j] ?? '', [j]: c[i] ?? '' }));
    setOpen((o) => ({ ...o, [i]: !!o[j], [j]: !!o[i] }));
  };
  const remove = (i: number) => {
    const shift = <T,>(rec: Record<number, T>) => Object.fromEntries(Object.entries(rec).filter(([k]) => +k !== i).map(([k, v]) => [+k > i ? +k - 1 : +k, v])) as Record<number, T>;
    setParams((ps) => ps.filter((_, j) => j !== i));
    setChoiceText(shift);
    setOpen(shift);
  };
  const add = (input: LabParameter['input']) => setParams((ps) => [...ps, { key: `p${Date.now()}`, name: '', unit: '', input, ranges: {} }]);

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
          method: method.trim(),
          reportNote: reportNote.trim(),
          ...(format === 'narrative' ? { narrativeType } : {}),
          turnaroundHours: tat === '' ? undefined : Number(tat),
          parameters: params
            .map((p, i) => {
              const options = (choiceText[i] ?? '')
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean);
              const bands = (p.bands ?? []).filter((b) => b.low != null || b.high != null);
              return {
                ...p,
                key: p.key || `p${i + 1}`,
                name: p.name.trim(),
                rangeLabel: p.rangeLabel?.trim() || undefined,
                normalText: p.normalText?.trim() || undefined,
                options: p.input === 'text' && options.length ? options : undefined,
                bands: p.input === 'number' && bands.length ? bands : undefined,
              };
            })
            .filter((p) => p.name),
        },
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['services'] });
      void qc.invalidateQueries({ queryKey: ['lab-order'] });
      showAppToast({ type: 'success', message: 'Test saved' });
      onClose();
    },
  });

  const cell = { width: 130 } as const;
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="lg" PaperProps={dialogPaperProps}>
      <FormDialogTitle title={`${service.name}: report setup`} subtitle="Parameters, units and normal ranges. The lab screen flags High / Low from these. Changes apply to reports saved from now on." />
      <DialogContent sx={dialogContentSx}>
        <Stack spacing={2} sx={{ pt: 0.5 }}>
          {save.isError && <Alert severity="error">{errorMessage(save.error)}</Alert>}
          <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: format === 'narrative' ? '1fr 1fr 1.3fr 1.3fr 0.8fr' : '1fr 1.3fr 1.3fr 0.8fr' } }}>
            <TextField select label="Report type" value={format} onChange={(e) => setFormat(e.target.value)}>
              <MenuItem value="numeric">Results table</MenuItem>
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
            <TextField label="Specimen" value={specimen} onChange={(e) => setSpecimen(e.target.value)} placeholder="Clotted blood, EDTA blood, Urine…" />
            <TextField label="Method" value={method} onChange={(e) => setMethod(e.target.value)} placeholder="Spectrophotometric, ICT, FIA…" />
            <TextField label="Turnaround (hours)" type="number" value={tat} onChange={(e) => setTat(e.target.value)} />
          </Box>

          {format === 'numeric' && (
            <Box sx={{ overflowX: 'auto' }}>
              <Box sx={{ minWidth: 1180 }}>
                <Stack direction="row" spacing={1} sx={{ px: 0.5, pb: 0.5, color: 'text.secondary', fontSize: 11, fontWeight: 800, textTransform: 'uppercase' }}>
                  <Box sx={{ width: 56 }} />
                  <Box sx={{ width: 190 }}>Parameter</Box>
                  <Box sx={{ width: 90 }}>Unit</Box>
                  <Box sx={{ width: 120 }}>Type</Box>
                  {RANGE_KEYS.map((r) => (
                    <Box key={r.key} sx={cell}>
                      {r.label} low–high
                    </Box>
                  ))}
                  <Box sx={{ ...cell, color: 'error.main' }}>Critical below–above</Box>
                </Stack>
                <Stack spacing={0.75}>
                  {params.map((p, i) => {
                    const extras = [p.bands?.length ? `${p.bands.length} age range${p.bands.length === 1 ? '' : 's'}` : '', p.rangeLabel ? 'printed text' : '', choiceText[i]?.trim() ? 'choices' : '']
                      .filter(Boolean)
                      .join(' · ');
                    return (
                      <Box key={i} sx={{ borderRadius: 2, bgcolor: p.input === 'heading' ? alpha(theme.palette.primary.main, 0.06) : open[i] ? alpha(theme.palette.text.primary, 0.03) : undefined, p: 0.5 }}>
                        <Stack direction="row" spacing={1} alignItems="center">
                          <Stack direction="row" sx={{ width: 56 }}>
                            <IconButton size="small" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Move up">
                              <ArrowUpwardIcon sx={{ fontSize: 16 }} />
                            </IconButton>
                            <IconButton size="small" disabled={i === params.length - 1} onClick={() => move(i, 1)} aria-label="Move down">
                              <ArrowDownwardIcon sx={{ fontSize: 16 }} />
                            </IconButton>
                          </Stack>
                          <TextField
                            size="small"
                            sx={{ width: p.input === 'heading' ? 410 : 190, '& input': { fontWeight: p.input === 'heading' ? 800 : 400, textTransform: p.input === 'heading' ? 'uppercase' : 'none' } }}
                            value={p.name}
                            onChange={(e) => setParam(i, { name: e.target.value })}
                            placeholder={p.input === 'heading' ? 'PHYSICAL EXAMINATION' : 'Haemoglobin'}
                          />
                          {p.input !== 'heading' && <TextField size="small" sx={{ width: 90 }} value={p.unit ?? ''} onChange={(e) => setParam(i, { unit: e.target.value })} placeholder="g/dL" />}
                          <TextField size="small" select sx={{ width: 120 }} value={p.input} onChange={(e) => setParam(i, { input: e.target.value as LabParameter['input'] })}>
                            {(Object.keys(TYPE_LABEL) as LabParameter['input'][]).map((t) => (
                              <MenuItem key={t} value={t}>
                                {TYPE_LABEL[t]}
                              </MenuItem>
                            ))}
                          </TextField>
                          {p.input === 'number' && (
                            <>
                              {RANGE_KEYS.map((r) => (
                                <Stack key={r.key} direction="row" spacing={0.5} sx={cell}>
                                  <TextField size="small" value={str(p.ranges?.[r.key]?.low)} onChange={(e) => setRange(i, r.key, 'low', e.target.value)} slotProps={{ htmlInput: { inputMode: 'decimal', 'aria-label': `${r.label} low` } }} />
                                  <TextField size="small" value={str(p.ranges?.[r.key]?.high)} onChange={(e) => setRange(i, r.key, 'high', e.target.value)} slotProps={{ htmlInput: { inputMode: 'decimal', 'aria-label': `${r.label} high` } }} />
                                </Stack>
                              ))}
                              <Stack direction="row" spacing={0.5} sx={cell}>
                                <TextField size="small" color="error" value={str(p.critical?.low)} onChange={(e) => setParam(i, { critical: { ...(p.critical ?? {}), low: num(e.target.value) } })} slotProps={{ htmlInput: { inputMode: 'decimal' } }} />
                                <TextField size="small" color="error" value={str(p.critical?.high)} onChange={(e) => setParam(i, { critical: { ...(p.critical ?? {}), high: num(e.target.value) } })} slotProps={{ htmlInput: { inputMode: 'decimal' } }} />
                              </Stack>
                            </>
                          )}
                          {p.input === 'text' && (
                            <TextField size="small" sx={{ width: 4 * 130 + 3 * 8 }} label="Normal result" value={p.normalText ?? ''} onChange={(e) => setParam(i, { normalText: e.target.value })} placeholder="Negative (anything else is marked Abnormal)" />
                          )}
                          <Box sx={{ flex: 1 }} />
                          {p.input !== 'heading' && (
                            <Tooltip title="Printed range text, age ranges, result choices">
                              <Button size="small" onClick={() => setOpen((o) => ({ ...o, [i]: !o[i] }))} endIcon={<ExpandMoreIcon sx={{ transform: open[i] ? 'rotate(180deg)' : 'none' }} />} sx={{ whiteSpace: 'nowrap', minWidth: 0 }}>
                                {extras || 'More'}
                              </Button>
                            </Tooltip>
                          )}
                          <IconButton size="small" color="error" onClick={() => remove(i)} aria-label="Remove parameter">
                            <DeleteOutlineIcon fontSize="small" />
                          </IconButton>
                        </Stack>
                        {open[i] && p.input !== 'heading' && (
                          <Stack spacing={1.5} sx={{ pl: 8, pr: 1, py: 1.25 }}>
                            <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' } }}>
                              <TextField
                                size="small"
                                multiline
                                minRows={2}
                                label="Printed normal range (optional)"
                                value={p.rangeLabel ?? ''}
                                onChange={(e) => setParam(i, { rangeLabel: e.target.value })}
                                placeholder={'Desirable: < 200\nBorderline high: 200 – 239\nHigh: > 239'}
                                helperText="Shown on the report instead of the numbers. One line each. The numbers above still decide High / Low."
                              />
                              {p.input === 'text' ? (
                                <TextField
                                  size="small"
                                  label="Result choices"
                                  value={choiceText[i] ?? ''}
                                  onChange={(e) => setChoiceText((c) => ({ ...c, [i]: e.target.value }))}
                                  placeholder="Negative, Positive, Borderline"
                                  helperText="Comma-separated. The lab picks one, or types something else."
                                />
                              ) : (
                                <Box />
                              )}
                            </Box>
                            {p.input === 'number' && <BandsEditor bands={p.bands ?? []} onChange={(bands) => setParam(i, { bands })} />}
                          </Stack>
                        )}
                      </Box>
                    );
                  })}
                </Stack>
                <Stack direction="row" spacing={1} sx={{ mt: 1 }}>
                  <Button size="small" startIcon={<AddOutlinedIcon />} onClick={() => add('number')}>
                    Parameter
                  </Button>
                  <Button size="small" startIcon={<AddOutlinedIcon />} onClick={() => add('heading')}>
                    Heading
                  </Button>
                </Stack>
              </Box>
            </Box>
          )}
          <TextField
            label="Note printed under the results (optional)"
            multiline
            minRows={2}
            value={reportNote}
            onChange={(e) => setReportNote(e.target.value)}
            placeholder="Interpretation, method notes, e.g. 'A positive result should be confirmed by ELISA.'"
          />
          <Typography variant="caption" color="text.secondary">
            Range used for a patient: a matching age range first, then the child range (under 12), then male / female, then All. Critical limits: a value below / above them is marked CRITICAL and the lab must note who was informed.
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

type CatalogItem = { key: string; set: 'full' | 'starter'; name: string; section: string; specimen: string; price: number; outsourced: boolean; stdRange: boolean; parameterCount: number };

/** One-click import of ready-made tests with their parameters, ranges and prices. */
export function ImportTestsDialog({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const { data = [], isLoading } = useQuery({ queryKey: ['lab-catalog'], queryFn: () => api<CatalogItem[]>('/api/lab/catalog') });
  const [set, setSet] = useState<'full' | 'starter'>('full');
  const [search, setSearch] = useState('');
  const [picked, setPicked] = useState<Record<string, string>>({});
  const [overwrite, setOverwrite] = useState(false);
  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.filter((t) => t.set === set && (!q || t.name.toLowerCase().includes(q)));
  }, [data, set, search]);
  const sections = useMemo(() => [...new Set(shown.map((t) => t.section))], [shown]);
  const toggle = (t: CatalogItem, on: boolean) =>
    setPicked((p) => {
      const next = { ...p };
      if (on) next[t.key] = t.price ? String(t.price) : '';
      else delete next[t.key];
      return next;
    });
  const count = Object.keys(picked).length;

  const imp = useMutation({
    mutationFn: () => api<{ added: number; updated: number; skipped: number }>('/api/lab/catalog', { body: { overwrite, tests: Object.entries(picked).map(([key, price]) => ({ key, price: Number(price || 0) })) } }),
    onSuccess: (r) => {
      void qc.invalidateQueries({ queryKey: ['services'] });
      showAppToast({ type: 'success', message: [`${r.added} added`, r.updated ? `${r.updated} updated` : '', r.skipped ? `${r.skipped} already set up (kept)` : ''].filter(Boolean).join(', ') });
      onClose();
    },
  });
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="md" PaperProps={dialogPaperProps}>
      <FormDialogTitle title="Add common tests" subtitle="Ready-made tests with units, male / female / child ranges and prices. Tick the ones your lab does; change prices here or later." />
      <DialogContent sx={dialogContentSx}>
        {imp.isError && (
          <Alert severity="error" sx={{ mb: 1.5 }}>
            {errorMessage(imp.error)}
          </Alert>
        )}
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} alignItems={{ sm: 'center' }} sx={{ mb: 1.5 }}>
          <TextField select size="small" value={set} onChange={(e) => setSet(e.target.value as 'full' | 'starter')} sx={{ minWidth: 260 }}>
            <MenuItem value="full">Full list ({data.filter((t) => t.set === 'full').length} tests, with prices)</MenuItem>
            <MenuItem value="starter">Short list ({data.filter((t) => t.set === 'starter').length} basic tests, no prices)</MenuItem>
          </TextField>
          <Box sx={{ flex: 1 }}>
            <SearchField value={search} onChange={setSearch} placeholder="Search tests" />
          </Box>
        </Stack>
        {isLoading && <Typography color="text.secondary">Loading…</Typography>}
        <Stack spacing={2}>
          {sections.map((sec) => {
            const tests = shown.filter((t) => t.section === sec);
            const allOn = tests.every((t) => t.key in picked);
            return (
              <Box key={sec}>
                <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 0.5 }}>
                  <Typography fontWeight={800} fontSize={13} sx={{ textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                    {sec}
                  </Typography>
                  <Button size="small" onClick={() => tests.forEach((t) => toggle(t, !allOn))}>
                    {allOn ? 'Untick all' : 'Tick all'}
                  </Button>
                </Stack>
                <Stack spacing={0.25}>
                  {tests.map((t) => (
                    <Stack key={t.key} direction="row" alignItems="center" spacing={1}>
                      <Checkbox checked={t.key in picked} onChange={(e) => toggle(t, e.target.checked)} />
                      <Box sx={{ flex: 1, minWidth: 0 }}>
                        <Typography fontWeight={700} fontSize={14}>
                          {t.name}
                          {t.outsourced && <Chip size="small" label="Sent out" variant="outlined" sx={{ ml: 1, height: 18, fontSize: 10 }} />}
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          {t.parameterCount} parameter{t.parameterCount === 1 ? '' : 's'} · {t.specimen}
                          {t.price ? ` · Rs ${t.price.toLocaleString('en-PK')}` : ''}
                          {t.stdRange ? ' · common adult range' : ''}
                        </Typography>
                      </Box>
                      {t.key in picked && (
                        <TextField size="small" label="Price" type="number" value={picked[t.key]} onChange={(e) => setPicked((p) => ({ ...p, [t.key]: e.target.value }))} sx={{ width: 110 }} />
                      )}
                    </Stack>
                  ))}
                </Stack>
              </Box>
            );
          })}
        </Stack>
      </DialogContent>
      <DialogActions sx={dialogActionsSx}>
        <FormControlLabel
          sx={{ mr: 'auto', ml: 0 }}
          control={<Checkbox size="small" checked={overwrite} onChange={(e) => setOverwrite(e.target.checked)} />}
          label={<Typography variant="body2">Also replace ranges of tests I already set up (prices are kept)</Typography>}
        />
        <Button onClick={onClose} sx={dialogCancelBtnSx}>
          Cancel
        </Button>
        <SubmitButton loading={imp.isPending} disabled={count === 0} onClick={() => imp.mutate()}>
          Add {count || ''} test{count === 1 ? '' : 's'}
        </SubmitButton>
      </DialogActions>
    </Dialog>
  );
}
