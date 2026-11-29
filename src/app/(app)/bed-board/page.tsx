'use client';

import AddOutlinedIcon from '@mui/icons-material/AddOutlined';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import HotelOutlinedIcon from '@mui/icons-material/HotelOutlined';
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
  Menu,
  MenuItem,
  Paper,
  Stack,
  Switch,
  Tab,
  Tabs,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { FormDialogTitle, SubmitButton, dialogActionsSx, dialogCancelBtnSx, dialogContentSx, dialogPaperProps } from '@/components/DialogUI';
import { ListCardsSkeleton } from '@/components/LoadingUI';
import { actionBtnSx } from '@/components/TableUI';
import { showAppToast } from '@/components/AppToast';
import { api, errorMessage } from '@/lib/api-client';
import { formatRs } from '@/lib/money';
import { useSession } from '@/app/_providers/SessionContext';
import { AdmitDialog, ErDialog, useBoard } from '@/features/ipd/AdmitDialogs';
import { TRIAGE_COLOR, type AdmissionView, type BedView, type OtRoomView, type WardView } from '@/features/ipd/types';

const STATUS_COLOR: Record<BedView['status'], string> = {
  available: '#16a34a',
  occupied: '#2563eb',
  reserved: '#7c3aed',
  cleaning: '#d97706',
  maintenance: '#6b7280',
};
const STATUS_LABEL: Record<BedView['status'], string> = {
  available: 'Free',
  occupied: 'Occupied',
  reserved: 'Reserved',
  cleaning: 'Cleaning',
  maintenance: 'Maintenance',
};

function since(d: string): string {
  const ms = Date.now() - +new Date(d);
  const h = Math.floor(ms / 3_600_000);
  if (h < 24) return `${h}h ${Math.floor((ms % 3_600_000) / 60_000)}m`;
  return `${Math.floor(h / 24)}d ${h % 24}h`;
}

/* ── Setup dialogs ───────────────────────────────────────── */

function WardDialog({ ward, onClose }: { ward: WardView | null; onClose: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ name: ward?.name ?? '', rateType: ward?.rateType ?? 'daily', rate: String(ward?.rate ?? ''), isEmergency: ward?.isEmergency ?? false, isActive: ward?.isActive ?? true, bedCount: '' });
  const save = useMutation({
    mutationFn: () => {
      const body = { ...f, rate: Number(f.rate || 0), bedCount: f.bedCount ? Number(f.bedCount) : undefined };
      return ward ? api(`/api/bed-board/wards/${ward._id}`, { method: 'PATCH', body }) : api('/api/bed-board/wards', { body });
    },
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['bed-board'] }); onClose(); },
  });
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs" PaperProps={dialogPaperProps}>
      <FormDialogTitle title={ward ? 'Edit ward' : 'Add ward'} subtitle="An Emergency ward's beds are the ER bays (usually hourly)." />
      <DialogContent sx={dialogContentSx}>
        <Stack spacing={2} sx={{ pt: 0.5 }}>
          {save.isError && <Alert severity="error">{errorMessage(save.error)}</Alert>}
          <TextField label="Name" autoFocus value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="General Ward, Private Room, ICU…" />
          <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: '1fr 1fr' }}>
            <TextField select label="Charged" value={f.rateType} onChange={(e) => setF({ ...f, rateType: e.target.value as 'daily' | 'hourly' })}>
              <MenuItem value="daily">Per day</MenuItem>
              <MenuItem value="hourly">Per hour</MenuItem>
            </TextField>
            <TextField label="Rate (Rs)" type="number" value={f.rate} onChange={(e) => setF({ ...f, rate: e.target.value })} />
          </Box>
          {!ward && <TextField label="Number of beds to add" type="number" value={f.bedCount} onChange={(e) => setF({ ...f, bedCount: e.target.value })} helperText='Named "Bed 1…" (or "Bay 1…" for Emergency)' />}
          <FormControlLabel control={<Checkbox checked={f.isEmergency} onChange={(e) => setF({ ...f, isEmergency: e.target.checked, rateType: e.target.checked ? 'hourly' : f.rateType })} />} label="Emergency ward (ER bays)" />
          {ward && <FormControlLabel control={<Switch checked={f.isActive} onChange={(e) => setF({ ...f, isActive: e.target.checked })} />} label="Active" />}
        </Stack>
      </DialogContent>
      <DialogActions sx={dialogActionsSx}>
        <Button onClick={onClose} sx={dialogCancelBtnSx}>
          Cancel
        </Button>
        <SubmitButton loading={save.isPending} disabled={f.name.trim().length < 2 || f.rate === ''} onClick={() => save.mutate()}>
          Save
        </SubmitButton>
      </DialogActions>
    </Dialog>
  );
}

