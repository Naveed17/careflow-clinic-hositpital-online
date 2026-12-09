'use client';

import AddOutlinedIcon from '@mui/icons-material/AddOutlined';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  Divider,
  FormControlLabel,
  IconButton,
  MenuItem,
  Stack,
  Switch,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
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
import { SearchField, TableBody, TableCell, TableHead, TablePageShell, TableRow, actionBtnSx, tableSx } from '@/components/TableUI';
import { TableRowsSkeleton } from '@/components/LoadingUI';
import { DoctorAvatar } from '@/components/DoctorAvatar';
import { showAppToast } from '@/components/AppToast';
import { api, errorMessage } from '@/lib/api-client';
import {
  ACTION_PERMISSIONS,
  MODULES_BY_TYPE,
  MODULE_LABEL,
  PERMISSION_LABEL,
  ROLES_BY_TYPE,
  ROLE_LABEL,
  TRUSTED_ROLES,
  defaultPermissions,
  roleDefaultModules,
  type ActionPermission,
  type ModuleKey,
  type PermissionSet,
  type Role,
} from '@/lib/access';
import { formatPkDateTime } from '@/lib/tz';
import { useSession } from '@/app/_providers/SessionContext';
import { useDoctors } from '@/features/opd/queries';
import { PhoneField } from '@/components/PkFields';

interface UserRow {
  _id: string;
  name: string;
  email: string;
  phone: string | null;
  role: Role;
  avatar: string | null;
  branchId: string | null;
  branchName: string | null;
  isActive: boolean;
  lastLoginAt: string | null;
  moduleAccess: ModuleKey[];
  customModules: boolean;
  customPermissions: boolean;
  effectiveModules: ModuleKey[];
  effectivePermissions: PermissionSet;
  doctor: { id: string; name: string } | null;
  isSelf: boolean;
}

interface BranchRow {
  _id: string;
  name: string;
  isMain: boolean;
}

/* ── Edit / create dialog ────────────────────────────────── */

