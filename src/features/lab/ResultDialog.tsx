'use client';

import AddOutlinedIcon from '@mui/icons-material/AddOutlined';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import PrintOutlinedIcon from '@mui/icons-material/PrintOutlined';
import TuneOutlinedIcon from '@mui/icons-material/TuneOutlined';
import VerifiedOutlinedIcon from '@mui/icons-material/VerifiedOutlined';
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  IconButton,
  MenuItem,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { FormDialogTitle, SubmitButton, dialogActionsSx, dialogCancelBtnSx, dialogContentSx, dialogPaperProps } from '@/components/DialogUI';
import { tableSx } from '@/components/TableUI';
import { showAppToast } from '@/components/AppToast';
import { useSession } from '@/app/_providers/SessionContext';
import { api, errorMessage } from '@/lib/api-client';
import { flagFor, isCritical, ORDER_STATUS_LABEL } from '@/lib/lab';
import { NARRATIVE_LABEL, NARRATIVE_TEMPLATES, NARRATIVE_TYPES, type NarrativeType } from '@/lib/labNarrative';
import { ageLabel } from '@/lib/opd';
import { formatPkDateTime } from '@/lib/tz';
import { useBusinessSettings, useServices } from '@/features/opd/queries';
import { ParametersDialog, type LabServiceSetup } from './CatalogDialogs';
import { printHtml } from '@/features/opd/printToken';
import { labReportHtml } from './printLabReport';
import { labNo, type LabOrderDetail } from './types';

