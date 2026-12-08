'use client';

import AddOutlinedIcon from '@mui/icons-material/AddOutlined';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import { Alert, Autocomplete, Box, Button, Dialog, DialogActions, DialogContent, FormControlLabel, IconButton, MenuItem, Radio, RadioGroup, Stack, TextField, Typography } from '@mui/material';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { FormDialogTitle, SubmitButton, dialogActionsSx, dialogCancelBtnSx, dialogContentSx, dialogPaperProps } from '@/components/DialogUI';
import { showAppToast } from '@/components/AppToast';
import { useBoard } from '@/features/ipd/AdmitDialogs';
import type { ProcedureView } from '@/features/ipd/types';
import type { PatientView } from '@/lib/client-types';
import { useDoctors, useServices } from '@/features/opd/queries';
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

export interface BillTargets {
  patient: PatientView;
  admission: { _id: string; label: string } | null;
  tokens: { _id: string; label: string }[];
}
export function useBillTargets(patientId: string | undefined) {
  return useQuery({ queryKey: ['ot', 'patient', patientId], queryFn: () => api<BillTargets>(`/api/ot/patient/${patientId}`), enabled: Boolean(patientId) });
}

/** Default bill target: open admission → the advising token (day case) → admit later. */
function defaultBillTo(data: BillTargets | undefined, preferTokenId?: string): string {
  if (!data) return '';
  if (data.admission) return `admission:${data.admission._id}`;
  if (preferTokenId && data.tokens.some((t) => t._id === preferTokenId)) return `token:${preferTokenId}`;
  return 'later';
}

/** value: "admission:<id>" | "token:<id>" | "later" */
function BillToSelect({ patientId, value, onChange }: { patientId: string; value: string; onChange: (v: string) => void }) {
  const { data, isLoading } = useBillTargets(patientId);
  if (isLoading || !data) return <Typography variant="body2" color="text.secondary">Loading the patient’s admission and tokens…</Typography>;
  return (
    <Box sx={{ p: 1.5, borderRadius: 2, border: '1px solid', borderColor: 'divider' }}>
      <Typography variant="caption" color="text.secondary" fontWeight={700}>
        Bill to
      </Typography>
      <RadioGroup value={value} onChange={(e) => onChange(e.target.value)}>
        {data.admission && <FormControlLabel value={`admission:${data.admission._id}`} control={<Radio size="small" />} label={`Current admission: ${data.admission.label}`} />}
        {!data.admission && (
          <FormControlLabel value="later" control={<Radio size="small" />} label="Not admitted yet: book now, bill to the admission when they are admitted" />
        )}
        {data.tokens.map((t) => (
          <FormControlLabel key={t._id} value={`token:${t._id}`} control={<Radio size="small" />} label={`Day case on OPD ${t.label}`} />
        ))}
      </RadioGroup>
    </Box>
  );
}

type BookTarget = { admissionId: string } | { tokenId: string } | { patientId: string } | { request: ProcedureView };

/**
 * Book OT / Minor OT / Cath Lab / Derm: on an admission, an OPD token, a patient
 * (choose what to bill to, or book before admission), or schedule a doctor's request.
 */
