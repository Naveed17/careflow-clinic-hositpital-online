'use client';

import AddOutlinedIcon from '@mui/icons-material/AddOutlined';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import { Alert, Box, Button, Dialog, DialogActions, DialogContent, IconButton, MenuItem, Stack, TextField, Typography } from '@mui/material';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { FormDialogTitle, SubmitButton, dialogActionsSx, dialogCancelBtnSx, dialogContentSx, dialogPaperProps } from '@/components/DialogUI';
import { showAppToast } from '@/components/AppToast';
import { useBoard } from '@/features/ipd/AdmitDialogs';
import type { ProcedureView } from '@/features/ipd/types';
import { useDoctors } from '@/features/opd/queries';
import { api, errorMessage } from '@/lib/api-client';
import { formatRs } from '@/lib/money';
import { TEAM_ROLE_LABEL, UNIT_LABEL } from '@/lib/procedures';

const ANAESTHESIA = ['general', 'spinal', 'epidural', 'local', 'sedation', 'none'] as const;
const ANAESTHESIA_LABEL: Record<string, string> = { general: 'General (GA)', spinal: 'Spinal', epidural: 'Epidural', local: 'Local', sedation: 'Sedation', none: 'None' };
type TeamRow = { role: string; doctorId: string; name: string; fee: string };

/** PKT "YYYY-MM-DDTHH:MM" for a datetime-local field. */
function localNow(addMin = 0) {
  const d = new Date(Date.now() + addMin * 60000 + 5 * 3600000);
  return d.toISOString().slice(0, 16);
}
const toIso = (v: string) => new Date(`${v}:00+05:00`).toISOString();