type Measure = { label: string; value: string; unit: string };
const shortDate = (d?: string) => (d ? new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Asia/Karachi' }) : '');

function ResultForm({ detail, onClose }: { detail: LabOrderDetail; onClose: () => void }) {
  const theme = useTheme();
  const qc = useQueryClient();
  const user = useSession();
  const { data: business } = useBusinessSettings();
  const o = detail.order;
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(o.results.map((r) => [r.key, r.value ?? ''])));
  const narrative = o.reportFormat === 'narrative' || detail.parameters.length === 0;
  // New narrative report: start from the template for its type.
  const startType = (detail.narrativeType ?? 'other') as NarrativeType;
  const fresh = narrative && !o.findings && !o.impression && !(o.measurements?.length ?? 0);
  const tpl = NARRATIVE_TEMPLATES[startType];
  const [type, setType] = useState<NarrativeType>(startType);
  const [findings, setFindings] = useState(o.findings ?? (fresh ? tpl.findings : ''));
  const [impression, setImpression] = useState(o.impression ?? (fresh ? tpl.impression : ''));
  const [measures, setMeasures] = useState<Measure[]>(() =>
    o.measurements?.length ? o.measurements.map((m) => ({ label: m.label, value: m.value ?? '', unit: m.unit ?? '' })) : fresh ? tpl.measurements.map((m) => ({ label: m.label, value: '', unit: m.unit ?? '' })) : [],
  );
  const [remarks, setRemarks] = useState(o.remarks ?? '');
  const [criticalNote, setCriticalNote] = useState(o.criticalNote ?? '');
  const [priority, setPriority] = useState(o.priority);
  const locked = o.status === 'cancelled';
  const anyCritical = !narrative && detail.parameters.some((p) => isCritical(p, values[p.key]));
  // Owner / manager can fix a range or unit right here (like the old "Update normal ranges" button).
  const canSetup = user.role === 'owner' || user.role === 'manager';
  const services = useServices(true);
  const [editingRanges, setEditingRanges] = useState(false);
  const setupService = canSetup ? ((services.data ?? []) as LabServiceSetup[]).find((sv) => sv._id === o.serviceId) : undefined;
  const firstKey = detail.parameters.find((p) => p.input !== 'heading')?.key;
  const prev = detail.previous ?? [];
  const cols = 5 + prev.length;

  const refresh = async () => {
    void qc.invalidateQueries({ queryKey: ['lab-orders'] });
    void qc.invalidateQueries({ queryKey: ['tokens'] });
    return qc.fetchQuery({ queryKey: ['lab-order', o._id], queryFn: () => api<LabOrderDetail>(`/api/lab/orders/${o._id}`), staleTime: 0 });
  };
  const save = useMutation({
    mutationFn: (status: 'processing' | 'ready') =>
      api<LabOrderDetail['order']>(`/api/lab/orders/${o._id}`, {
        method: 'PATCH',
        body: {
          status,
          values,
          findings,
          impression,
          remarks,
          priority,
          criticalNote: criticalNote || undefined,
          ...(narrative ? { measurements: measures.filter((m) => m.label.trim()).map((m) => ({ label: m.label, value: m.value || undefined, unit: m.unit || undefined })) } : {}),
        },
      }),
    onSuccess: async (saved) => {
      const latest = await refresh();
      showAppToast({ type: 'success', message: saved.status === 'ready' ? 'Report ready' : 'Saved' });
      if (saved.status === 'ready' && business) printHtml(labReportHtml(latest, business));
      if (saved.status === 'ready') onClose();
    },
  });
  const sample = useMutation({ mutationFn: (step: 'collected' | 'received') => api(`/api/lab/orders/${o._id}/sample`, { body: { step } }), onSuccess: () => void refresh() });
  const verify = useMutation({
    mutationFn: () => api(`/api/lab/orders/${o._id}/verify`, { body: {} }),
    onSuccess: () => (void refresh(), showAppToast({ type: 'success', message: 'Report verified' })),
  });
  const canVerify = o.status === 'ready' && !o.verifiedByName && ['owner', 'manager', 'doctor', 'medical_officer', 'lab_tech', 'radiology_tech'].includes(user.role);
  const err = save.error ?? sample.error ?? verify.error;

  const pickType = (t: NarrativeType) => {
    setType(t);
    const next = NARRATIVE_TEMPLATES[t];
    // Only fill what is still empty: never overwrite typed text.
    if (!findings.trim()) setFindings(next.findings);
    if (!impression.trim()) setImpression(next.impression);
    if (measures.every((m) => !m.value.trim())) setMeasures(next.measurements.map((m) => ({ label: m.label, value: '', unit: m.unit ?? '' })));
  };

  return (
    <>
      <DialogContent sx={dialogContentSx}>
        <Stack spacing={2}>
          {err && <Alert severity="error">{errorMessage(err)}</Alert>}
          {locked && <Alert severity="warning">This test was cancelled (refunded or token cancelled).</Alert>}
          <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap alignItems="center">
            <Chip size="small" label={ORDER_STATUS_LABEL[o.status]} color={o.status === 'ready' ? 'success' : o.status === 'processing' ? 'info' : o.status === 'cancelled' ? 'error' : 'warning'} />
            <Chip size="small" variant="outlined" label={o.source.label ?? ''} />
            {detail.specimen && <Chip size="small" variant="outlined" label={`Specimen: ${detail.specimen}`} />}
            {o.verifiedByName && <Chip size="small" color="success" icon={<VerifiedOutlinedIcon />} label={`Verified by ${o.verifiedByName}`} />}
            <ToggleButtonGroup exclusive size="small" value={priority} onChange={(_, v) => v && setPriority(v)} disabled={locked}>
              <ToggleButton value="routine" sx={{ py: 0.25, fontWeight: 700 }}>
                Routine
              </ToggleButton>
              <ToggleButton value="stat" color="error" sx={{ py: 0.25, fontWeight: 700 }}>
                STAT
              </ToggleButton>
            </ToggleButtonGroup>
          </Stack>

          {/* Sample steps (turnaround starts at the order, these show where time went). */}
          <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
            <Typography variant="body2" color="text.secondary">
              Ordered {formatPkDateTime(o.createdAt)}
            </Typography>
            {o.sampleCollectedAt ? (
              <Chip size="small" variant="outlined" label={`Collected ${formatPkDateTime(o.sampleCollectedAt)}${o.sampleCollectedByName ? ` · ${o.sampleCollectedByName}` : ''}`} />
            ) : (
              !locked && o.status !== 'ready' && (
                <Button size="small" variant="outlined" disabled={sample.isPending} onClick={() => sample.mutate('collected')}>
                  Sample collected
                </Button>
              )
            )}
            {o.sampleReceivedAt ? (
              <Chip size="small" variant="outlined" label={`Received ${formatPkDateTime(o.sampleReceivedAt)}${o.sampleReceivedByName ? ` · ${o.sampleReceivedByName}` : ''}`} />
            ) : (
              !locked && o.status !== 'ready' && (
                <Button size="small" variant="outlined" disabled={sample.isPending} onClick={() => sample.mutate('received')}>
                  Received in lab
                </Button>
              )
            )}
          </Stack>

          {!narrative && (
            <Box sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 2, overflowX: 'auto' }}>
              <Table size="small">
                <TableHead sx={tableSx.head}>
                  <TableRow>
                    <TableCell>Parameter</TableCell>
                    <TableCell sx={{ width: 140 }}>Result</TableCell>
                    <TableCell>Unit</TableCell>
                    <TableCell>Normal</TableCell>
                    {prev.map((p) => (
                      <TableCell key={p._id} sx={{ whiteSpace: 'nowrap', color: 'text.secondary' }}>
                        {shortDate(p.reportedAt)}
                      </TableCell>
                    ))}
                    <TableCell>Flag</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {detail.parameters.map((p) => {
                    if (p.input === 'heading') {
                      return (
                        <TableRow key={p.key} sx={{ bgcolor: alpha(theme.palette.primary.main, 0.06) }}>
                          <TableCell colSpan={cols} sx={{ fontWeight: 900, fontSize: 12, letterSpacing: '0.04em', textTransform: 'uppercase' }}>
                            {p.name}
                          </TableCell>
                        </TableRow>
                      );
                    }
                    const flag = flagFor(p, values[p.key], p.range);
                    const crit = isCritical(p, values[p.key]);
                    return (
                      <TableRow key={p.key} sx={{ bgcolor: crit ? alpha(theme.palette.error.main, 0.16) : flag ? alpha(theme.palette.error.main, 0.06) : undefined }}>
                        <TableCell sx={{ fontWeight: 600 }}>{p.name}</TableCell>
                        <TableCell>
                          {p.input === 'text' && p.options?.length ? (
                            <Autocomplete
                              freeSolo
                              size="small"
                              disabled={locked}
                              options={p.options}
                              inputValue={values[p.key] ?? ''}
                              onInputChange={(_, v) => setValues((x) => ({ ...x, [p.key]: v }))}
                              renderInput={(params) => <TextField {...params} placeholder={p.normalText ?? ''} />}
                            />
                          ) : (
                            <TextField
                              size="small"
                              fullWidth
                              autoFocus={p.key === firstKey}
                              disabled={locked}
                              value={values[p.key] ?? ''}
                              placeholder={p.input === 'text' ? (p.normalText ?? '') : ''}
                              onChange={(e) => setValues((v) => ({ ...v, [p.key]: e.target.value }))}
                              slotProps={{ htmlInput: { inputMode: p.input === 'number' ? 'decimal' : 'text' } }}
                            />
                          )}
                        </TableCell>
                        <TableCell sx={{ color: 'text.secondary' }}>{p.unit}</TableCell>
                        <TableCell sx={{ color: 'text.secondary', whiteSpace: 'pre-line', fontSize: 12, minWidth: 110 }}>{p.rangeText}</TableCell>
                        {prev.map((pr) => {
                          const r = pr.results.find((x) => x.key === p.key);
                          return (
                            <TableCell key={pr._id} sx={{ color: 'text.secondary', fontWeight: r?.flag ? 700 : 400 }}>
                              {r?.value ?? '—'}
                              {r?.flag ? ` ${r.flag}` : ''}
                            </TableCell>
                          );
                        })}
                        <TableCell sx={{ whiteSpace: 'nowrap' }}>
                          {crit ? (
                            <Chip size="small" color="error" label="CRITICAL" sx={{ fontWeight: 900 }} />
                          ) : (
                            flag && <Chip size="small" color="error" variant="outlined" label={flag === 'H' ? 'High' : flag === 'L' ? 'Low' : 'Abnormal'} sx={{ fontWeight: 800 }} />
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </Box>
          )}
          {!narrative && (detail.reportNote || setupService) && (
            <Stack direction="row" spacing={1} alignItems="flex-start">
              {detail.reportNote ? (
                <Typography variant="caption" color="text.secondary" sx={{ flex: 1, whiteSpace: 'pre-line' }}>
                  Printed under the results: {detail.reportNote}
                </Typography>
              ) : (
                <Box sx={{ flex: 1 }} />
              )}
              {setupService && (
                <Button size="small" startIcon={<TuneOutlinedIcon />} onClick={() => setEditingRanges(true)} sx={{ whiteSpace: 'nowrap' }}>
                  Change normal ranges & units
                </Button>
              )}
            </Stack>
          )}
          {anyCritical && (
            <TextField
              color="error"
              focused
              label="CRITICAL value: who did you inform? (name, time)"
              value={criticalNote}
              onChange={(e) => setCriticalNote(e.target.value)}
              helperText="Needed before the report is final. Printed on the report."
            />
          )}

          {narrative && (
            <>
              <TextField select size="small" label="Report template" value={type} onChange={(e) => pickType(e.target.value as NarrativeType)} disabled={locked} sx={{ maxWidth: 260 }}>
                {NARRATIVE_TYPES.map((t) => (
                  <MenuItem key={t} value={t}>
                    {NARRATIVE_LABEL[t]}
                  </MenuItem>
                ))}
              </TextField>
              {(measures.length > 0 || !locked) && (
                <Box>
                  <Typography variant="caption" color="text.secondary" fontWeight={700}>
                    Measurements
                  </Typography>
                  <Box sx={{ display: 'grid', gap: 1, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, mt: 0.5 }}>
                    {measures.map((m, i) => (
                      <Stack key={i} direction="row" spacing={0.75} alignItems="center">
                        <TextField size="small" label="Measure" value={m.label} onChange={(e) => setMeasures(measures.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} disabled={locked} sx={{ flex: 1.2 }} />
                        <TextField size="small" label="Value" value={m.value} onChange={(e) => setMeasures(measures.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)))} disabled={locked} sx={{ flex: 1 }} />
                        <TextField size="small" label="Unit" value={m.unit} onChange={(e) => setMeasures(measures.map((x, j) => (j === i ? { ...x, unit: e.target.value } : x)))} disabled={locked} sx={{ width: 80 }} />
                        {!locked && (
                          <IconButton size="small" onClick={() => setMeasures(measures.filter((_, j) => j !== i))}>
                            <DeleteOutlineIcon fontSize="small" />
                          </IconButton>
                        )}
                      </Stack>
                    ))}
                  </Box>
                  {!locked && (
                    <Button size="small" startIcon={<AddOutlinedIcon />} onClick={() => setMeasures([...measures, { label: '', value: '', unit: '' }])} sx={{ mt: 0.5 }}>
                      Measurement
                    </Button>
                  )}
                </Box>
              )}
              <TextField label="Findings" multiline minRows={5} value={findings} onChange={(e) => setFindings(e.target.value)} disabled={locked} />
              <TextField label="Impression" multiline minRows={2} value={impression} onChange={(e) => setImpression(e.target.value)} disabled={locked} />
              <Typography variant="caption" color="text.secondary">
                Images are not attached yet (needs file storage).
              </Typography>
            </>
          )}
          <TextField label="Remarks (optional)" value={remarks} onChange={(e) => setRemarks(e.target.value)} disabled={locked} />
          {o.reportedAt && (
            <Typography variant="caption" color="text.secondary">
              Reported {formatPkDateTime(o.reportedAt)} by {o.enteredByName}
              {o.verifiedByName && o.verifiedAt ? ` · verified ${formatPkDateTime(o.verifiedAt)} by ${o.verifiedByName}` : ''}. Changing it now is written to the activity log
              {o.verifiedByName ? ' and needs verifying again' : ''}.
            </Typography>
          )}
        </Stack>
      </DialogContent>
      <DialogActions sx={dialogActionsSx}>
        {o.status === 'ready' && business && (
          <Button startIcon={<PrintOutlinedIcon />} onClick={() => printHtml(labReportHtml(detail, business))} sx={{ mr: 'auto' }}>
            Print report
          </Button>
        )}
        <Button onClick={onClose} disabled={save.isPending} sx={dialogCancelBtnSx}>
          Close
        </Button>
        {canVerify && (
          <Button variant="outlined" color="success" startIcon={<VerifiedOutlinedIcon />} disabled={verify.isPending} onClick={() => verify.mutate()} sx={{ borderRadius: 2, fontWeight: 700 }}>
            Verify
          </Button>
        )}
        {!locked && (
          <>
            <Button variant="outlined" disabled={save.isPending} onClick={() => save.mutate('processing')} sx={{ borderRadius: 2, fontWeight: 700 }}>
              Save draft
            </Button>
            <SubmitButton loading={save.isPending} disabled={anyCritical && !criticalNote.trim()} onClick={() => save.mutate('ready')}>
              {o.status === 'ready' ? 'Save & reprint' : 'Ready & print'}
            </SubmitButton>
          </>
        )}
      </DialogActions>
      {editingRanges && setupService && <ParametersDialog service={setupService} onClose={() => setEditingRanges(false)} />}
    </>
  );
}

/** Enter results for one lab/radiology order. Live High / Low / CRITICAL flags as you type. */
export function ResultDialog({ orderId, onClose }: { orderId: string; onClose: () => void }) {
  const { data, isLoading, isError, error } = useQuery({
    queryKey: ['lab-order', orderId],
    queryFn: () => api<LabOrderDetail>(`/api/lab/orders/${orderId}`),
  });
  const o = data?.order;
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="md" PaperProps={dialogPaperProps}>
      <FormDialogTitle
        title={o ? `${labNo(o.labNumber)} · ${o.testName}` : 'Lab order'}
        subtitle={o ? `${o.patientSnapshot.name} · MR ${o.patientSnapshot.mrNumber} · ${[ageLabel(o.patientSnapshot), o.patientSnapshot.gender].filter(Boolean).join(' / ')}` : undefined}
      />
      {isLoading && <DialogContent sx={{ py: 6, textAlign: 'center' }}>Loading…</DialogContent>}
      {isError && (
        <DialogContent>
          <Alert severity="error">{errorMessage(error)}</Alert>
        </DialogContent>
      )}
      {data && <ResultForm key={data.order._id} detail={data} onClose={onClose} />}
    </Dialog>
  );
}
