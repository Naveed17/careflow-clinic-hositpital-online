'use client';

import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import { Alert, Box, Button, Chip, Dialog, DialogActions, DialogContent, IconButton, Stack, Switch, TextField, Tooltip, Typography } from '@mui/material';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { FormDialogTitle, SubmitButton, dialogActionsSx, dialogCancelBtnSx, dialogContentSx, dialogPaperProps } from '@/components/DialogUI';
import { showAppToast } from '@/components/AppToast';
import { api, errorMessage } from '@/lib/api-client';
import { formatPkDateTime, pkDate } from '@/lib/tz';

interface Device {
  _id: string;
  name: string;
  serialNumber: string;
  isActive: boolean;
  lastSeenAt: string | null;
  lastPunchAt: string | null;
  lastIp: string | null;
  punchesReceived: number;
  autoMark: boolean;
  lastAutoMarkAt: string | null;
}

/** Online = called in the last 5 minutes (machines check in every ~30 s). */
const online = (d: Device) => Boolean(d.lastSeenAt && Date.now() - Date.parse(d.lastSeenAt) < 5 * 60_000);

/** Live attendance machines (ADMS push): register by serial number, see if they are talking to the server. */
export function DevicesDialog({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const devices = useQuery({ queryKey: ['biometric-devices'], queryFn: () => api<Device[]>('/api/staff/devices'), refetchInterval: 15_000 });
  const [name, setName] = useState('');
  const [serial, setSerial] = useState('');
  const refresh = () => void qc.invalidateQueries({ queryKey: ['biometric-devices'] });
  const add = useMutation({
    mutationFn: () => api('/api/staff/devices', { body: { name, serialNumber: serial } }),
    onSuccess: () => {
      setName('');
      setSerial('');
      refresh();
      showAppToast({ type: 'success', message: 'Machine added' });
    },
  });
  const toggle = useMutation({ mutationFn: (d: Device) => api(`/api/staff/devices/${d._id}`, { method: 'PATCH', body: { name: d.name, serialNumber: d.serialNumber, isActive: !d.isActive, autoMark: d.autoMark } }), onSuccess: refresh });
  const toggleAuto = useMutation({ mutationFn: (d: Device) => api(`/api/staff/devices/${d._id}`, { method: 'PATCH', body: { name: d.name, serialNumber: d.serialNumber, isActive: d.isActive, autoMark: !d.autoMark } }), onSuccess: refresh });
  const remove = useMutation({ mutationFn: (d: Device) => api(`/api/staff/devices/${d._id}`, { method: 'DELETE' }), onSuccess: refresh });
  const host = typeof window !== 'undefined' ? window.location.hostname : '';
  const https = typeof window !== 'undefined' && window.location.protocol === 'https:';
  const port = typeof window !== 'undefined' ? window.location.port || (https ? '443' : '80') : '80';
  const err = add.error ?? toggle.error ?? toggleAuto.error ?? remove.error ?? devices.error;
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="md" PaperProps={dialogPaperProps}>
      <FormDialogTitle title="Attendance machines (live)" subtitle="The machine sends every punch to this system by itself (ADMS / Cloud Server). No USB needed." />
      <DialogContent sx={dialogContentSx}>
        <Stack spacing={2} sx={{ pt: 0.5 }}>
          {err && <Alert severity="error">{errorMessage(err)}</Alert>}
          <Box sx={{ p: 1.5, borderRadius: 2, bgcolor: 'action.hover' }}>
            <Typography fontWeight={800} fontSize={14} sx={{ mb: 0.5 }}>
              On the machine: Menu → Comm. → Cloud Server Setting (ADMS)
            </Typography>
            <Typography variant="body2" component="div">
              • Enable domain name: <b>ON</b> &nbsp;• Server address: <b>{host}</b> &nbsp;• Server port: <b>{port}</b>
              <br />• Proxy: OFF &nbsp;• Network: LAN cable or Wi-Fi with internet, DNS set (e.g. 8.8.8.8)
              <br />• Date/time on the machine must be correct (Pakistan time). Then add its serial number below.
              {https && (
                <>
                  <br />• If the machine cannot use HTTPS, use port <b>80</b> (the server must answer <code>/iclock</code> on plain HTTP).
                </>
              )}
            </Typography>
          </Box>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
            <TextField size="small" label="Name" placeholder="Main gate" value={name} onChange={(e) => setName(e.target.value)} sx={{ flex: 1 }} />
            <TextField size="small" label="Serial number" placeholder="Menu → System Info → Device Info" value={serial} onChange={(e) => setSerial(e.target.value.toUpperCase())} sx={{ flex: 1 }} />
            <SubmitButton size="small" loading={add.isPending} disabled={name.trim().length < 2 || serial.trim().length < 6} onClick={() => add.mutate()}>
              Add machine
            </SubmitButton>
          </Stack>
          <Box sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 2 }}>
            {(devices.data ?? []).length === 0 && (
              <Typography color="text.secondary" sx={{ p: 2 }}>
                No machine yet.
              </Typography>
            )}
            {(devices.data ?? []).map((d) => (
              <Stack key={d._id} direction="row" spacing={1.5} alignItems="center" sx={{ px: 1.5, py: 1.25, borderBottom: '1px solid', borderColor: 'divider', opacity: d.isActive ? 1 : 0.55 }}>
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography fontWeight={800}>
                    {d.name}{' '}
                    <Chip size="small" label={!d.isActive ? 'Off' : online(d) ? 'Online' : d.lastSeenAt ? 'Offline' : 'Waiting'} color={!d.isActive ? 'default' : online(d) ? 'success' : d.lastSeenAt ? 'error' : 'warning'} sx={{ height: 18, fontSize: 11 }} />
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    SN {d.serialNumber}
                    {d.lastSeenAt ? ` · last call ${formatPkDateTime(d.lastSeenAt)}` : ' · has not called yet'}
                    {d.lastPunchAt ? ` · last punch ${formatPkDateTime(d.lastPunchAt)}` : ''} · {d.punchesReceived} punches
                    {d.lastIp ? ` · ${d.lastIp}` : ''}
                  </Typography>
                  <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                    {d.autoMark ? `Attendance marked automatically${d.lastAutoMarkAt ? ` · last run ${formatPkDateTime(d.lastAutoMarkAt)}` : ''}` : 'Auto-mark off: use “Mark from punches”'}
                  </Typography>
                </Box>
                <Tooltip title={d.autoMark ? 'Auto-mark attendance: on' : 'Auto-mark attendance: off'}>
                  <Chip size="small" label={d.autoMark ? 'Auto' : 'Manual'} color={d.autoMark ? 'primary' : 'default'} variant={d.autoMark ? 'filled' : 'outlined'} onClick={() => toggleAuto.mutate(d)} />
                </Tooltip>
                <Tooltip title={d.isActive ? 'Stop accepting from this machine' : 'Accept again'}>
                  <Switch checked={d.isActive} onChange={() => toggle.mutate(d)} />
                </Tooltip>
                <Tooltip title="Remove">
                  <IconButton size="small" onClick={() => window.confirm(`Remove ${d.name}? Punches already received stay.`) && remove.mutate(d)}>
                    <DeleteOutlineIcon fontSize="small" />
                  </IconButton>
                </Tooltip>
              </Stack>
            ))}
          </Box>
          <Typography variant="caption" color="text.secondary">
            Staff are matched by their device number (Staff → edit → Device no. = User ID on the machine). Punches are saved as they come. With Auto on, attendance is marked after every punch and every 15 minutes (finished duties and absences); hand marks and leave are never changed.
          </Typography>
        </Stack>
      </DialogContent>
      <DialogActions sx={dialogActionsSx}>
        <Button onClick={onClose} sx={dialogCancelBtnSx}>
          Close
        </Button>
      </DialogActions>
    </Dialog>
  );
}

