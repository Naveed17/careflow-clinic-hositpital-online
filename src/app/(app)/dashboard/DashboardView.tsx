'use client';

import { BranchesCard } from './BranchesCard';
import PaymentsOutlinedIcon from '@mui/icons-material/PaymentsOutlined';
import PhoneAndroidOutlinedIcon from '@mui/icons-material/PhoneAndroidOutlined';
import MenuBookOutlinedIcon from '@mui/icons-material/MenuBookOutlined';
import UndoOutlinedIcon from '@mui/icons-material/UndoOutlined';
import { Box, Paper, Stack, Typography } from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { useSession } from '@/app/_providers/SessionContext';
import { LiveClock } from '@/components/LiveClock';
import { getNavItems } from '@/layouts/navigation';
import { formatRs } from '@/lib/money';
import { BUSINESS_TYPE_LABEL, ROLE_LABEL } from '@/lib/access';

export interface DashboardTotals {
  cashIn: number;
  digitalIn: number;
  creditGiven: number;
  out: number;
  entries: number;
}

const cardSx = {
  p: 2.5,
  borderRadius: '24px',
  border: '1px solid',
  borderColor: 'divider',
  bgcolor: 'background.paper',
} as const;

function StatCard({ label, value, icon, tone }: { label: string; value: string; icon: ReactNode; tone: 'primary' | 'secondary' | 'warning' | 'error' }) {
  const theme = useTheme();
  const color = theme.palette[tone].main;
  return (
    <Paper elevation={0} sx={cardSx}>
      <Stack direction="row" alignItems="center" spacing={2}>
        <Box
          sx={{
            width: 48,
            height: 48,
            borderRadius: '16px',
            bgcolor: alpha(color, 0.12),
            color,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
          }}
        >
          {icon}
        </Box>
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="caption" color="text.secondary" fontWeight={600}>
            {label}
          </Typography>
          <Typography variant="h6" fontWeight={800} noWrap>
            {value}
          </Typography>
        </Box>
      </Stack>
    </Paper>
  );
}

function greeting(): string {
  const hour = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Karachi', hour: 'numeric', hour12: false }).format(new Date()));
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export function DashboardView({ today, totals }: { today: string; totals: DashboardTotals | null }) {
  const theme = useTheme();
  const user = useSession();
  const shortcuts = getNavItems(user.modules, user.business?.type ?? null).filter((i) => i.module !== 'dashboard');
  const dateLabel = new Date(`${today}T12:00:00+05:00`).toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Karachi',
  });

  return (
    <Stack spacing={3}>
      {/* Greeting banner */}
      <Paper
        elevation={0}
        sx={{
          ...cardSx,
          p: { xs: 2.5, md: 3.5 },
          background: `linear-gradient(120deg, ${alpha(theme.palette.primary.main, 0.12)} 0%, ${alpha(theme.palette.secondary.main, 0.08)} 100%)`,
        }}
      >
        <Stack direction={{ xs: 'column', md: 'row' }} justifyContent="space-between" alignItems={{ md: 'center' }} spacing={2}>
          <Box>
            <Typography variant="h5" suppressHydrationWarning>
              {greeting()}, {user.name}
            </Typography>
            <Typography color="text.secondary" sx={{ mt: 0.5 }}>
              {ROLE_LABEL[user.role]} · {user.business?.name}
              {user.business ? ` (${BUSINESS_TYPE_LABEL[user.business.type]})` : ''} · {user.branch?.name}
            </Typography>
          </Box>
          <Box sx={{ textAlign: { md: 'right' } }}>
            <LiveClock />
            <Typography variant="caption" color="text.secondary">
              {dateLabel}
            </Typography>
          </Box>
        </Stack>
      </Paper>

      {/* Today's money, from the ledger */}
      {totals && (
        <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr', lg: 'repeat(4, 1fr)' } }}>
          <StatCard label="Cash received today" value={formatRs(totals.cashIn)} icon={<PaymentsOutlinedIcon />} tone="primary" />
          <StatCard label="Easypaisa / JazzCash / Bank" value={formatRs(totals.digitalIn)} icon={<PhoneAndroidOutlinedIcon />} tone="secondary" />
          <StatCard label="Credit given (khata)" value={formatRs(totals.creditGiven)} icon={<MenuBookOutlinedIcon />} tone="warning" />
          <StatCard label="Refunds & money out" value={formatRs(totals.out)} icon={<UndoOutlinedIcon />} tone="error" />
        </Box>
      )}

      {/* Shortcuts to every module this user can open */}
      <Paper elevation={0} sx={cardSx}>
        <Typography variant="h6" fontWeight={800} fontSize="1.1rem" sx={{ mb: 2 }}>
          Your sections
        </Typography>
        <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: { xs: '1fr 1fr', sm: 'repeat(3, 1fr)', md: 'repeat(4, 1fr)', xl: 'repeat(6, 1fr)' } }}>
          {shortcuts.map((item) => (
            <Box
              key={item.path}
              component={Link}
              href={item.path}
              sx={{
                display: 'flex',
                alignItems: 'center',
                gap: 1.25,
                p: 1.5,
                borderRadius: '14px',
                border: '1px solid',
                borderColor: 'divider',
                textDecoration: 'none',
                color: 'text.primary',
                transition: 'all 0.15s ease',
                '&:hover': { borderColor: 'primary.main', bgcolor: alpha(theme.palette.primary.main, 0.06) },
                '& svg': { color: 'primary.main', fontSize: 20 },
              }}
            >
              {item.icon}
              <Typography variant="body2" fontWeight={600} noWrap>
                {item.label}
              </Typography>
            </Box>
          ))}
        </Box>
      </Paper>
      <BranchesCard />
    </Stack>
  );
}
