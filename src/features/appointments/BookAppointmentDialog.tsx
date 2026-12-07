'use client';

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
  MenuItem,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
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
import { showAppToast } from '@/components/AppToast';
import { PatientPicker } from '@/features/patients/PatientPicker';
import { useDoctors } from '@/features/opd/queries';
import { api, errorMessage } from '@/lib/api-client';
import type { PatientView } from '@/lib/client-types';
import { pkDate } from '@/lib/tz';
import type { AppointmentView, SlotsView } from './types';

/** Book a new appointment, or reschedule one (`appointment` given). */
export function BookAppointmentDialog({
  appointment,
  initial,
  onClose,
  onSaved,
}: {
  appointment?: AppointmentView | null;
  initial?: { doctorId?: string; date?: string; time?: string };
  onClose: () => void;
  /** Called with the booked day, so the page can show it. */
  onSaved?: (date: string) => void;
}) {
  const qc = useQueryClient();
  const { data: doctors = [] } = useDoctors();
  const [patient, setPatient] = useState<PatientView | null>(null);
  const [doctorId, setDoctorId] = useState(appointment ? String(appointment.doctorId) : (initial?.doctorId ?? ''));
  const [date, setDate] = useState(appointment?.date ?? initial?.date ?? pkDate());
  const [time, setTime] = useState(appointment?.time ?? initial?.time ?? '');
  const [duration, setDuration] = useState(String(appointment?.durationMin ?? 15));
  const [reason, setReason] = useState(appointment?.reason ?? '');
  const [notes, setNotes] = useState(appointment?.notes ?? '');
  const [outside, setOutside] = useState(false);

  const { data: slots, isFetching } = useQuery({
    queryKey: ['slots', doctorId, date],
    queryFn: () => api<SlotsView>(`/api/appointments/slots?doctorId=${doctorId}&date=${date}`),
    enabled: Boolean(doctorId && date),
  });

  const mutation = useMutation({
    mutationFn: () => {
      const body = { doctorId, date, time, durationMin: Number(duration), reason: reason || undefined, notes: notes || undefined, outsideSchedule: outside };
      return appointment
        ? api(`/api/appointments/${appointment._id}`, { method: 'PATCH', body })
        : api('/api/appointments', { body: { ...body, patientId: patient?._id } });
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['appointments'] });
      void qc.invalidateQueries({ queryKey: ['slots'] });
      const when = new Date(`${date}T12:00:00+05:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Asia/Karachi' });
      showAppToast({ type: 'success', message: `${appointment ? 'Appointment moved' : 'Appointment booked'} · ${when} ${time}` });
      onSaved?.(date);
      onClose();
    },
  });

  const freeSlots = (slots?.slots ?? []).filter((s) => (s.free || s.time === appointment?.time) && !s.past);
  const canSave = (appointment || patient) && doctorId && /^\d{2}:\d{2}$/.test(time);

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm" PaperProps={dialogPaperProps}>
      <FormDialogTitle
        title={appointment ? `Reschedule · ${appointment.patientSnapshot.name}` : 'Book appointment'}
        subtitle="Pick the doctor, day and a free slot. Money is taken at check-in, on the token."
      />
      <DialogContent sx={dialogContentSx}>
        <Stack spacing={2} sx={{ pt: 0.5 }}>
          {mutation.isError && <Alert severity="error">{errorMessage(mutation.error)}</Alert>}
          {!appointment && <PatientPicker value={patient} onChange={setPatient} autoFocus />}
          <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: '1.4fr 1fr' } }}>
            <TextField select label="Doctor" value={doctorId} onChange={(e) => { setDoctorId(e.target.value); setTime(''); }}>
              {doctors.map((d) => (
                <MenuItem key={d._id} value={d._id}>
                  {d.name}
                </MenuItem>
              ))}
            </TextField>
            <TextField label="Date" type="date" value={date} onChange={(e) => { setDate(e.target.value); setTime(''); }} slotProps={{ htmlInput: { min: pkDate() } }} />
          </Box>

          {doctorId && (
            <Box>
              <Typography variant="caption" color="text.secondary" fontWeight={700}>
                {isFetching ? 'Loading slots…' : slots && !slots.sits ? 'The doctor does not sit on this day.' : `Free slots (${freeSlots.length})`}
              </Typography>
              <Stack direction="row" flexWrap="wrap" gap={0.75} sx={{ mt: 0.75, maxHeight: 160, overflowY: 'auto' }}>
                {freeSlots.map((s) => (
                  <Chip key={s.time} label={s.time} onClick={() => setTime(s.time)} color={time === s.time ? 'primary' : 'default'} variant={time === s.time ? 'filled' : 'outlined'} sx={{ fontWeight: 700 }} />
                ))}
              </Stack>
            </Box>
          )}

          <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr 1fr', sm: '1fr 1fr 2fr' } }}>
            <TextField label="Time" type="time" value={time} onChange={(e) => setTime(e.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
            <TextField select label="Length" value={duration} onChange={(e) => setDuration(e.target.value)}>
              {[10, 15, 20, 30, 45, 60].map((m) => (
                <MenuItem key={m} value={String(m)}>
                  {m} min
                </MenuItem>
              ))}
            </TextField>
            <TextField select label="Reason" value={reason} onChange={(e) => setReason(e.target.value)} sx={{ gridColumn: { xs: '1 / -1', sm: 'auto' } }}>
              <MenuItem value="">None</MenuItem>
              {['Checkup', 'Follow-up', 'Consultation', 'Lab Results', 'Vaccination', 'Procedure'].map((r) => (
                <MenuItem key={r} value={r}>
                  {r}
                </MenuItem>
              ))}
            </TextField>
          </Box>
          <TextField label="Notes (optional)" value={notes} onChange={(e) => setNotes(e.target.value)} />
          <FormControlLabel control={<Checkbox checked={outside} onChange={(e) => setOutside(e.target.checked)} />} label="Book outside the doctor's timings" />
        </Stack>
      </DialogContent>
      <DialogActions sx={dialogActionsSx}>
        <Button onClick={onClose} disabled={mutation.isPending} sx={dialogCancelBtnSx}>
          Cancel
        </Button>
        <SubmitButton loading={mutation.isPending} disabled={!canSave} onClick={() => mutation.mutate()}>
          {appointment ? 'Move appointment' : 'Book'}
        </SubmitButton>
      </DialogActions>
    </Dialog>
  );
}