function SimpleNameDialog({ title, label, onSave, onClose, extra }: { title: string; label: string; onSave: (name: string, extra: string) => Promise<unknown>; onClose: () => void; extra?: { label: string; options: [string, string][] } }) {
  const [name, setName] = useState('');
  const [ex, setEx] = useState(extra?.options[0][0] ?? '');
  const save = useMutation({ mutationFn: () => onSave(name, ex), onSuccess: onClose });
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs" PaperProps={dialogPaperProps}>
      <FormDialogTitle title={title} />
      <DialogContent sx={dialogContentSx}>
        <Stack spacing={2} sx={{ pt: 1 }}>
          {save.isError && <Alert severity="error">{errorMessage(save.error)}</Alert>}
          <TextField label={label} autoFocus value={name} onChange={(e) => setName(e.target.value)} />
          {extra && (
            <TextField select label={extra.label} value={ex} onChange={(e) => setEx(e.target.value)}>
              {extra.options.map(([v, l]) => (
                <MenuItem key={v} value={v}>
                  {l}
                </MenuItem>
              ))}
            </TextField>
          )}
        </Stack>
      </DialogContent>
      <DialogActions sx={dialogActionsSx}>
        <Button onClick={onClose} sx={dialogCancelBtnSx}>
          Cancel
        </Button>
        <SubmitButton loading={save.isPending} disabled={name.trim().length < 1} onClick={() => save.mutate()}>
          Save
        </SubmitButton>
      </DialogActions>
    </Dialog>
  );
}

/* ── Page ────────────────────────────────────────────────── */

