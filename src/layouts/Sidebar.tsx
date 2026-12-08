'use client';

import SettingsOutlinedIcon from '@mui/icons-material/SettingsOutlined';
import LogoutOutlinedIcon from '@mui/icons-material/LogoutOutlined';
import { Box, Drawer, IconButton, Tooltip } from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { getNavItems, isActivePath } from './navigation';
import { logout, useSession } from '@/app/_providers/SessionContext';

/** CareFlow's 60px icon rail, same look. */
export const drawerWidth = 60;

interface SidebarProps {
  mobileOpen: boolean;
  onClose: () => void;
}

function SidebarContents({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const theme = useTheme();
  const user = useSession();
  const navItems = getNavItems(user.modules, user.business?.type ?? null);
  const canSettings = user.modules.includes('settings');

  const navBtnSx = (active: boolean) => ({
    width: 44,
    height: 44,
    flexShrink: 0,
    borderRadius: '12px',
    color: active ? 'primary.contrastText' : 'text.secondary',
    bgcolor: active ? 'primary.main' : 'transparent',
    boxShadow: active ? `0 4px 12px ${alpha(theme.palette.primary.main, 0.35)}` : 'none',
    transition: 'all 0.18s ease',
    '&:hover': {
      bgcolor: active ? 'primary.main' : alpha(theme.palette.text.primary, 0.06),
      color: active ? 'primary.contrastText' : 'text.primary',
    },
    '& svg': { fontSize: 20 },
  });

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', height: '100%', py: 2.5, gap: 0.5 }}>
      {/* Logo */}
      <Box
        sx={{
          width: 42,
          height: 42,
          borderRadius: '14px',
          bgcolor: 'background.paper',
          border: '1px solid',
          borderColor: 'divider',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          mb: 2.5,
          flexShrink: 0,
          boxShadow: 1,
          overflow: 'hidden',
          p: 0.5,
        }}
      >
        <Box
          component="img"
          src={user.business?.logo || '/brand/logo.png'}
          alt={user.business?.name ?? 'CareFlow'}
          sx={{ width: '100%', height: '100%', objectFit: 'contain' }}
        />
      </Box>

      {/* Nav icons: hospitals have many modules, so this column scrolls */}
      <Box
        sx={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 0.75,
          flex: 1,
          minHeight: 0,
          overflowY: 'auto',
          overflowX: 'hidden',
          scrollbarWidth: 'none',
          '&::-webkit-scrollbar': { display: 'none' },
        }}
      >
        {navItems.map((item) => (
          <Tooltip key={item.path} title={item.label} placement="right">
            <IconButton
              component={Link}
              href={item.path}
              onClick={onNavigate}
              aria-label={item.label}
              sx={navBtnSx(isActivePath(pathname, item.path))}
            >
              {item.icon}
            </IconButton>
          </Tooltip>
        ))}
      </Box>

      {/* Bottom icons */}
      <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 0.75, pt: 1 }}>
        {canSettings && (
          <Tooltip title="Settings" placement="right">
            <IconButton
              component={Link}
              href="/settings"
              onClick={onNavigate}
              aria-label="Settings"
              sx={navBtnSx(isActivePath(pathname, '/settings'))}
            >
              <SettingsOutlinedIcon />
            </IconButton>
          </Tooltip>
        )}
        <Tooltip title="Logout" placement="right">
          <IconButton
            onClick={() => void logout()}
            aria-label="Logout"
            sx={{
              width: 44,
              height: 44,
              borderRadius: '12px',
              color: 'text.secondary',
              '&:hover': { bgcolor: alpha(theme.palette.error.main, 0.1), color: 'error.main' },
              '& svg': { fontSize: 20 },
            }}
          >
            <LogoutOutlinedIcon />
          </IconButton>
        </Tooltip>
      </Box>
    </Box>
  );
}

export function Sidebar({ mobileOpen, onClose }: SidebarProps) {
  const theme = useTheme();
  const paperSx = {
    width: drawerWidth,
    boxSizing: 'border-box',
    border: '1px solid',
    borderColor: 'divider',
    bgcolor: alpha(theme.palette.background.paper, 0.72),
    backdropFilter: 'blur(12px)',
    WebkitBackdropFilter: 'blur(12px)',
    boxShadow: '2px 0 12px rgba(0,0,0,0.06)',
    borderRadius: 3,
    overflowX: 'hidden',
    zIndex: 1,
  } as const;

  return (
    <Box component="nav" sx={{ width: { md: drawerWidth + 16 }, flexShrink: { md: 0 }, p: { md: 2 }, pr: { md: 0 } }}>
      <Drawer
        variant="temporary"
        open={mobileOpen}
        onClose={onClose}
        ModalProps={{ keepMounted: true }}
        sx={{ display: { xs: 'block', md: 'none' }, '& .MuiDrawer-paper': paperSx }}
      >
        <SidebarContents onNavigate={onClose} />
      </Drawer>
      <Drawer
        variant="permanent"
        open
        sx={{
          display: { xs: 'none', md: 'block' },
          '& .MuiDrawer-paper': { ...paperSx, top: 12, left: 12, bottom: 12, height: 'auto' },
        }}
      >
        <SidebarContents />
      </Drawer>
    </Box>
  );
}
