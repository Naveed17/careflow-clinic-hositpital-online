'use client';

import AddOutlinedIcon from '@mui/icons-material/AddOutlined';
import ContentCutOutlinedIcon from '@mui/icons-material/ContentCutOutlined';
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  MenuItem,
  Paper,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { showAppToast } from '@/components/AppToast';
import { FormDialogTitle, SubmitButton, dialogActionsSx, dialogCancelBtnSx, dialogContentSx, dialogPaperProps } from '@/components/DialogUI';
import { api, errorMessage } from '@/lib/api-client';
import { UNIT_LABEL } from '@/lib/procedures';
import { formatPkDateTime, pkDate } from '@/lib/tz';
import { useServices } from '@/features/opd/queries';
import type { ProcedureView } from '@/features/ipd/types';

const UNITS = ['ot', 'minor_ot', 'cath_lab', 'derm'] as const;

function AdviseDialog({ tokenId, onClose }: { tokenId: string; onClose: () => void }) {
  const qc = useQueryClient();
  const { data: services = [] } = useServices();
  const procedures = services.filter((s) => s.category === 'procedure').map((s) => ({ name: s.name, price: s.price }));
  const [f, setF] = useState({ name: '', unit: 'ot' as (typeof UNITS)[number], urgency: 'elective', stay: 'admission', preferredDate: '', estimate: '', notes: '' });
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));
  const save = useMutation({
    mutationFn: () =>
      api('/api/doctor-panel/ot-requests', {
        body: { tokenId, name: f.name.trim(), unit: f.unit, urgency: f.urgency, stay: f.stay, preferredDate: f.preferredDate, estimate: f.estimate === '' ? undefined : Number(f.estimate), notes: f.notes || undefined },
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['consult', tokenId] });
      void qc.invalidateQueries({ queryKey: ['ot'] });
      showAppToast({ type: 'success', message: 'Sent to OT for scheduling' });
      onClose();
    },
  });
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm" PaperProps={dialogPaperProps}>
      <FormDialogTitle title="Advise operation" subtitle="This goes to OT → Requests. OT staff pick the room, time and team, and call the patient." />
      <DialogContent sx={dialogContentSx}>
        <Stack spacing={2} sx={{ pt: 0.5 }}>
          {save.isError && <Alert severity="error">{errorMessage(save.error)}</Alert>}
          <Autocomplete
            freeSolo
            options={procedures}
            getOptionLabel={(o) => (typeof o === 'string' ? o : o.name)}
            inputValue={f.name}
            onInputChange={(_, v) => set('name', v)}
            onChange={(_, v) => {
              if (v && typeof v !== 'string') setF((x) => ({ ...x, name: v.name, estimate: x.estimate || String(v.price ?? '') }));
            }}
            renderInput={(p) => <TextField {...p} autoFocus label="Procedure" placeholder="Lap. cholecystectomy, hernia repair, cataract…" />}
          />
          <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' } }}>
            <TextField select label="Where" value={f.unit} onChange={(e) => set('unit', e.target.value as (typeof UNITS)[number])}>
              {UNITS.map((u) => (
                <MenuItem key={u} value={u}>
                  {UNIT_LABEL[u]}
                </MenuItem>
              ))}
            </TextField>
            <TextField label="Preferred date" type="date" value={f.preferredDate} onChange={(e) => set('preferredDate', e.target.value)} slotProps={{ inputLabel: { shrink: true }, htmlInput: { min: pkDate() } }} />
          </Box>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
            <ToggleButtonGroup exclusive size="small" value={f.urgency} onChange={(_, v) => v && set('urgency', v)}>
              <ToggleButton value="elective">Elective</ToggleButton>
              <ToggleButton value="urgent" color="warning">
                Urgent
              </ToggleButton>
              <ToggleButton value="emergency" color="error">
                Emergency
              </ToggleButton>
            </ToggleButtonGroup>
            <ToggleButtonGroup exclusive size="small" value={f.stay} onChange={(_, v) => v && set('stay', v)}>
              <ToggleButton value="admission">Needs admission</ToggleButton>
              <ToggleButton value="day_case">Day case</ToggleButton>
            </ToggleButtonGroup>
          </Stack>
          <TextField label="Estimated cost (Rs)" type="number" value={f.estimate} onChange={(e) => set('estimate', e.target.value)} helperText="Shown to OT and the patient; the final charge is set when scheduling." />
          <TextField label="Notes for OT" multiline minRows={2} value={f.notes} onChange={(e) => set('notes', e.target.value)} placeholder="Pre-op: CBC, PT/APTT, viral markers; anaesthesia fitness; stop aspirin 5 days…" />
        </Stack>
      </DialogContent>
      <DialogActions sx={dialogActionsSx}>
        <Button onClick={onClose} sx={dialogCancelBtnSx}>
          Cancel
        </Button>
        <SubmitButton loading={save.isPending} disabled={f.name.trim().length < 2} onClick={() => save.mutate()}>
          Send to OT
        </SubmitButton>
      </DialogActions>
    </Dialog>
  );
}

