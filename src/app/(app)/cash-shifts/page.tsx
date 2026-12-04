'use client';

import LockOpenOutlinedIcon from '@mui/icons-material/LockOpenOutlined';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import PrintOutlinedIcon from '@mui/icons-material/PrintOutlined';
import VerifiedOutlinedIcon from '@mui/icons-material/VerifiedOutlined';
import { Alert, Box, Button, Chip, Dialog, DialogActions, DialogContent, IconButton, Paper, Stack, TextField, Tooltip, Typography } from '@mui/material';
import { alpha, darken, useTheme } from '@mui/material/styles';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { FormDialogTitle, SubmitButton, dialogActionsSx, dialogCancelBtnSx, dialogContentSx, dialogPaperProps } from '@/components/DialogUI';
import { TableBody, TableCell, TableHead, TableRow, TablePageShell, actionBtnSx, tableSx } from '@/components/TableUI';
import { ListCardsSkeleton } from '@/components/LoadingUI';
import { showAppToast } from '@/components/AppToast';
import { api, errorMessage } from '@/lib/api-client';
import { formatRs, PAYMENT_METHOD_LABEL, type PaymentMethod } from '@/lib/money';
import { formatPkDateTime } from '@/lib/tz';
import { useSession } from '@/app/_providers/SessionContext';
import { useBusinessSettings } from '@/features/opd/queries';
import { printHtml } from '@/features/opd/printToken';
import { shiftReportHtml } from '@/features/shifts/printShift';
import type { ShiftOverview, ShiftTotalsView, ShiftView } from '@/features/shifts/types';

