'use client';

import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import { Alert, Box, Button, Chip, Collapse, IconButton, MenuItem, Stack, TextField, Typography } from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { SearchField, TableBody, TableCell, TableHead, TablePageShell, TableRow, tableSx } from '@/components/TableUI';
import { TableRowsSkeleton } from '@/components/LoadingUI';
import { useDebounce } from '@/hooks/useDebounce';
import { api, errorMessage } from '@/lib/api-client';
import { ROLE_LABEL, type Role } from '@/lib/access';
import { formatPkDateTime, pkDate } from '@/lib/tz';

interface Row {
  _id: string;
  userName?: string;
  userRole?: string;
  action: string;
  entity: string;
  entityLabel?: string;
  oldValue?: unknown;
  newValue?: unknown;
  reason?: string;
  at: string;
}
interface Page {
  rows: Row[];
  users: { id: string; name: string; role: string }[];
  nextBefore: string | null;
}

/** Action groups shown in the filter. The part before the dot in `action`. */
const GROUPS: Record<string, string> = {
  auth: 'Logins & passwords',
  token: 'OPD tokens',
  patient: 'Patients',
  appointment: 'Appointments',
  lab: 'Lab',
  prescription: 'Prescriptions',
  shift: 'Cash shifts',
  expense: 'Expenses',
  user: 'Users & access',
  settings: 'Settings',
  doctor: 'Doctors',
  department: 'Departments',
  service: 'Tests & services',
  admission: 'Admissions & ER',
  ot: 'OT',
  bed: 'Beds',
  ward: 'Wards',
};

/** Plain-language label for an action code. */
function actionLabel(a: string): string {
  const map: Record<string, string> = {
    'auth.login': 'Logged in',
    'auth.change_password': 'Changed password',
    'token.create': 'Issued token',
    'token.refund': 'Refund',
    'token.cancel': 'Cancelled token',
    'token.add_charge': 'Added to bill',
    'token.reopen': 'Reopened token',
    'patient.create': 'Added patient',
    'patient.update': 'Edited patient',
    'shift.open': 'Opened shift',
    'shift.close': 'Closed shift',
    'shift.close_difference': 'Closed shift with difference',
    'shift.approve': 'Approved short/over',
    'expense.create': 'Added expense',
    'expense.update': 'Edited expense',
    'expense.delete': 'Deleted expense',
    'user.create': 'Added user',
    'user.update': 'Changed user',
    'user.update_password_reset': 'Changed user + reset password',
    'settings.update': 'Changed settings',
    'lab.report_edit': 'Changed a ready lab report',
    'lab.import_tests': 'Imported lab tests',
    'appointment.book': 'Booked appointment',
    'appointment.reschedule': 'Moved appointment',
    'appointment.cancelled': 'Cancelled appointment',
    'appointment.no_show': 'Marked no-show',
    'prescription.save': 'Saved prescription',
    'admission.admit': 'Admitted',
    'admission.er_register': 'ER registration',
    'admission.transfer': 'Moved bed',
    'admission.convert': 'ER → IPD',
    'admission.add_charge': 'Added to IPD bill',
    'admission.deposit': 'Deposit',
    'admission.returned': 'Money returned',
    'admission.discount': 'IPD bill discount',
    'admission.refund_line': 'IPD line refund',
    'admission.discharge': 'Discharged',
    'admission.discharge_override': 'Discharged by override',
    'ot.book': 'Booked OT',
    'ot.completed': 'OT completed',
    'ot.cancelled': 'OT cancelled',
    'bed.status': 'Changed bed status',
  };
  return map[a] ?? a.replace(/[._]/g, ' ');
}

const RED = ['admission.discharge_override', 'admission.returned', 'admission.refund_line', 'admission.discount', 'token.refund', 'token.cancel', 'expense.delete', 'shift.close_difference', 'lab.report_edit', 'user.update_password_reset'];