/** Consultation: this patient's advised / booked OT, and "Advise operation". */
export function OtSection({ tokenId, cases, locked, sx }: { tokenId: string; cases: ProcedureView[]; locked: boolean; sx: object }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const withdraw = useMutation({
    mutationFn: (id: string) => api(`/api/doctor-panel/ot-requests/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['consult', tokenId] });
      showAppToast({ type: 'success', message: 'Request withdrawn' });
    },
    onError: (e) => showAppToast({ type: 'error', message: errorMessage(e) }),
  });
  return (
    <Paper elevation={0} sx={sx}>
      <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: cases.length ? 1.25 : 0 }}>
        <Stack direction="row" spacing={1} alignItems="center">
          <ContentCutOutlinedIcon fontSize="small" color="action" />
          <Typography fontWeight={800}>Operation / OT</Typography>
          {!cases.length && (
            <Typography variant="body2" color="text.secondary">
              Nothing advised
            </Typography>
          )}
        </Stack>
        {!locked && (
          <Button size="small" startIcon={<AddOutlinedIcon />} onClick={() => setOpen(true)}>
            Advise operation
          </Button>
        )}
      </Stack>
      <Stack spacing={1}>
        {cases.map((c) => (
          <Stack key={c._id} direction={{ xs: 'column', sm: 'row' }} spacing={1} alignItems={{ sm: 'center' }} sx={{ p: 1.25, borderRadius: 2, border: '1px solid', borderColor: 'divider' }}>
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography fontWeight={700} fontSize={14}>
                {c.name} · {UNIT_LABEL[c.unit ?? 'ot']}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {c.status === 'requested'
                  ? `Advised by ${c.request?.doctorName ?? c.surgeonName}${c.request?.preferredDate ? ` · preferred ${c.request.preferredDate}` : ''} · waiting for OT to schedule`
                  : `${formatPkDateTime(c.scheduledAt)} · ${c.roomName ?? ''} · ${c.surgeonName ?? ''}`}
              </Typography>
            </Box>
            {c.request?.urgency && c.request.urgency !== 'elective' && <Chip size="small" color={c.request.urgency === 'emergency' ? 'error' : 'warning'} label={c.request.urgency} />}
            <Chip size="small" color={c.status === 'booked' ? 'info' : 'default'} label={c.status === 'requested' ? 'Requested' : 'Scheduled'} />
            {c.status === 'requested' && !locked && (
              <Button size="small" color="error" loading={withdraw.isPending && withdraw.variables === c._id} onClick={() => withdraw.mutate(c._id)}>
                Withdraw
              </Button>
            )}
          </Stack>
        ))}
      </Stack>
      {open && <AdviseDialog tokenId={tokenId} onClose={() => setOpen(false)} />}
    </Paper>
  );
}