export function BookProcedureDialog({ target, title, onClose }: { target: BookTarget; title: string; onClose: () => void }) {
  const qc = useQueryClient();
  const board = useBoard();
  const { data: doctors = [] } = useDoctors();
  const { data: services = [] } = useServices();
  const procedureServices = services.filter((s) => s.category === 'procedure');
  const req = 'request' in target ? target.request : null;
  const choosePatient = 'patientId' in target ? target.patientId : req?.patientId;
  const rooms = (board.data?.otRooms ?? []).filter((r) => r.isActive && r.unit !== 'dialysis');
  const preferredRooms = req?.unit ? rooms.filter((r) => r.unit === req.unit) : [];
  const [f, setF] = useState({
    roomId: preferredRooms.length === 1 ? preferredRooms[0]._id : '',
    surgeonId: req?.surgeonId ?? '',
    name: req?.name ?? '',
    when: req?.request?.preferredDate && req.request.preferredDate >= localNow().slice(0, 10) ? `${req.request.preferredDate}T09:00` : localNow(60),
    duration: '60',
    charge: req?.request?.estimate !== undefined ? String(req.request.estimate) : '',
    anaesthesia: '',
    notes: req?.request?.notes ?? '',
  });
  const targets = useBillTargets(choosePatient);
  const [picked, setBillTo] = useState('');
  const billTo = picked || defaultBillTo(targets.data, req?.request?.stay === 'day_case' ? req.request.sourceTokenId : undefined);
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
      const [kind, id] = billTo.split(':');
      const bill = kind === 'admission' ? { admissionId: id } : kind === 'token' ? { tokenId: id } : {};
      if ('admissionId' in target) return api(`/api/admissions/${target.admissionId}/ot`, { body });
      if ('tokenId' in target) return api('/api/ot', { body: { ...body, tokenId: target.tokenId } });
      if ('request' in target) return api(`/api/ot/${target.request._id}/schedule`, { body: { ...body, ...bill } });
      return api('/api/ot', { body: { ...body, ...bill, ...(kind === 'later' ? { patientId: target.patientId } : {}) } });
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['ot'] });
      void qc.invalidateQueries({ queryKey: ['admission'] });
      showAppToast({ type: 'success', message: billTo === 'later' ? 'Booked. It goes on the admission bill once the patient is admitted.' : 'Booked' });
      onClose();
    },
  });
  const ok = f.roomId && f.surgeonId && f.name.trim().length >= 2 && f.when && f.charge !== '' && (!choosePatient || billTo);
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="md" PaperProps={dialogPaperProps}>
      <FormDialogTitle title={title} subtitle="Surgeon, team and implants are billed when the case is marked Completed." />
      <DialogContent sx={dialogContentSx}>
        <Stack spacing={2} sx={{ pt: 0.5 }}>
          {save.isError && <Alert severity="error">{errorMessage(save.error)}</Alert>}
          {req && (
            <Alert severity={req.request?.urgency === 'emergency' ? 'error' : req.request?.urgency === 'urgent' ? 'warning' : 'info'}>
              Advised by {req.request?.doctorName ?? req.surgeonName}
              {req.request?.urgency ? ` · ${req.request.urgency}` : ''}
              {req.request?.stay ? ` · ${req.request.stay === 'day_case' ? 'day case' : 'needs admission'}` : ''}
              {req.request?.preferredDate ? ` · preferred ${req.request.preferredDate}` : ''}
              {req.request?.notes ? ` · ${req.request.notes}` : ''}
            </Alert>
          )}
          {choosePatient && <BillToSelect patientId={choosePatient} value={billTo} onChange={setBillTo} />}
          <Autocomplete
            freeSolo
            options={procedureServices}
            getOptionLabel={(o) => (typeof o === 'string' ? o : o.name)}
            renderOption={({ key, ...props }, o) => (
              <li key={key} {...props}>
                <Stack direction="row" justifyContent="space-between" sx={{ width: '100%' }}>
                  <span>{o.name}</span>
                  <Typography variant="body2" color="text.secondary">
                    {formatRs(o.price)}
                  </Typography>
                </Stack>
              </li>
            )}
            inputValue={f.name}
            onInputChange={(_, v) => set('name', v)}
            onChange={(_, v) => {
              // Picking a procedure service fills its price as the charge (still editable).
              if (v && typeof v !== 'string') setF((x) => ({ ...x, name: v.name, charge: String(v.price ?? '') }));
            }}
            renderInput={(p) => (
              <TextField
                {...p}
                label="Procedure"
                autoFocus
                placeholder="Pick from your procedures or type any name"
                helperText={procedureServices.length ? ' ' : 'Tip: add procedures with prices in OPD Setup → Tests & services (Type: Procedure) to pick them here.'}
              />
            )}
          />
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
          {req ? 'Schedule' : 'Book'}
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

/** Move a booked case: new time, room or length, with a reason (kept in its history). */
export function RescheduleDialog({ p, onClose }: { p: ProcedureView; onClose: () => void }) {
  const qc = useQueryClient();
  const board = useBoard();
  const rooms = (board.data?.otRooms ?? []).filter((r) => r.isActive && r.unit !== 'dialysis');
  const current = new Date(new Date(p.scheduledAt).getTime() + 5 * 3600000).toISOString().slice(0, 16);
  const [f, setF] = useState({ when: current, duration: String(p.durationMin), roomId: p.roomId ?? '', reason: '' });
  const set = (k: keyof typeof f, v: string) => setF((x) => ({ ...x, [k]: v }));
  const save = useMutation({
    mutationFn: () => api(`/api/ot/${p._id}/reschedule`, { body: { scheduledAt: toIso(f.when), durationMin: Number(f.duration || p.durationMin), roomId: f.roomId || undefined, reason: f.reason } }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['ot'] });
      void qc.invalidateQueries({ queryKey: ['admission'] });
      showAppToast({ type: 'success', message: 'Rescheduled' });
      onClose();
    },
  });
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm" PaperProps={dialogPaperProps}>
      <FormDialogTitle title={`Reschedule: ${p.name}`} subtitle={`${p.patientName} · ${p.surgeonName ?? ''}`} />
      <DialogContent sx={dialogContentSx}>
        <Stack spacing={2} sx={{ pt: 0.5 }}>
          {save.isError && <Alert severity="error">{errorMessage(save.error)}</Alert>}
          <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: '1.4fr 0.8fr' } }}>
            <TextField label="New date & time" type="datetime-local" value={f.when} onChange={(e) => set('when', e.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
            <TextField label="Minutes" type="number" value={f.duration} onChange={(e) => set('duration', e.target.value)} />
          </Box>
          <TextField select label="Room" value={f.roomId} onChange={(e) => set('roomId', e.target.value)}>
            {rooms.map((r) => (
              <MenuItem key={r._id} value={r._id}>
                {r.name} · {UNIT_LABEL[r.unit] ?? r.unit}
              </MenuItem>
            ))}
          </TextField>
          <TextField label="Reason" autoFocus value={f.reason} onChange={(e) => set('reason', e.target.value)} placeholder="Surgeon unavailable, patient not fit, emergency case took the room…" />
          {(p.reschedules?.length ?? 0) > 0 && (
            <Typography variant="caption" color="text.secondary">
              Moved {p.reschedules!.length} time{p.reschedules!.length > 1 ? 's' : ''} before. Last: {p.reschedules!.at(-1)?.reason}
            </Typography>
          )}
        </Stack>
      </DialogContent>
      <DialogActions sx={dialogActionsSx}>
        <Button onClick={onClose} sx={dialogCancelBtnSx}>
          Back
        </Button>
        <SubmitButton loading={save.isPending} disabled={!f.when || f.reason.trim().length < 3} onClick={() => save.mutate()}>
          Reschedule
        </SubmitButton>
      </DialogActions>
    </Dialog>
  );
}