export default function ActivityLogPage() {
  const theme = useTheme();
  const today = pkDate();
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [group, setGroup] = useState('');
  const [userId, setUserId] = useState('');
  const [search, setSearch] = useState('');
  const q = useDebounce(search, 300);
  const [open, setOpen] = useState<string | null>(null);

  const query = useInfiniteQuery({
    queryKey: ['activity', from, to, group, userId, q],
    queryFn: ({ pageParam }) =>
      api<Page>(`/api/activity-log?from=${from}&to=${to}&group=${group}&userId=${userId}&q=${encodeURIComponent(q)}${pageParam ? `&before=${encodeURIComponent(pageParam)}` : ''}`),
    initialPageParam: '' as string,
    getNextPageParam: (last) => last.nextBefore ?? undefined,
  });
  const rows = query.data?.pages.flatMap((p) => p.rows) ?? [];
  const users = query.data?.pages[0]?.users ?? [];

  return (
    <TablePageShell
      title="Activity Log"
      subtitle="Who did what, and when. Entries cannot be changed or deleted."
      fetching={query.isFetching && !query.isLoading}
      toolbar={
        <Stack direction="row" spacing={1.5} alignItems="center" flexWrap="wrap" useFlexGap sx={{ width: '100%' }}>
          <TextField size="small" type="date" label="From" value={from} onChange={(e) => setFrom(e.target.value || today)} slotProps={{ inputLabel: { shrink: true } }} />
          <TextField size="small" type="date" label="To" value={to} onChange={(e) => setTo(e.target.value || today)} slotProps={{ inputLabel: { shrink: true } }} />
          <TextField size="small" select label="Type" value={group} onChange={(e) => setGroup(e.target.value)} sx={{ minWidth: 170 }}>
            <MenuItem value="">Everything</MenuItem>
            {Object.entries(GROUPS).map(([k, v]) => (
              <MenuItem key={k} value={k}>
                {v}
              </MenuItem>
            ))}
          </TextField>
          <TextField size="small" select label="User" value={userId} onChange={(e) => setUserId(e.target.value)} sx={{ minWidth: 170 }}>
            <MenuItem value="">Everyone</MenuItem>
            {users.map((x) => (
              <MenuItem key={x.id} value={x.id}>
                {x.name}
              </MenuItem>
            ))}
          </TextField>
          <SearchField value={search} onChange={setSearch} placeholder="Patient, item or reason…" sx={{ width: { xs: '100%', md: 240 } }} />
        </Stack>
      }
      error={query.isError ? <Alert severity="error" sx={{ m: 2 }}>{errorMessage(query.error)}</Alert> : null}
      pager={
        query.hasNextPage ? (
          <Box sx={{ p: 1.5, textAlign: 'center' }}>
            <Button loading={query.isFetchingNextPage} onClick={() => void query.fetchNextPage()}>
              Load older
            </Button>
          </Box>
        ) : null
      }
    >
      <TableHead sx={tableSx.head}>
        <TableRow>
          <TableCell>When</TableCell>
          <TableCell>Who</TableCell>
          <TableCell>What</TableCell>
          <TableCell>On</TableCell>
          <TableCell>Reason</TableCell>
          <TableCell />
        </TableRow>
      </TableHead>
      <TableBody>
        {query.isLoading ? (
          <TableRowsSkeleton cols={6} rows={6} />
        ) : rows.length === 0 ? (
          <TableRow>
            <TableCell colSpan={6} align="center" sx={{ py: 5, color: 'text.secondary' }}>
              Nothing for these filters.
            </TableCell>
          </TableRow>
        ) : (
          rows.flatMap((r) => {
            const hasDetail = r.oldValue !== undefined || r.newValue !== undefined;
            const red = RED.includes(r.action);
            return [
              <TableRow key={r._id} sx={{ ...tableSx.row, bgcolor: red ? alpha(theme.palette.error.main, 0.04) : undefined }}>
                <TableCell sx={{ whiteSpace: 'nowrap' }}>{formatPkDateTime(r.at)}</TableCell>
                <TableCell>
                  <Typography variant="body2" fontWeight={700}>
                    {r.userName ?? '—'}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    {r.userRole ? (ROLE_LABEL[r.userRole as Role] ?? r.userRole) : ''}
                  </Typography>
                </TableCell>
                <TableCell>
                  <Chip size="small" label={actionLabel(r.action)} color={red ? 'error' : 'default'} variant={red ? 'filled' : 'outlined'} sx={{ fontWeight: 700 }} />
                </TableCell>
                <TableCell>{r.entityLabel ?? r.entity}</TableCell>
                <TableCell sx={{ color: 'text.secondary' }}>{r.reason ?? ''}</TableCell>
                <TableCell align="right">
                  {hasDetail && (
                    <IconButton size="small" onClick={() => setOpen(open === r._id ? null : r._id)} aria-label="Show details" sx={{ transform: open === r._id ? 'rotate(180deg)' : 'none', transition: 'transform .15s' }}>
                      <ExpandMoreIcon fontSize="small" />
                    </IconButton>
                  )}
                </TableCell>
              </TableRow>,
              hasDetail ? (
                <TableRow key={`${r._id}-d`}>
                  <TableCell colSpan={6} sx={{ p: 0, border: 0 }}>
                    <Collapse in={open === r._id} unmountOnExit>
                      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' }, gap: 2, p: 2, bgcolor: alpha(theme.palette.text.primary, 0.03), borderRadius: 2 }}>
                        {r.oldValue !== undefined && (
                          <Box>
                            <Typography variant="caption" fontWeight={800} color="text.secondary">
                              BEFORE
                            </Typography>
                            <Box component="pre" sx={{ m: 0, fontSize: 12, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                              {JSON.stringify(r.oldValue, null, 2)}
                            </Box>
                          </Box>
                        )}
                        {r.newValue !== undefined && (
                          <Box>
                            <Typography variant="caption" fontWeight={800} color="text.secondary">
                              AFTER
                            </Typography>
                            <Box component="pre" sx={{ m: 0, fontSize: 12, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                              {JSON.stringify(r.newValue, null, 2)}
                            </Box>
                          </Box>
                        )}
                      </Box>
                    </Collapse>
                  </TableCell>
                </TableRow>
              ) : null,
            ];
          })
        )}
      </TableBody>
    </TablePageShell>
  );
}