export default function BedBoardPage() {
  const theme = useTheme();
  const router = useRouter();
  const qc = useQueryClient();
  const user = useSession();
  const canSetup = user.role === 'owner' || user.role === 'manager';
  const canAdmit = user.modules.includes('admissions');
  const canEr = user.modules.includes('emergency');
  const { data, isLoading, isError, error } = useBoard();
  const [tab, setTab] = useState<'board' | 'setup'>('board');
  const [menu, setMenu] = useState<{ el: HTMLElement; bed: BedView; ward: WardView } | null>(null);
  const [admitBed, setAdmitBed] = useState<string | null>(null);
  const [erBed, setErBed] = useState<string | null>(null);
  const [reserveBed, setReserveBed] = useState<BedView | null>(null);
  const [wardDlg, setWardDlg] = useState<WardView | 'new' | null>(null);
  const [bedFor, setBedFor] = useState<WardView | null>(null);
  const [otDlg, setOtDlg] = useState(false);

  const status = useMutation({
    mutationFn: ({ bedId, body }: { bedId: string; body: unknown }) => api(`/api/bed-board/beds/${bedId}`, { body }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['bed-board'] }),
    onError: (e) => showAppToast({ type: 'error', message: errorMessage(e) }),
  });

  const goTo = (a: AdmissionView) => router.push(`/admissions/${a._id}?print=slip`);
  const all = (data?.wards ?? []).flatMap((w) => w.beds.filter((b) => b.isActive));
  const counts = (Object.keys(STATUS_LABEL) as BedView['status'][]).map((s) => [s, all.filter((b) => b.status === s).length] as const);

  const pill = {
    minHeight: 0,
    bgcolor: alpha(theme.palette.text.primary, 0.05),
    borderRadius: 99,
    p: '4px',
    '& .MuiTabs-indicator': { height: '100%', borderRadius: 99, bgcolor: 'background.paper', boxShadow: theme.shadows[2], zIndex: 0 },
    '& .MuiTab-root': { zIndex: 1, minHeight: 0, py: 0.85, px: 2.2, borderRadius: 99, textTransform: 'none', fontWeight: 600 },
  } as const;

  return (
    <Stack spacing={2.5} sx={{ pb: 2 }}>
      <Box sx={{ display: 'flex', alignItems: { sm: 'flex-end' }, flexDirection: { xs: 'column', sm: 'row' }, gap: 2, justifyContent: 'space-between' }}>
        <Box>
          <Typography variant="body2" color="text.secondary" fontWeight={600}>
            Live, refreshes every 30 seconds
          </Typography>
          <Typography variant="h4" fontWeight={900} sx={{ letterSpacing: '-0.02em', mt: 0.25 }}>
            Bed Board
          </Typography>
        </Box>
        <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
          {counts.map(([s, n]) => (
            <Chip key={s} label={`${STATUS_LABEL[s]} ${n}`} sx={{ fontWeight: 700, bgcolor: alpha(STATUS_COLOR[s], 0.12), color: STATUS_COLOR[s] }} />
          ))}
        </Stack>
      </Box>

      {canSetup && (
        <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ ...pill, alignSelf: 'flex-start' }}>
          <Tab value="board" disableRipple label="Board" />
          <Tab value="setup" disableRipple label="Wards, beds & OT rooms" />
        </Tabs>
      )}

      {isError && <Alert severity="error">{errorMessage(error)}</Alert>}
      {isLoading && <ListCardsSkeleton count={3} />}

      {tab === 'board' && data && (
        <>
          {data.wards.length === 0 && (
            <Paper elevation={0} sx={{ p: 5, textAlign: 'center', borderRadius: '20px', border: '1px dashed', borderColor: 'divider' }}>
              <HotelOutlinedIcon sx={{ fontSize: 40, color: 'primary.main' }} />
              <Typography fontWeight={700}>No wards yet</Typography>
              <Typography variant="body2" color="text.secondary">
                {canSetup ? 'Open "Wards, beds & OT rooms" to add them.' : 'Ask the owner to add wards and beds.'}
              </Typography>
            </Paper>
          )}
          {data.wards
            .filter((w) => w.isActive)
            .map((w) => (
              <Paper key={w._id} elevation={0} sx={{ p: 2.25, borderRadius: '20px', border: '1px solid', borderColor: 'divider' }}>
                <Stack direction="row" alignItems="baseline" spacing={1.5} sx={{ mb: 1.5 }}>
                  <Typography fontWeight={800} fontSize={16}>
                    {w.name}
                  </Typography>
                  {w.isEmergency && <Chip size="small" color="error" label="Emergency" sx={{ height: 20, fontWeight: 800 }} />}
                  <Typography variant="caption" color="text.secondary">
                    {formatRs(w.rate)}/{w.rateType === 'hourly' ? 'hour' : 'day'} · {w.beds.filter((b) => b.status === 'available').length} free of {w.beds.filter((b) => b.isActive).length}
                  </Typography>
                </Stack>
                <Box sx={{ display: 'grid', gap: 1.25, gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))' }}>
                  {w.beds
                    .filter((b) => b.isActive)
                    .map((b) => {
                      const c = STATUS_COLOR[b.status];
                      const o = b.occupant;
                      return (
                        <Box
                          key={b._id}
                          onClick={(e) => (o ? router.push(`/admissions/${o.admissionId}`) : setMenu({ el: e.currentTarget, bed: b, ward: w }))}
                          sx={{
                            p: 1.5,
                            minHeight: 96,
                            borderRadius: 2,
                            cursor: 'pointer',
                            border: '1.5px solid',
                            borderColor: alpha(c, 0.45),
                            bgcolor: alpha(c, 0.06),
                            borderLeft: `5px solid ${o?.triage ? TRIAGE_COLOR[o.triage] : c}`,
                            transition: 'transform .12s',
                            '&:hover': { transform: 'translateY(-2px)', boxShadow: 3 },
                          }}
                        >
                          <Stack direction="row" justifyContent="space-between" alignItems="center">
                            <Typography fontWeight={900}>{b.name}</Typography>
                            <Typography variant="caption" fontWeight={800} sx={{ color: c }}>
                              {STATUS_LABEL[b.status]}
                            </Typography>
                          </Stack>
                          {o ? (
                            <>
                              <Typography fontWeight={700} fontSize={13.5} noWrap>
                                {o.patient}
                              </Typography>
                              <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }} noWrap>
                                {o.number} · {since(o.since)}
                              </Typography>
                              {o.doctor && (
                                <Typography variant="caption" color="text.secondary" noWrap sx={{ display: 'block' }}>
                                  {o.doctor}
                                </Typography>
                              )}
                            </>
                          ) : b.status === 'reserved' ? (
                            <Typography variant="caption" color="text.secondary">
                              {b.reservedFor?.name} {b.reservedFor?.reason ? `· ${b.reservedFor.reason}` : ''}
                            </Typography>
                          ) : (
                            <Typography variant="caption" color="text.secondary">
                              Tap for options
                            </Typography>
                          )}
                        </Box>
                      );
                    })}
                </Box>
              </Paper>
            ))}
        </>
      )}

      {tab === 'setup' && data && (
        <Stack spacing={2}>
          <Stack direction="row" spacing={1.5}>
            <Button variant="contained" startIcon={<AddOutlinedIcon />} onClick={() => setWardDlg('new')} sx={{ borderRadius: 2, fontWeight: 700 }}>
              Add ward
            </Button>
            <Button variant="outlined" startIcon={<AddOutlinedIcon />} onClick={() => setOtDlg(true)} sx={{ borderRadius: 2, fontWeight: 700 }}>
              Add OT room
            </Button>
          </Stack>
          {data.wards.map((w) => (
            <Paper key={w._id} elevation={0} sx={{ p: 2, borderRadius: '20px', border: '1px solid', borderColor: 'divider', opacity: w.isActive ? 1 : 0.55 }}>
              <Stack direction="row" alignItems="center" spacing={1.5}>
                <Box sx={{ flex: 1 }}>
                  <Typography fontWeight={800}>
                    {w.name} {w.isEmergency && <Chip size="small" color="error" label="Emergency" sx={{ ml: 1, height: 20 }} />}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    {formatRs(w.rate)} per {w.rateType === 'hourly' ? 'hour' : 'day'} · {w.beds.length} bed(s): {w.beds.map((b) => b.name).join(', ')}
                  </Typography>
                </Box>
                <Button size="small" startIcon={<AddOutlinedIcon />} onClick={() => setBedFor(w)}>
                  Bed
                </Button>
                <Tooltip title="Edit ward">
                  <IconButton size="small" sx={actionBtnSx} onClick={() => setWardDlg(w)}>
                    <EditOutlinedIcon fontSize="small" />
                  </IconButton>
                </Tooltip>
              </Stack>
            </Paper>
          ))}
          <Paper elevation={0} sx={{ p: 2, borderRadius: '20px', border: '1px solid', borderColor: 'divider' }}>
            <Typography fontWeight={800}>OT rooms</Typography>
            <Typography variant="body2" color="text.secondary">
              {data.otRooms.length ? data.otRooms.map((r: OtRoomView) => r.name).join(', ') : 'None yet.'}
            </Typography>
          </Paper>
        </Stack>
      )}

      {/* Free-bed actions */}
      <Menu anchorEl={menu?.el} open={Boolean(menu)} onClose={() => setMenu(null)}>
        {menu && menu.bed.status !== 'maintenance' && menu.bed.status !== 'cleaning' && !menu.ward.isEmergency && canAdmit && (
          <MenuItem onClick={() => { setAdmitBed(menu.bed._id); setMenu(null); }}>Admit patient here</MenuItem>
        )}
        {menu && menu.bed.status !== 'maintenance' && menu.bed.status !== 'cleaning' && menu.ward.isEmergency && canEr && (
          <MenuItem onClick={() => { setErBed(menu.bed._id); setMenu(null); }}>Register ER patient here</MenuItem>
        )}
        {menu?.bed.status === 'available' && (
          <MenuItem onClick={() => { setReserveBed(menu.bed); setMenu(null); }}>Reserve…</MenuItem>
        )}
        {menu?.bed.status === 'available' && (
          <MenuItem onClick={() => { status.mutate({ bedId: menu.bed._id, body: { status: 'maintenance' } }); setMenu(null); }}>Maintenance</MenuItem>
        )}
        {menu?.bed.status === 'cleaning' && (
          <MenuItem onClick={() => { status.mutate({ bedId: menu.bed._id, body: { status: 'available' } }); setMenu(null); }}>Mark clean</MenuItem>
        )}
        {(menu?.bed.status === 'reserved' || menu?.bed.status === 'maintenance') && (
          <MenuItem onClick={() => { status.mutate({ bedId: menu.bed._id, body: { status: 'available' } }); setMenu(null); }}>Make available</MenuItem>
        )}
      </Menu>

      {admitBed && <AdmitDialog initialBedId={admitBed} onClose={() => setAdmitBed(null)} onDone={goTo} />}
      {erBed && <ErDialog initialBedId={erBed} onClose={() => setErBed(null)} onDone={goTo} />}
      {reserveBed && (
        <SimpleNameDialog
          title={`Reserve ${reserveBed.name}`}
          label="Reserved for (name)"
          extra={{ label: 'Reason', options: [['Planned admission', 'Planned admission'], ['Surgery tomorrow', 'Surgery tomorrow'], ['VIP', 'VIP'], ['Other', 'Other']] }}
          onSave={(name, reason) => api(`/api/bed-board/beds/${reserveBed._id}`, { body: { status: 'reserved', reservedName: name, reservedReason: reason } }).then(() => qc.invalidateQueries({ queryKey: ['bed-board'] }))}
          onClose={() => setReserveBed(null)}
        />
      )}
      {wardDlg && <WardDialog ward={wardDlg === 'new' ? null : wardDlg} onClose={() => setWardDlg(null)} />}
      {bedFor && (
        <SimpleNameDialog
          title={`Add bed to ${bedFor.name}`}
          label="Bed name"
          onSave={(name) => api('/api/bed-board/beds', { body: { wardId: bedFor._id, name } }).then(() => qc.invalidateQueries({ queryKey: ['bed-board'] }))}
          onClose={() => setBedFor(null)}
        />
      )}
      {otDlg && (
        <SimpleNameDialog
          title="Add OT room"
          label="Room name"
          extra={{ label: 'Type', options: [['ot', 'Operation theatre'], ['minor_ot', 'Minor OT'], ['cath_lab', 'Cath lab'], ['dialysis', 'Dialysis'], ['derm', 'Derm / procedure room']] }}
          onSave={(name, unit) => api('/api/bed-board/ot-rooms', { body: { name, unit } }).then(() => qc.invalidateQueries({ queryKey: ['bed-board'] }))}
          onClose={() => setOtDlg(false)}
        />
      )}
    </Stack>
  );
}