/** Book OT / Minor OT / Cath Lab / Derm, on an admission or an OPD token (phase 8). */
export function BookProcedureDialog({ target, title, onClose }: { target: { admissionId: string } | { tokenId: string }; title: string; onClose: () => void }) {
  const qc = useQueryClient();
  const board = useBoard();
  const { data: doctors = [] } = useDoctors();
  const rooms = (board.data?.otRooms ?? []).filter((r) => r.isActive && r.unit !== 'dialysis' && ('tokenId' in target ? r.unit !== 'ot' : true));
  const [f, setF] = useState({ roomId: '', surgeonId: '', name: '', when: localNow(60), duration: '60', charge: '', anaesthesia: '', notes: '' });
  const [team, setTeam] = useState<TeamRow[]>([]);
  const set = (k: keyof typeof f, v: string) => setF((x) => ({ ...x, [k]: v }));
  const save = useMutation({
    mutationFn: () => {
      const body = {
        roomId: f.roomId,
        surgeonId: f.surgeonId,
        name: f.name,
        scheduledAt: toIso(f.when),
        durationMin: Number(f.duration || 60),
        charge: Number(f.charge || 0),
        anaesthesia: f.anaesthesia || undefined,
        notes: f.notes || undefined,
        team: team.filter((t) => t.doctorId || t.name.trim()).map((t) => ({ role: t.role, doctorId: t.doctorId || undefined, name: t.name || undefined, fee: Number(t.fee || 0) })),
      };
      return 'admissionId' in target ? api(`/api/admissions/${target.admissionId}/ot`, { body }) : api('/api/ot', { body: { ...body, tokenId: target.tokenId } });
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['ot'] });
      void qc.invalidateQueries({ queryKey: ['admission'] });
      showAppToast({ type: 'success', message: 'Booked' });
      onClose();
    },
  });
  const ok = f.roomId && f.surgeonId && f.name.trim().length >= 2 && f.when && f.charge !== '';
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="md" PaperProps={dialogPaperProps}>
      <FormDialogTitle title={title} subtitle="Surgeon, team and implants are billed when the case is marked Completed." />
      <DialogContent sx={dialogContentSx}>
        <Stack spacing={2} sx={{ pt: 0.5 }}>
          {save.isError && <Alert severity="error">{errorMessage(save.error)}</Alert>}
          <TextField label="Procedure" autoFocus value={f.name} onChange={(e) => set('name', e.target.value)} placeholder="Appendectomy, PCI with stent, mole excision…" />
          <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr 1fr' } }}>
            <TextField select label="Room" value={f.roomId} onChange={(e) => set('roomId', e.target.value)} helperText={rooms.length ? ' ' : 'Add rooms in Bed Board → setup'}>
              {rooms.map((r) => (
                <MenuItem key={r._id} value={r._id}>
                  {r.name} · {UNIT_LABEL[r.unit] ?? r.unit}
                </MenuItem>
              ))}
            </TextField>
            <TextField select label="Surgeon / doctor" value={f.surgeonId} onChange={(e) => set('surgeonId', e.target.value)}>
              {doctors.map((d) => (
                <MenuItem key={d._id} value={d._id}>
                  {d.name}
                </MenuItem>
              ))}
            </TextField>
            <TextField label="Charge (Rs)" type="number" value={f.charge} onChange={(e) => set('charge', e.target.value)} />
            <TextField label="Date & time" type="datetime-local" value={f.when} onChange={(e) => set('when', e.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
            <TextField label="Minutes" type="number" value={f.duration} onChange={(e) => set('duration', e.target.value)} />
            <TextField select label="Anaesthesia" value={f.anaesthesia} onChange={(e) => set('anaesthesia', e.target.value)}>
              <MenuItem value="">Not decided</MenuItem>
              {ANAESTHESIA.map((x) => (
                <MenuItem key={x} value={x}>
                  {ANAESTHESIA_LABEL[x]}
                </MenuItem>
              ))}
            </TextField>
          </Box>
          <Box>
            <Typography variant="caption" color="text.secondary" fontWeight={700}>
              Team (each fee is a separate bill line; a doctor earns on it per their OT commission rule)
            </Typography>
            <Stack spacing={1} sx={{ mt: 1 }}>
              {team.map((t, i) => (
                <Stack key={i} direction={{ xs: 'column', sm: 'row' }} spacing={1}>
                  <TextField select size="small" value={t.role} onChange={(e) => setTeam(team.map((x, j) => (j === i ? { ...x, role: e.target.value } : x)))} sx={{ minWidth: 170 }}>
                    {Object.entries(TEAM_ROLE_LABEL).map(([k, v]) => (
                      <MenuItem key={k} value={k}>
                        {v}
                      </MenuItem>
                    ))}
                  </TextField>
                  <TextField select size="small" label="Doctor" value={t.doctorId} onChange={(e) => setTeam(team.map((x, j) => (j === i ? { ...x, doctorId: e.target.value } : x)))} sx={{ minWidth: 180 }}>
                    <MenuItem value="">Not a doctor</MenuItem>
                    {doctors.map((d) => (
                      <MenuItem key={d._id} value={d._id}>
                        {d.name}
                      </MenuItem>
                    ))}
                  </TextField>
                  {!t.doctorId && <TextField size="small" label="Name" value={t.name} onChange={(e) => setTeam(team.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} sx={{ flex: 1 }} />}
                  <TextField size="small" type="number" label="Fee (Rs)" value={t.fee} onChange={(e) => setTeam(team.map((x, j) => (j === i ? { ...x, fee: e.target.value } : x)))} sx={{ width: 120 }} />
                  <IconButton onClick={() => setTeam(team.filter((_, j) => j !== i))}>
                    <DeleteOutlineIcon fontSize="small" />
                  </IconButton>
                </Stack>
              ))}
              <Button size="small" startIcon={<AddOutlinedIcon />} onClick={() => setTeam([...team, { role: team.length ? 'assistant' : 'anaesthetist', doctorId: '', name: '', fee: '' }])} sx={{ alignSelf: 'flex-start' }}>
                Team member
              </Button>
            </Stack>
          </Box>
          <TextField label="Notes" value={f.notes} onChange={(e) => set('notes', e.target.value)} />
        </Stack>
      </DialogContent>
      <DialogActions sx={dialogActionsSx}>
        <Button onClick={onClose} sx={dialogCancelBtnSx}>
          Cancel
        </Button>
        <SubmitButton loading={save.isPending} disabled={!ok} onClick={() => save.mutate()}>
          Book
        </SubmitButton>
      </DialogActions>
    </Dialog>
  );
}

type Implant = { name: string; serial: string; lot: string; quantity: string; price: string };

/** Completed: times, anaesthesia, operative note, implants (with serial / lot). */
export function CompleteProcedureDialog({ p, onClose }: { p: ProcedureView; onClose: () => void }) {
  const qc = useQueryClient();
  const sched = new Date(new Date(p.scheduledAt).getTime() + 5 * 3600000).toISOString().slice(0, 16);
  const [f, setF] = useState({ start: sched, end: localNow(), anaesthesia: p.anaesthesia ?? '', procedureDone: p.name, findings: '', complications: '', bloodLoss: '', postOpPlan: '' });
  const [implants, setImplants] = useState<Implant[]>([]);
  const set = (k: keyof typeof f, v: string) => setF((x) => ({ ...x, [k]: v }));
  const teamFees = (p.team ?? []).reduce((s, t) => s + (t.fee ?? 0), 0);
  const implantTotal = implants.reduce((s, i) => s + Number(i.price || 0) * Number(i.quantity || 1), 0);
  const save = useMutation({
    mutationFn: () =>
      api(`/api/ot/${p._id}`, {
        body: {
          status: 'completed',
          startedAt: toIso(f.start),
          endedAt: toIso(f.end),
          anaesthesia: f.anaesthesia || undefined,
          operative: { procedureDone: f.procedureDone || undefined, findings: f.findings || undefined, complications: f.complications || undefined, bloodLoss: f.bloodLoss || undefined, postOpPlan: f.postOpPlan || undefined },
          implants: implants.filter((i) => i.name.trim()).map((i) => ({ name: i.name, serial: i.serial || undefined, lot: i.lot || undefined, quantity: Number(i.quantity || 1), price: Number(i.price || 0) })),
        },
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['ot'] });
      void qc.invalidateQueries({ queryKey: ['admission'] });
      void qc.invalidateQueries({ queryKey: ['tokens'] });
      showAppToast({ type: 'success', message: 'Completed and billed' });
      onClose();
    },
  });
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="md" PaperProps={dialogPaperProps}>
      <FormDialogTitle
        title={`Completed: ${p.name}`}
        subtitle={`${p.patientName} · bills ${formatRs(p.charge + teamFees + implantTotal)} (surgeon ${formatRs(p.charge)}${teamFees ? `, team ${formatRs(teamFees)}` : ''}${implantTotal ? `, implants ${formatRs(implantTotal)}` : ''})`}
      />
      <DialogContent sx={dialogContentSx}>
        <Stack spacing={2} sx={{ pt: 0.5 }}>
          {save.isError && <Alert severity="error">{errorMessage(save.error)}</Alert>}
          <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr 1fr' } }}>
            <TextField label="Started" type="datetime-local" value={f.start} onChange={(e) => set('start', e.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
            <TextField label="Ended" type="datetime-local" value={f.end} onChange={(e) => set('end', e.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
            <TextField select label="Anaesthesia" value={f.anaesthesia} onChange={(e) => set('anaesthesia', e.target.value)}>
              <MenuItem value="">—</MenuItem>
              {ANAESTHESIA.map((x) => (
                <MenuItem key={x} value={x}>
                  {ANAESTHESIA_LABEL[x]}
                </MenuItem>
              ))}
            </TextField>
          </Box>
          <TextField label="Procedure done" value={f.procedureDone} onChange={(e) => set('procedureDone', e.target.value)} />
          <TextField label="Findings" multiline minRows={2} value={f.findings} onChange={(e) => set('findings', e.target.value)} />
          <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: '2fr 1fr' } }}>
            <TextField label="Complications" value={f.complications} onChange={(e) => set('complications', e.target.value)} placeholder="None" />
            <TextField label="Blood loss" value={f.bloodLoss} onChange={(e) => set('bloodLoss', e.target.value)} placeholder="~100 ml" />
          </Box>
          <TextField label="Post-op plan" multiline minRows={2} value={f.postOpPlan} onChange={(e) => set('postOpPlan', e.target.value)} />
          <Box>
            <Typography variant="caption" color="text.secondary" fontWeight={700}>
              Implants / consumables (stent, mesh, plate…), billed at price × quantity
            </Typography>
            <Stack spacing={1} sx={{ mt: 1 }}>
              {implants.map((x, i) => (
                <Stack key={i} direction={{ xs: 'column', sm: 'row' }} spacing={1}>
                  <TextField size="small" label="Item" value={x.name} onChange={(e) => setImplants(implants.map((y, j) => (j === i ? { ...y, name: e.target.value } : y)))} sx={{ flex: 2 }} />
                  <TextField size="small" label="Serial" value={x.serial} onChange={(e) => setImplants(implants.map((y, j) => (j === i ? { ...y, serial: e.target.value } : y)))} sx={{ flex: 1 }} />
                  <TextField size="small" label="Lot" value={x.lot} onChange={(e) => setImplants(implants.map((y, j) => (j === i ? { ...y, lot: e.target.value } : y)))} sx={{ flex: 1 }} />
                  <TextField size="small" type="number" label="Qty" value={x.quantity} onChange={(e) => setImplants(implants.map((y, j) => (j === i ? { ...y, quantity: e.target.value } : y)))} sx={{ width: 80 }} />
                  <TextField size="small" type="number" label="Price" value={x.price} onChange={(e) => setImplants(implants.map((y, j) => (j === i ? { ...y, price: e.target.value } : y)))} sx={{ width: 110 }} />
                  <IconButton onClick={() => setImplants(implants.filter((_, j) => j !== i))}>
                    <DeleteOutlineIcon fontSize="small" />
                  </IconButton>
                </Stack>
              ))}
              <Button size="small" startIcon={<AddOutlinedIcon />} onClick={() => setImplants([...implants, { name: '', serial: '', lot: '', quantity: '1', price: '' }])} sx={{ alignSelf: 'flex-start' }}>
                Implant / consumable
              </Button>
            </Stack>
          </Box>
        </Stack>
      </DialogContent>
      <DialogActions sx={dialogActionsSx}>
        <Button onClick={onClose} sx={dialogCancelBtnSx}>
          Back
        </Button>
        <SubmitButton loading={save.isPending} disabled={!f.start || !f.end} onClick={() => save.mutate()}>
          Completed & bill
        </SubmitButton>
      </DialogActions>
    </Dialog>
  );
}
