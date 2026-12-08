'use client';

import DarkModeOutlinedIcon from '@mui/icons-material/DarkModeOutlined';
import LightModeOutlinedIcon from '@mui/icons-material/LightModeOutlined';
import NotificationsNoneOutlinedIcon from '@mui/icons-material/NotificationsNoneOutlined';
import MenuIcon from '@mui/icons-material/Menu';
import LogoutOutlinedIcon from '@mui/icons-material/LogoutOutlined';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import ManageAccountsOutlinedIcon from '@mui/icons-material/ManageAccountsOutlined';
import {
  Alert,
  AppBar,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  Divider,
  IconButton,
  Menu,
  MenuItem,
  Popover,
  Stack,
  Tab,
  Tabs,
  TextField,
  Toolbar,
  Tooltip,
  Typography,
} from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';
import { useColorMode } from '@/theme/colorMode';
import { logout, useSession } from '@/app/_providers/SessionContext';
import { ROLE_LABEL } from '@/lib/access';
import { getNavItems, isActivePath } from './navigation';
// import { BranchSwitcher } from './BranchSwitcher'; // hidden for now, see right actions
import { showAppToast } from '@/components/AppToast';
import { DoctorAvatar } from '@/components/DoctorAvatar';
import { InstallAppButton } from '@/components/Pwa';
import {
  FormDialogTitle,
  SubmitButton,
  dialogActionsSx,
  dialogCancelBtnSx,
  dialogContentSx,
  dialogPaperProps,
} from '@/components/DialogUI';

interface TopbarProps {
  onMenuClick: () => void;
}