type ApplyResult = { present: number; late: number; half_day: number; absent: number; kept: number; off: number; pending: number };

/** Punches already received (live machine or earlier imports) → attendance for a date range. */
export function MarkFromPunchesDialog({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const today = pkDate();
  const [range, setRange] = useState({ from: today.slice(0, 8) + '01', to: today });
  const [done, setDone] = useState<ApplyResult | null>(null);
  const apply = useMutation({
    mutationFn: () => api<ApplyResult>('/api/staff/punches/apply', { body: range }),
    onSuccess: (r) => (setDone(r), onDone()),
  });
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs" PaperProps={dialogPaperProps}>
      <FormDialogTitle title="Mark attendance from punches" subtitle="Hand marks and leave are kept. Duties not finished yet are left for later." />
      <DialogContent sx={dialogContentSx}>
        <Stack spacing={2} sx={{ pt: 0.5 }}>
          {apply.isError && <Alert severity="error">{errorMessage(apply.error)}</Alert>}
          <Stack direction="row" spacing={1.5}>
            <TextField size="small" type="date" label="From" value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} slotProps={{ inputLabel: { shrink: true }, htmlInput: { max: today } }} />
            <TextField size="small" type="date" label="To" value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} slotProps={{ inputLabel: { shrink: true }, htmlInput: { max: today } }} />
          </Stack>
          {done && (
            <Alert severity="success">
              Present {done.present}, late {done.late}, half day {done.half_day}, absent {done.absent}. Kept hand marks / leave {done.kept}; off days {done.off}
              {done.pending ? `; ${done.pending} duties not finished yet` : ''}.
            </Alert>
          )}
        </Stack>
      </DialogContent>
      <DialogActions sx={dialogActionsSx}>
        <Button onClick={onClose} sx={dialogCancelBtnSx}>
          {done ? 'Close' : 'Cancel'}
        </Button>
        {!done && (
          <SubmitButton loading={apply.isPending} disabled={!range.from || !range.to} onClick={() => apply.mutate()}>
            Mark attendance
          </SubmitButton>
        )}
      </DialogActions>
    </Dialog>
  );
}