function UserDialog({ user, branches, onClose }: { user: UserRow | null; branches: BranchRow[]; onClose: () => void }) {
  const theme = useTheme();
  const me = useSession();
  const qc = useQueryClient();
  const type = me.business!.type;
  const isOwner = me.role === 'owner';
  const { data: doctors = [] } = useDoctors(true);

  const roleOptions = ROLES_BY_TYPE[type].filter((r) => isOwner || (r !== 'owner' && r !== 'manager'));

  const [name, setName] = useState(user?.name ?? '');
  const [email, setEmail] = useState(user?.email ?? '');
  const [phone, setPhone] = useState(user?.phone ?? '');
  const [role, setRole] = useState<Role>(user?.role ?? roleOptions.find((r) => r === 'receptionist' || r === 'cashier') ?? roleOptions[0]);
  const [branchId, setBranchId] = useState(user?.branchId ?? branches.find((b) => b.isMain)?._id ?? branches[0]?._id ?? '');
  const [password, setPassword] = useState('');
  const [isActive, setIsActive] = useState(user?.isActive ?? true);
  const [doctorId, setDoctorId] = useState(user?.doctor?.id ?? '');

  // Screens: role defaults, or a custom list.
  const [customModules, setCustomModules] = useState(user?.customModules ?? false);
  const [modules, setModules] = useState<ModuleKey[]>(user?.customModules ? user.moduleAccess : roleDefaultModules(role, type));
  // Permissions: role defaults, or custom.
  const [customPerms, setCustomPerms] = useState(user?.customPermissions ?? false);
  const [perms, setPerms] = useState<PermissionSet>(user?.effectivePermissions ?? defaultPermissions(role));

  const trusted = TRUSTED_ROLES.includes(role);
  const shownModules = customModules ? modules : roleDefaultModules(role, type);
  const shownPerms = trusted ? defaultPermissions(role) : customPerms ? perms : defaultPermissions(role);

  const changeRole = (r: Role) => {
    setRole(r);
    if (!customModules) setModules(roleDefaultModules(r, type));
    if (!customPerms) setPerms(defaultPermissions(r));
  };

  const mutation = useMutation({
    mutationFn: () => {
      const body = {
        name,
        phone,
        role,
        branchId,
        moduleAccess: customModules && role !== 'owner' ? modules : [],
        permissions: customPerms && !trusted ? perms : null,
        doctorId: role === 'doctor' || role === 'radiology_tech' || role === 'lab_tech' ? doctorId || null : null,
      };
      return user
        ? api(`/api/users/${user._id}`, { method: 'PATCH', body: { ...body, isActive, newPassword: password || undefined } })
        : api('/api/users', { body: { ...body, email, password } });
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['users'] });
      void qc.invalidateQueries({ queryKey: ['doctors'] });
      showAppToast({ type: 'success', message: user ? 'User updated' : 'User added' });
      onClose();
    },
  });

  const canSave = name.trim().length >= 2 && Boolean(branchId) && (user ? password === '' || password.length >= 8 : /\S+@\S+\.\S+/.test(email) && password.length >= 8);

  const typeModules = MODULES_BY_TYPE[type].filter((m) => m !== 'dashboard');

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="md" PaperProps={dialogPaperProps}>
      <FormDialogTitle title={user ? `Edit ${user.name}` : 'Add user'} subtitle="Login, role, branch, screens and what this person may do." />
      <DialogContent sx={dialogContentSx}>
        <Stack spacing={2.5} sx={{ pt: 0.5 }}>
          {mutation.isError && <Alert severity="error">{errorMessage(mutation.error)}</Alert>}

          <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' } }}>
            <TextField label="Full name" autoFocus value={name} onChange={(e) => setName(e.target.value)} />
            <TextField label="Email (login)" type="email" value={email} onChange={(e) => setEmail(e.target.value)} disabled={Boolean(user)} helperText={user ? 'Email cannot be changed' : undefined} />
            <PhoneField label="Mobile (optional)" value={phone} onChange={setPhone} />
            <TextField
              label={user ? 'New password (leave empty to keep)' : 'Password'}
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              helperText={password && password.length < 8 ? 'At least 8 characters' : user && password ? 'They will be logged out on all devices' : ' '}
              error={Boolean(password) && password.length < 8}
            />
            <TextField select label="Role" value={role} onChange={(e) => changeRole(e.target.value as Role)} disabled={user?.isSelf}>
              {roleOptions.map((r) => (
                <MenuItem key={r} value={r}>
                  {ROLE_LABEL[r]}
                </MenuItem>
              ))}
            </TextField>
            <TextField select label="Branch" value={branchId} onChange={(e) => setBranchId(e.target.value)}>
              {branches.map((b) => (
                <MenuItem key={b._id} value={b._id}>
                  {b.name}
                  {b.isMain ? ' (main)' : ''}
                </MenuItem>
              ))}
            </TextField>
            {(role === 'doctor' || role === 'radiology_tech' || role === 'lab_tech') && (
              <TextField
                select
                label={role === 'doctor' ? 'Doctor record' : role === 'lab_tech' ? 'Lab staff profile' : 'X-Ray staff profile'}
                value={doctorId}
                onChange={(e) => setDoctorId(e.target.value)}
                helperText={
                  role === 'doctor'
                    ? 'Links this login to a doctor, so they see only their own queue'
                    : role === 'lab_tech'
                      ? 'Links this login to their Lab share, so they see their own earnings (add the profile on Lab → Lab staff & share)'
                      : 'Links this login to their X-Ray share, so they see their own earnings (add the profile on the X-Ray page)'
                }
              >
                <MenuItem value="">Not linked</MenuItem>
                {doctors
                  .filter((d) => (role === 'doctor' ? !d.shareOnly : d.shareOnly && (role === 'lab_tech' ? d.shareDept === 'lab' : d.shareDept !== 'lab')))
                  .map((d) => (
                  <MenuItem key={d._id} value={d._id}>
                    {d.name}
                  </MenuItem>
                ))}
              </TextField>
            )}
          </Box>
          {user && !user.isSelf && <FormControlLabel control={<Switch checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />} label={isActive ? 'Account active' : 'Account turned off (cannot log in)'} />}

          <Divider />

          {/* Screens */}
          <Box>
            <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1 }}>
              <Box>
                <Typography fontWeight={800}>Screens</Typography>
                <Typography variant="caption" color="text.secondary">
                  {role === 'owner' ? 'The owner sees every screen.' : customModules ? 'Custom list for this person.' : `Using the ${ROLE_LABEL[role]} defaults.`}
                </Typography>
              </Box>
              {role !== 'owner' && (
                <FormControlLabel
                  control={
                    <Switch
                      checked={customModules}
                      onChange={(e) => {
                        setCustomModules(e.target.checked);
                        if (e.target.checked) setModules(roleDefaultModules(role, type));
                      }}
                    />
                  }
                  label="Customise"
                />
              )}
            </Stack>
            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr 1fr', sm: 'repeat(3, 1fr)', md: 'repeat(4, 1fr)' }, gap: 0.25 }}>
              {typeModules.map((m) => (
                <FormControlLabel
                  key={m}
                  control={
                    <Checkbox
                      size="small"
                      checked={role === 'owner' || shownModules.includes(m)}
                      disabled={role === 'owner' || !customModules}
                      onChange={(e) => setModules((cur) => (e.target.checked ? [...cur, m] : cur.filter((x) => x !== m)))}
                    />
                  }
                  label={<Typography fontSize={13.5}>{MODULE_LABEL[m]}</Typography>}
                />
              ))}
            </Box>
          </Box>

          <Divider />

          {/* Permissions */}
          <Box>
            <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1 }}>
              <Box>
                <Typography fontWeight={800}>Permissions</Typography>
                <Typography variant="caption" color="text.secondary">
                  {trusted ? `${ROLE_LABEL[role]}s can do everything.` : customPerms ? 'Custom for this person.' : `Using the ${ROLE_LABEL[role]} defaults.`} Checked on the server for every action.
                </Typography>
              </Box>
              {!trusted && (
                <FormControlLabel
                  control={
                    <Switch
                      checked={customPerms}
                      onChange={(e) => {
                        setCustomPerms(e.target.checked);
                        if (e.target.checked) setPerms(defaultPermissions(role));
                      }}
                    />
                  }
                  label="Customise"
                />
              )}
            </Stack>
            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr', md: 'repeat(3, 1fr)' }, gap: 0.25 }}>
              {ACTION_PERMISSIONS.map((p: ActionPermission) => (
                <FormControlLabel
                  key={p}
                  control={
                    <Checkbox size="small" checked={shownPerms[p]} disabled={trusted || !customPerms} onChange={(e) => setPerms((cur) => ({ ...cur, [p]: e.target.checked }))} />
                  }
                  label={<Typography fontSize={13.5}>{PERMISSION_LABEL[p]}</Typography>}
                />
              ))}
            </Box>
            <Box sx={{ mt: 1.5, p: 1.5, borderRadius: 2, bgcolor: alpha(theme.palette.primary.main, 0.05), display: 'flex', alignItems: 'center', gap: 2, flexWrap: 'wrap' }}>
              <Typography fontSize={13.5} fontWeight={600}>
                Max discount (%)
              </Typography>
              <TextField
                size="small"
                type="number"
                value={shownPerms.maxDiscountPercent}
                disabled={trusted || !customPerms || !shownPerms.canApplyDiscount}
                onChange={(e) => setPerms((cur) => ({ ...cur, maxDiscountPercent: Math.min(100, Math.max(0, Number(e.target.value || 0))) }))}
                slotProps={{ input: { endAdornment: <Typography color="text.secondary">%</Typography> } }}
                sx={{ width: 110 }}
              />
              <Typography fontSize={13.5} fontWeight={600} sx={{ ml: { sm: 2 } }}>
                Largest refund (0 = no limit)
              </Typography>
              <TextField
                size="small"
                type="number"
                value={shownPerms.maxRefundAmount}
                disabled={trusted || !customPerms || !shownPerms.canRefund}
                onChange={(e) => setPerms((cur) => ({ ...cur, maxRefundAmount: Math.max(0, Math.round(Number(e.target.value || 0))) }))}
                slotProps={{ input: { startAdornment: <Typography color="text.secondary" sx={{ mr: 0.5 }}>Rs</Typography> } }}
                sx={{ width: 130 }}
              />
            </Box>
          </Box>
        </Stack>
      </DialogContent>
      <DialogActions sx={dialogActionsSx}>
        <Button onClick={onClose} disabled={mutation.isPending} sx={dialogCancelBtnSx}>
          Cancel
        </Button>
        <SubmitButton loading={mutation.isPending} disabled={!canSave} onClick={() => mutation.mutate()}>
          {user ? 'Save' : 'Add user'}
        </SubmitButton>
      </DialogActions>
    </Dialog>
  );
}