export default function CashShiftsPage() {
  const theme = useTheme();
  const qc = useQueryClient();
  const user = useSession();
  const { data: business } = useBusinessSettings();
  const { data, isLoading, isError, error } = useQuery({ queryKey: ['shifts'], queryFn: () => api<ShiftOverview>('/api/cash-shifts'), refetchInterval: 20_000 });
  const [float, setFloat] = useState('');
  const [closing, setClosing] = useState(false);
  const [counted, setCounted] = useState('');
  const [note, setNote] = useState('');
  const [approving, setApproving] = useState<ShiftView | null>(null);
  const [approveNote, setApproveNote] = useState('');
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['shifts'] });
    void qc.invalidateQueries({ queryKey: ['my-shift'] });
  };

  const open = useMutation({ mutationFn: () => api('/api/cash-shifts', { body: { openingFloat: Number(float || 0) } }), onSuccess: () => { setFloat(''); refresh(); showAppToast({ type: 'success', message: 'Shift opened' }); } });
  const close = useMutation({
    mutationFn: () => api<ShiftView>('/api/cash-shifts/close', { body: { countedCash: Number(counted || 0), note: note || undefined } }),
    onSuccess: (shift) => {
      setClosing(false);
      refresh();
      showAppToast({ type: 'success', message: 'Shift closed' });
      void printShift(shift._id);
    },
  });
  const approve = useMutation({
    mutationFn: () => api(`/api/cash-shifts/${approving!._id}/approve`, { body: { note: approveNote || undefined } }),
    onSuccess: () => { setApproving(null); refresh(); },
  });

  async function printShift(id: string) {
    if (!business) return;
    try {
      const d = await api<{ shift: ShiftView; totals: ShiftTotalsView }>(`/api/cash-shifts/${id}`);
      printHtml(shiftReportHtml(d.shift, d.totals, business));
    } catch (e) {
      showAppToast({ type: 'error', message: errorMessage(e) });
    }
  }

  if (isLoading) return <ListCardsSkeleton count={4} />;
  if (isError || !data) return <Alert severity="error">{errorMessage(error)}</Alert>;
  const mine = data.mine;
  const live = data.live;
  const diff = counted === '' || !live ? 0 : Number(counted) - live.expectedCash;

  return (
    <Stack spacing={2.5}>
      {/* My shift */}
      <Paper
        elevation={0}
        sx={{
          p: 3,
          borderRadius: '24px',
          color: mine ? '#fff' : 'text.primary',
          background: mine
            ? `linear-gradient(160deg, ${theme.palette.primary.dark} 0%, ${darken(theme.palette.primary.main, 0.42)} 100%)`
            : theme.palette.background.paper,
          border: mine ? 'none' : '1px solid',
          borderColor: 'divider',
        }}
      >
        {mine && live ? (
          <Stack direction={{ xs: 'column', md: 'row' }} spacing={3} justifyContent="space-between" alignItems={{ md: 'center' }}>
            <Box>
              <Typography variant="caption" sx={{ opacity: 0.8, fontWeight: 800, letterSpacing: '0.08em' }}>
                MY SHIFT #{mine.shiftNumber} · OPEN SINCE {formatPkDateTime(mine.openedAt).toUpperCase()}
              </Typography>
              <Typography sx={{ fontSize: 44, fontWeight: 900, lineHeight: 1.1, mt: 1 }}>{formatRs(live.expectedCash)}</Typography>
              <Typography sx={{ opacity: 0.85 }}>
                Cash that should be in the drawer · float {formatRs(mine.openingFloat)} + in {formatRs(live.cashIn)} − out {formatRs(live.cashOut)}
              </Typography>
              <Stack direction="row" spacing={1} sx={{ mt: 1.5 }} flexWrap="wrap" useFlexGap>
                {live.byMethod
                  .filter((m) => m.method !== 'cash')
                  .map((m) => (
                    <Chip key={m.method} size="small" label={`${PAYMENT_METHOD_LABEL[m.method as PaymentMethod] ?? m.method}: ${formatRs(m.in - m.out)}`} sx={{ bgcolor: alpha('#fff', 0.18), color: '#fff', fontWeight: 700 }} />
                  ))}
              </Stack>
            </Box>
            <Stack direction="row" spacing={1.5}>
              <Button variant="outlined" startIcon={<PrintOutlinedIcon />} onClick={() => void printShift(mine._id)} sx={{ borderRadius: 2, color: '#fff', borderColor: alpha('#fff', 0.5) }}>
                X report
              </Button>
              <Button variant="contained" startIcon={<LockOutlinedIcon />} onClick={() => { setCounted(''); setNote(''); setClosing(true); }} sx={{ borderRadius: 2, bgcolor: '#fff', color: 'primary.dark', fontWeight: 800, '&:hover': { bgcolor: alpha('#fff', 0.9) } }}>
                Close shift
              </Button>
            </Stack>
          </Stack>
        ) : (
          <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} justifyContent="space-between" alignItems={{ md: 'center' }}>
            <Box>
              <Typography variant="h5">No open shift</Typography>
              <Typography color="text.secondary">
                Open a shift with the cash already in the drawer. Every payment you take is then counted in it.
              </Typography>
            </Box>
            <Stack direction="row" spacing={1.5}>
              <TextField size="small" label="Opening float (Rs)" type="number" value={float} onChange={(e) => setFloat(e.target.value)} sx={{ width: 180 }} />
              <Button variant="contained" startIcon={<LockOpenOutlinedIcon />} loading={open.isPending} onClick={() => open.mutate()} sx={{ borderRadius: 2, fontWeight: 700 }}>
                Open shift
              </Button>
            </Stack>
          </Stack>
        )}
        {open.isError && <Alert severity="error" sx={{ mt: 2 }}>{errorMessage(open.error)}</Alert>}
      </Paper>

      {/* All shifts */}
      <TablePageShell title="Shifts" subtitle={data.canApprove ? 'All cashiers in this branch. Short / over needs approval by someone else.' : 'Your recent shifts.'}>
        <TableHead sx={tableSx.head}>
          <TableRow>
            <TableCell>#</TableCell>
            <TableCell>Cashier</TableCell>
            <TableCell>Opened / closed</TableCell>
            <TableCell align="right">Expected</TableCell>
            <TableCell align="right">Counted</TableCell>
            <TableCell align="right">Short / over</TableCell>
            <TableCell>Status</TableCell>
            <TableCell align="right" />
          </TableRow>
        </TableHead>
        <TableBody>
          {data.shifts.map((s) => {
            const d = s.difference ?? 0;
            return (
              <TableRow key={s._id} sx={tableSx.row}>
                <TableCell sx={{ fontWeight: 800 }}>{s.shiftNumber}</TableCell>
                <TableCell>{s.userName}</TableCell>
                <TableCell>
                  <Typography variant="body2">{formatPkDateTime(s.openedAt)}</Typography>
                  <Typography variant="caption" color="text.secondary">
                    {s.closedAt ? formatPkDateTime(s.closedAt) : 'still open'}
                  </Typography>
                </TableCell>
                <TableCell align="right">{formatRs(s.status === 'open' ? (s.live?.expectedCash ?? 0) : (s.expectedCash ?? 0))}</TableCell>
                <TableCell align="right">{s.status === 'closed' ? formatRs(s.countedCash ?? 0) : '—'}</TableCell>
                <TableCell align="right" sx={{ fontWeight: 800, color: d < 0 ? 'error.main' : d > 0 ? 'warning.dark' : 'text.secondary' }}>
                  {s.status === 'closed' ? (d === 0 ? '—' : `${d < 0 ? 'Short' : 'Over'} ${formatRs(Math.abs(d))}`) : ''}
                  {s.closeNote && (
                    <Typography variant="caption" color="text.secondary" sx={{ display: 'block', fontWeight: 400 }}>
                      {s.closeNote}
                    </Typography>
                  )}
                </TableCell>
                <TableCell>
                  {s.status === 'open' ? (
                    <Chip size="small" color="info" label="Open" />
                  ) : s.approval.status === 'pending' ? (
                    <Chip size="small" color="warning" label="Needs approval" />
                  ) : s.approval.status === 'approved' ? (
                    <Tooltip title={`${s.approval.byName ?? ''}${s.approval.note ? `: ${s.approval.note}` : ''}`}>
                      <Chip size="small" color="success" label="Approved" />
                    </Tooltip>
                  ) : (
                    <Chip size="small" label="Closed" />
                  )}
                </TableCell>
                <TableCell align="right">
                  <Stack direction="row" spacing={0.75} justifyContent="flex-end">
                    {data.canApprove && s.approval.status === 'pending' && s.userId !== user.id && (
                      <Tooltip title="Approve short / over">
                        <IconButton size="small" color="success" sx={actionBtnSx} onClick={() => { setApproveNote(''); setApproving(s); }}>
                          <VerifiedOutlinedIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                    )}
                    <Tooltip title={s.status === 'open' ? 'X report' : 'Z report'}>
                      <IconButton size="small" sx={actionBtnSx} onClick={() => void printShift(s._id)}>
                        <PrintOutlinedIcon fontSize="small" />
                      </IconButton>
                    </Tooltip>
                  </Stack>
                </TableCell>
              </TableRow>
            );
          })}
          {data.shifts.length === 0 && (
            <TableRow>
              <TableCell colSpan={8} align="center" sx={{ py: 5, color: 'text.secondary' }}>
                No shifts yet.
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </TablePageShell>

      {closing && live && mine && (
        <Dialog open onClose={() => setClosing(false)} fullWidth maxWidth="xs" PaperProps={dialogPaperProps}>
          <FormDialogTitle title={`Close shift #${mine.shiftNumber}`} subtitle="Count the cash in the drawer and type the total." />
          <DialogContent sx={dialogContentSx}>
            <Stack spacing={2} sx={{ pt: 0.5 }}>
              {close.isError && <Alert severity="error">{errorMessage(close.error)}</Alert>}
              <Stack direction="row" justifyContent="space-between">
                <Typography color="text.secondary">Expected cash</Typography>
                <Typography fontWeight={800}>{formatRs(live.expectedCash)}</Typography>
              </Stack>
              <TextField label="Counted cash (Rs)" type="number" autoFocus value={counted} onChange={(e) => setCounted(e.target.value)} />
              {counted !== '' && diff !== 0 && (
                <Box sx={{ p: 1.5, borderRadius: 2, bgcolor: alpha(diff < 0 ? theme.palette.error.main : theme.palette.warning.main, 0.1) }}>
                  <Typography fontWeight={800} color={diff < 0 ? 'error.main' : 'warning.dark'}>
                    {diff < 0 ? 'Short' : 'Over'} by {formatRs(Math.abs(diff))}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    Write what happened. The owner, manager or accountant will approve it.
                  </Typography>
                </Box>
              )}
              <TextField label={diff !== 0 && counted !== '' ? 'Note (required)' : 'Note (optional)'} value={note} onChange={(e) => setNote(e.target.value)} />
            </Stack>
          </DialogContent>
          <DialogActions sx={dialogActionsSx}>
            <Button onClick={() => setClosing(false)} sx={dialogCancelBtnSx}>
              Cancel
            </Button>
            <SubmitButton loading={close.isPending} disabled={counted === '' || (diff !== 0 && note.trim().length < 3)} onClick={() => close.mutate()}>
              Close & print Z
            </SubmitButton>
          </DialogActions>
        </Dialog>
      )}

      {approving && (
        <Dialog open onClose={() => setApproving(null)} fullWidth maxWidth="xs" PaperProps={dialogPaperProps}>
          <FormDialogTitle title={`Approve shift #${approving.shiftNumber}`} subtitle={`${approving.userName} · ${(approving.difference ?? 0) < 0 ? 'short' : 'over'} ${formatRs(Math.abs(approving.difference ?? 0))} · "${approving.closeNote ?? ''}"`} />
          <DialogContent sx={dialogContentSx}>
            {approve.isError && <Alert severity="error" sx={{ mb: 1.5 }}>{errorMessage(approve.error)}</Alert>}
            <TextField fullWidth label="Your note (optional)" value={approveNote} onChange={(e) => setApproveNote(e.target.value)} sx={{ mt: 1 }} />
          </DialogContent>
          <DialogActions sx={dialogActionsSx}>
            <Button onClick={() => setApproving(null)} sx={dialogCancelBtnSx}>
              Cancel
            </Button>
            <SubmitButton loading={approve.isPending} onClick={() => approve.mutate()}>
              Approve
            </SubmitButton>
          </DialogActions>
        </Dialog>
      )}
    </Stack>
  );
}