/** CareFlow topbar: pill tabs for every module, then search / theme / bell / user. */
export function Topbar({ onMenuClick }: TopbarProps) {
  const { mode, toggleColorMode } = useColorMode();
  const isDarkMode = mode === 'dark';
  const theme = useTheme();
  const pathname = usePathname();
  const router = useRouter();
  const user = useSession();
  const navItems = getNavItems(user.modules, user.business?.type ?? null);

  const [bellAnchor, setBellAnchor] = useState<HTMLElement | null>(null);
  const [avatarAnchor, setAvatarAnchor] = useState<HTMLElement | null>(null);
  const [pwDialogOpen, setPwDialogOpen] = useState(false);
  const [pwCurrent, setPwCurrent] = useState('');
  const [pwNew, setPwNew] = useState('');
  const [pwConfirm, setPwConfirm] = useState('');
  const [pwError, setPwError] = useState('');
  const [pwLoading, setPwLoading] = useState(false);

  const activeIndex = navItems.findIndex((item) => isActivePath(pathname, item.path));

  async function handleChangePassword() {
    if (!pwNew || pwNew.length < 8) {
      setPwError('New password must be at least 8 characters.');
      return;
    }
    if (pwNew !== pwConfirm) {
      setPwError('Passwords do not match.');
      return;
    }
    setPwLoading(true);
    setPwError('');
    const res = await fetch('/api/auth/change-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ currentPassword: pwCurrent, newPassword: pwNew }),
    });
    setPwLoading(false);
    if (res.ok) {
      showAppToast({ type: 'success', message: 'Password changed' });
      setPwDialogOpen(false);
      setPwCurrent('');
      setPwNew('');
      setPwConfirm('');
    } else {
      const body = (await res.json().catch(() => null)) as { error?: string } | null;
      setPwError(body?.error ?? 'Failed to change password.');
    }
  }

  return (
    <AppBar
      position="static"
      color="inherit"
      elevation={0}
      sx={{
        zIndex: 1,
        border: '1px solid',
        borderColor: 'divider',
        bgcolor: alpha(theme.palette.background.paper, 0.72),
        backdropFilter: 'blur(12px)',
        WebkitBackdropFilter: 'blur(12px)',
        borderRadius: 3,
        boxShadow: '0 1px 8px rgba(0,0,0,0.06)',
      }}
    >
      <Toolbar
        sx={{
          minHeight: { xs: 48, md: 52 },
          gap: 2,
          pl: { xs: 3, md: 'calc(var(--mui-spacing) / 2)' },
          pr: { xs: 3, md: 1 },
        }}
      >
        <IconButton aria-label="Open navigation" edge="start" onClick={onMenuClick} sx={{ display: { md: 'none' }, mr: 0 }}>
          <MenuIcon />
        </IconButton>

        {/* Scrollable nav tabs */}
        <Box
          onWheel={(e) => {
            const scroller = e.currentTarget.querySelector('.MuiTabs-scroller');
            if (scroller) scroller.scrollLeft += e.deltaY;
          }}
          sx={{ display: { xs: 'none', md: 'flex' }, flex: 1, minWidth: 0, overflow: 'hidden' }}
        >
          <Tabs
            value={activeIndex < 0 ? false : activeIndex}
            onChange={(_, i: number) => router.push(navItems[i].path)}
            variant="scrollable"
            scrollButtons="auto"
            allowScrollButtonsMobile
            sx={{
              width: '100%',
              bgcolor: alpha(theme.palette.text.primary, 0.05),
              borderRadius: 99,
              p: '4px',
              minHeight: 0,
              '& .MuiTabs-indicator': {
                height: '100%',
                borderRadius: 99,
                bgcolor: 'background.paper',
                boxShadow: theme.shadows[2],
                zIndex: 0,
              },
              '& .MuiTabs-flexContainer': {
                flexWrap: 'nowrap',
                justifyContent: navItems.length > 7 ? 'flex-start' : 'center',
              },
              '& .MuiTabs-scroller': {
                overflowX: 'auto !important',
                scrollbarWidth: 'none',
                '&::-webkit-scrollbar': { display: 'none' },
              },
              '& .MuiTabs-scrollButtons': {
                borderRadius: 99,
                width: 28,
                height: 28,
                alignSelf: 'center',
                '&.Mui-disabled': { opacity: 0.25 },
              },
            }}
          >
            {navItems.map((item) => (
              <Tab
                key={item.path}
                label={item.label}
                disableRipple
                sx={{
                  position: 'relative',
                  zIndex: 1,
                  minHeight: 0,
                  minWidth: 'max-content',
                  flexShrink: 0,
                  px: 2.2,
                  py: 0.85,
                  borderRadius: 99,
                  fontSize: 14,
                  fontWeight: 500,
                  textTransform: 'none',
                  whiteSpace: 'nowrap',
                  color: 'text.secondary',
                  '&.Mui-selected': { fontWeight: 700, color: 'text.primary' },
                }}
              />
            ))}
          </Tabs>
        </Box>

        {/* Right actions */}
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, ml: 'auto' }}>
          {/* Branch badge hidden for now (single-branch installs). Restore with: <BranchSwitcher /> */}
          <InstallAppButton />
          <Tooltip title={isDarkMode ? 'Light mode' : 'Dark mode'}>
            <IconButton onClick={toggleColorMode} size="small">
              {isDarkMode ? <LightModeOutlinedIcon fontSize="small" /> : <DarkModeOutlinedIcon fontSize="small" />}
            </IconButton>
          </Tooltip>
          <IconButton size="small" aria-label="Notifications" onClick={(e) => setBellAnchor(e.currentTarget)}>
            <NotificationsNoneOutlinedIcon fontSize="small" />
          </IconButton>
          <Popover
            open={Boolean(bellAnchor)}
            anchorEl={bellAnchor}
            onClose={() => setBellAnchor(null)}
            anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
            transformOrigin={{ vertical: 'top', horizontal: 'right' }}
            slotProps={{ paper: { sx: { width: 320, borderRadius: 1, mt: 1, boxShadow: '0 4px 20px rgba(0,0,0,0.12)' } } }}
          >
            <Box sx={{ px: 2, py: 1.5 }}>
              <Typography variant="subtitle2" fontWeight={700}>
                Notifications
              </Typography>
            </Box>
            <Divider />
            <Box sx={{ py: 4, textAlign: 'center' }}>
              <Typography variant="body2" color="text.disabled">
                No notifications.
              </Typography>
            </Box>
          </Popover>
          <Chip
            label={ROLE_LABEL[user.role]}
            size="small"
            sx={{
              display: { xs: 'none', sm: 'flex' },
              bgcolor: alpha(theme.palette.primary.main, 0.1),
              color: 'primary.main',
              fontWeight: 700,
              fontSize: 11,
              height: 22,
              borderRadius: 1,
            }}
          />
          <Tooltip title={user.name}>
            <Box
              component="span"
              onClick={(e) => setAvatarAnchor(e.currentTarget)}
              sx={{
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                borderRadius: '50%',
                transition: 'transform 0.15s ease',
                '&:hover': { transform: 'scale(1.05)' },
              }}
            >
              <DoctorAvatar src={user.avatar} name={user.name} size={34} />
            </Box>
          </Tooltip>

          <Menu
            anchorEl={avatarAnchor}
            open={Boolean(avatarAnchor)}
            onClose={() => setAvatarAnchor(null)}
            anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
            transformOrigin={{ vertical: 'top', horizontal: 'right' }}
            slotProps={{ paper: { sx: { mt: 1, minWidth: 210, borderRadius: 1.5, p: 0.5, boxShadow: '0 8px 30px rgba(0,0,0,0.15)' } } }}
          >
            <Box sx={{ px: 2, py: 1.5, display: 'flex', alignItems: 'center', gap: 1.5 }}>
              <DoctorAvatar src={user.avatar} name={user.name} size={40} />
              <Box sx={{ minWidth: 0 }}>
                <Typography variant="subtitle2" fontWeight={700} noWrap>
                  {user.name}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {ROLE_LABEL[user.role]}
                  {user.business ? ` · ${user.business.name}` : ''}
                </Typography>
              </Box>
            </Box>
            <Divider sx={{ my: 0.5 }} />
            <MenuItem
              onClick={() => {
                setAvatarAnchor(null);
                setPwDialogOpen(true);
              }}
              sx={{ fontSize: 13.5, borderRadius: 1 }}
            >
              <LockOutlinedIcon fontSize="small" sx={{ mr: 1.25, color: 'text.secondary' }} /> Change Password
            </MenuItem>
            {user.permissions.canManageStaff && (
              <MenuItem
                onClick={() => {
                  setAvatarAnchor(null);
                  router.push('/users');
                }}
                sx={{ fontSize: 13.5, borderRadius: 1 }}
              >
                <ManageAccountsOutlinedIcon fontSize="small" sx={{ mr: 1.25, color: 'text.secondary' }} /> Users & Access
              </MenuItem>
            )}
            <Divider sx={{ my: 0.5 }} />
            <MenuItem
              onClick={() => {
                setAvatarAnchor(null);
                void logout();
              }}
              sx={{ color: 'error.main', fontSize: 13.5, borderRadius: 1 }}
            >
              <LogoutOutlinedIcon fontSize="small" sx={{ mr: 1.25 }} /> Logout
            </MenuItem>
          </Menu>

          <Dialog open={pwDialogOpen} onClose={() => setPwDialogOpen(false)} maxWidth="xs" fullWidth PaperProps={dialogPaperProps}>
            <FormDialogTitle title="Change Password" subtitle="Enter your current and new password." />
            <DialogContent sx={dialogContentSx}>
              <Stack spacing={2} sx={{ mt: 1 }}>
                {pwError && <Alert severity="error">{pwError}</Alert>}
                <TextField label="Current Password" type="password" fullWidth value={pwCurrent} onChange={(e) => setPwCurrent(e.target.value)} />
                <TextField label="New Password" type="password" fullWidth value={pwNew} onChange={(e) => setPwNew(e.target.value)} />
                <TextField label="Confirm New Password" type="password" fullWidth value={pwConfirm} onChange={(e) => setPwConfirm(e.target.value)} />
              </Stack>
            </DialogContent>
            <DialogActions sx={dialogActionsSx}>
              <Button onClick={() => setPwDialogOpen(false)} disabled={pwLoading} sx={dialogCancelBtnSx}>
                Cancel
              </Button>
              <SubmitButton loading={pwLoading} onClick={() => void handleChangePassword()}>
                Save
              </SubmitButton>
            </DialogActions>
          </Dialog>
        </Box>
      </Toolbar>
    </AppBar>
  );
}