/* ── Page ────────────────────────────────────────────────── */

export default function UsersPage() {
  const me = useSession();
  const [search, setSearch] = useState('');
  const [dialog, setDialog] = useState<UserRow | 'new' | null>(null);
  const users = useQuery({ queryKey: ['users'], queryFn: () => api<UserRow[]>('/api/users') });
  const branches = useQuery({ queryKey: ['branches'], queryFn: () => api<BranchRow[]>('/api/branches') });

  const q = search.trim().toLowerCase();
  const rows = (users.data ?? []).filter((u) => !q || u.name.toLowerCase().includes(q) || u.email.includes(q) || ROLE_LABEL[u.role].toLowerCase().includes(q));
  const canEdit = (u: UserRow) => me.role === 'owner' || (u.role !== 'owner' && u.role !== 'manager');

  return (
    <>
      <TablePageShell
        title="Users & Access"
        subtitle="Who can log in, which screens they see and what they may do. Every change is written to the activity log."
        fetching={users.isFetching && !users.isLoading}
        action={
          <Button variant="contained" startIcon={<AddOutlinedIcon />} onClick={() => setDialog('new')} disabled={!branches.data} sx={{ borderRadius: 2, fontWeight: 700 }}>
            Add user
          </Button>
        }
        toolbar={<SearchField value={search} onChange={setSearch} placeholder="Name, email or role…" sx={{ width: { xs: '100%', sm: 320 } }} />}
        error={users.isError ? <Alert severity="error" sx={{ m: 2 }}>{errorMessage(users.error)}</Alert> : null}
      >
        <TableHead sx={tableSx.head}>
          <TableRow>
            <TableCell>User</TableCell>
            <TableCell>Role</TableCell>
            <TableCell>Branch</TableCell>
            <TableCell>Screens</TableCell>
            <TableCell>Last login</TableCell>
            <TableCell>Status</TableCell>
            <TableCell align="right" />
          </TableRow>
        </TableHead>
        <TableBody>
          {users.isLoading ? (
            <TableRowsSkeleton cols={7} rows={5} />
          ) : (
            rows.map((u) => (
              <TableRow key={u._id} sx={{ ...tableSx.row, opacity: u.isActive ? 1 : 0.5 }}>
                <TableCell>
                  <Stack direction="row" spacing={1.25} alignItems="center">
                    <DoctorAvatar src={u.avatar} name={u.name} size={34} fallback="initials" />
                    <Box sx={{ minWidth: 0 }}>
                      <Typography component="div" fontWeight={700} fontSize={14} noWrap>
                        {u.name} {u.isSelf && <Chip label="You" size="small" sx={{ ml: 0.5, height: 18, fontSize: 10 }} />}
                      </Typography>
                      <Typography variant="caption" color="text.secondary" noWrap>
                        {u.email}
                        {u.doctor ? ` · ${u.doctor.name}` : ''}
                      </Typography>
                    </Box>
                  </Stack>
                </TableCell>
                <TableCell>
                  <Chip size="small" label={ROLE_LABEL[u.role]} color={u.role === 'owner' ? 'primary' : 'default'} sx={{ fontWeight: 700 }} />
                </TableCell>
                <TableCell>{u.branchName ?? '—'}</TableCell>
                <TableCell>
                  <Tooltip title={u.effectiveModules.map((m) => MODULE_LABEL[m]).join(', ')}>
                    <Typography variant="body2">
                      {u.effectiveModules.length} screen{u.effectiveModules.length === 1 ? '' : 's'}
                      {u.customModules || u.customPermissions ? ' · custom' : ''}
                    </Typography>
                  </Tooltip>
                </TableCell>
                <TableCell>
                  <Typography variant="body2" color="text.secondary">
                    {u.lastLoginAt ? formatPkDateTime(u.lastLoginAt) : 'Never'}
                  </Typography>
                </TableCell>
                <TableCell>
                  <Chip size="small" label={u.isActive ? 'Active' : 'Off'} color={u.isActive ? 'success' : 'default'} variant={u.isActive ? 'filled' : 'outlined'} />
                </TableCell>
                <TableCell align="right">
                  {canEdit(u) && (
                    <IconButton size="small" sx={actionBtnSx} onClick={() => setDialog(u)} aria-label={`Edit ${u.name}`}>
                      <EditOutlinedIcon fontSize="small" />
                    </IconButton>
                  )}
                </TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </TablePageShell>

      {dialog && branches.data && <UserDialog user={dialog === 'new' ? null : dialog} branches={branches.data} onClose={() => setDialog(null)} />}
    </>
  );
}
