'use client';

import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import PaymentsOutlinedIcon from '@mui/icons-material/PaymentsOutlined';
import PhoneAndroidOutlinedIcon from '@mui/icons-material/PhoneAndroidOutlined';
import MenuBookOutlinedIcon from '@mui/icons-material/MenuBookOutlined';
import UndoOutlinedIcon from '@mui/icons-material/UndoOutlined';
import { Box, ButtonBase, IconButton, Paper, Stack, Tooltip, Typography } from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { useSession } from '@/app/_providers/SessionContext';
import { LiveClock } from '@/components/LiveClock';
import { getNavItems } from '@/layouts/navigation';
import { BUSINESS_TYPE_LABEL } from '@/lib/access';
import { formatRs } from '@/lib/money';
import { BranchesCard } from './BranchesCard';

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

export function DashboardView({
  today,
  totals,
  apptDays,
}: {
  today: string;
  totals: DashboardTotals | null;
  apptDays: { date: string; status: string }[];
}) {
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
    <Stack spacing={3} sx={{ pb: 3 }}>
      {/* Welcome title + clock */}
      <Stack direction="row" justifyContent="space-between" alignItems="flex-end" sx={{ gap: 2 }}>
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="body2" color="text.secondary" fontWeight={600}>
            Hi {user.name},
          </Typography>
          <Typography variant="h4" fontWeight={900} sx={{ letterSpacing: '-0.02em', mt: 0.25 }}>
            Welcome Back!
          </Typography>
        </Box>
        <Box sx={{ textAlign: 'right' }}>
          <LiveClock />
          <Typography variant="caption" color="text.secondary">
            {dateLabel}
          </Typography>
        </Box>
      </Stack>

      {/* Banner + calendar (CareFlow design) */}
      <Box sx={{ display: 'grid', gap: 2.5, gridTemplateColumns: { xs: '1fr', lg: '1fr 340px' } }}>
        <Box sx={{ position: 'relative', overflow: 'visible', pt: { xs: 0, sm: 6, lg: 0 } }}>
          <Paper
            elevation={0}
            sx={{
              p: { xs: 3, md: 4 },
              height: '100%',
              borderRadius: 1,
              background: `linear-gradient(135deg, ${theme.palette.primary.dark} 0%, ${theme.palette.primary.main} 55%, ${theme.palette.primary.light} 100%)`,
              color: theme.palette.primary.contrastText,
              display: 'flex',
              alignItems: 'center',
              position: 'relative',
              overflow: 'visible',
              minHeight: 330,
              boxShadow: `0 12px 32px ${alpha(theme.palette.primary.main, 0.3)}`,
            }}
          >
            <Box sx={{ position: 'absolute', right: 45, bottom: 14, width: 280, height: 280, borderRadius: '50%', border: `2px solid ${alpha(theme.palette.common.white, 0.18)}`, pointerEvents: 'none' }} />
            <Box sx={{ position: 'absolute', right: 120, bottom: 7, width: 340, height: 340, borderRadius: '50%', border: `2px solid ${alpha(theme.palette.common.white, 0.12)}`, pointerEvents: 'none' }} />

            <Box sx={{ zIndex: 1, maxWidth: { xs: '100%', sm: '58%' } }}>
              <Typography variant="body2" sx={{ opacity: 0.88, fontWeight: 700, letterSpacing: '0.05em', textTransform: 'uppercase' }}>
                {user.business?.name ?? 'Carefellow'}
                {user.business ? ` · ${BUSINESS_TYPE_LABEL[user.business.type]}` : ''}
                {user.branch ? ` · ${user.branch.name}` : ''}
              </Typography>
              <Typography
                variant="h3"
                fontWeight={800}
                sx={{ letterSpacing: '-0.02em', mt: 0.75, mb: 1, lineHeight: 1.3, fontSize: { xs: 28, md: 40 }, textShadow: `0 2px 4px ${alpha(theme.palette.common.black, 0.1)}` }}
              >
                Real-time Patient Queue & Live Performance Summary
              </Typography>
              <Typography variant="body1" sx={{ opacity: 0.9, fontWeight: 500 }}>
                Monitor staff load, appointments, collections and the OPD flow in one place.
              </Typography>
            </Box>

            <Box sx={{ display: { xs: 'none', sm: 'block' }, position: 'absolute', right: 24, top: -150, bottom: 0, zIndex: 2, pointerEvents: 'none' }}>
              <Box
                component="img"
                src="/brand/doctor_banner.png"
                alt=""
                sx={{
                  height: 'calc(100% + 3px)',
                  width: 'auto',
                  maxWidth: 460,
                  objectFit: 'contain',
                  objectPosition: 'bottom',
                  filter: `drop-shadow(0 8px 20px ${alpha(theme.palette.common.black, 0.2)})`,
                }}
              />
            </Box>
          </Paper>
        </Box>

        <MiniCalendar today={today} days={apptDays} canOpen={user.modules.includes('appointments')} />
      </Box>

      {/* Today's money, from the ledger */}
      {totals && (
        <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr', lg: 'repeat(4, 1fr)' } }}>
          <StatCard label="Cash received today" value={formatRs(totals.cashIn)} icon={<PaymentsOutlinedIcon />} tone="primary" />
          <StatCard label="Easypaisa / JazzCash / Bank" value={formatRs(totals.digitalIn)} icon={<PhoneAndroidOutlinedIcon />} tone="secondary" />
          <StatCard label="Credit given (khata)" value={formatRs(totals.creditGiven)} icon={<MenuBookOutlinedIcon />} tone="warning" />
          <StatCard label="Refunds & money out" value={formatRs(totals.out)} icon={<UndoOutlinedIcon />} tone="error" />
        </Box>
      )}

      {/* Shortcuts to every module this user can open: rounded strips, icon on the left */}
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
                p: 0.625,
                pr: 2,
                borderRadius: '999px',
                border: '1px solid',
                borderColor: 'divider',
                bgcolor: 'background.paper',
                textDecoration: 'none',
                color: 'text.primary',
                minWidth: 0,
                transition: 'all 0.15s ease',
                '& .strip-icon': {
                  width: 40,
                  height: 40,
                  borderRadius: '50%',
                  flexShrink: 0,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  bgcolor: alpha(theme.palette.primary.main, 0.12),
                  color: 'primary.main',
                  transition: 'all 0.15s ease',
                  '& svg': { fontSize: 20 },
                },
                '&:hover': {
                  borderColor: 'primary.main',
                  bgcolor: alpha(theme.palette.primary.main, 0.06),
                  transform: 'translateY(-1px)',
                },
                '&:hover .strip-icon': { bgcolor: 'primary.main', color: 'primary.contrastText' },
              }}
            >
              <Box className="strip-icon">{item.icon}</Box>
              <Typography variant="body2" fontWeight={700} noWrap>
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

/* ── Mini calendar: appointment dots; a day opens that day's appointments ── */

function MiniCalendar({ today, days, canOpen }: { today: string; days: { date: string; status: string }[]; canOpen: boolean }) {
  const theme = useTheme();
  const router = useRouter();
  const [ty, tm, td] = today.split('-').map(Number);
  const [offset, setOffset] = useState(0);
  const view = new Date(Date.UTC(ty, tm - 1 + offset, 1, 12));
  const year = view.getUTCFullYear();
  const month = view.getUTCMonth();
  const monthName = view.toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const startOffset = (view.getUTCDay() + 6) % 7; // Monday first
  const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const prefix = `${year}-${String(month + 1).padStart(2, '0')}-`;

  const dots = new Map<number, string[]>();
  const counts = new Map<number, number>();
  for (const a of days) {
    if (!a.date.startsWith(prefix)) continue;
    const day = Number(a.date.slice(8, 10));
    if (a.status !== 'cancelled') counts.set(day, (counts.get(day) ?? 0) + 1);
    const color =
      a.status === 'completed' ? theme.palette.primary.main : a.status === 'cancelled' || a.status === 'no_show' ? theme.palette.error.main : theme.palette.info.main;
    const list = dots.get(day) ?? [];
    if (list.length < 3) list.push(color);
    dots.set(day, list);
  }

  const cells: (number | null)[] = [...Array<null>(startOffset).fill(null), ...Array.from({ length: daysInMonth }, (_, i) => i + 1)];

  return (
    <Paper elevation={0} sx={{ ...cardSx, display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
      <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 2 }}>
        <ButtonBase
          onClick={() => setOffset(0)}
          disabled={offset === 0}
          sx={{ borderRadius: '8px', px: 0.5 }}
          title={offset === 0 ? undefined : 'Back to this month'}
        >
          <Typography variant="subtitle1" fontWeight={800} fontSize="0.95rem">
            {monthName}
          </Typography>
        </ButtonBase>
        <Stack direction="row" spacing={0.5}>
          <IconButton size="small" aria-label="Previous month" onClick={() => setOffset((o) => o - 1)} sx={{ borderRadius: '8px' }}>
            <ChevronLeftIcon sx={{ fontSize: 18 }} />
          </IconButton>
          <IconButton size="small" aria-label="Next month" onClick={() => setOffset((o) => o + 1)} sx={{ borderRadius: '8px' }}>
            <ChevronRightIcon sx={{ fontSize: 18 }} />
          </IconButton>
        </Stack>
      </Stack>

      <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 0.75, textAlign: 'center' }}>
        {['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'].map((d) => (
          <Typography key={d} variant="caption" color="text.secondary" fontWeight={700} sx={{ fontSize: '0.62rem', py: 0.5 }}>
            {d}
          </Typography>
        ))}
        {cells.map((day, idx) => {
          if (!day) return <Box key={idx} sx={{ height: 32 }} />;
          const isToday = offset === 0 && day === td;
          const list = dots.get(day);
          const iso = `${prefix}${String(day).padStart(2, '0')}`;
          const count = counts.get(day) ?? 0;
          const cell = (
            <ButtonBase
              key={idx}
              disabled={!canOpen}
              onClick={() => router.push(`/appointments?date=${iso}`)}
              aria-label={`Appointments on ${iso}`}
              sx={{
                height: 32,
                borderRadius: '10px',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                '&:hover .day-num': { bgcolor: isToday ? 'primary.dark' : alpha(theme.palette.primary.main, 0.12) },
              }}
            >
              <Box
                className="day-num"
                sx={{
                  width: 25,
                  height: 25,
                  borderRadius: '50%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  bgcolor: isToday ? 'primary.main' : 'transparent',
                  color: isToday ? 'primary.contrastText' : 'text.primary',
                  fontWeight: isToday ? 800 : 500,
                  fontSize: '0.78rem',
                  boxShadow: isToday ? `0 4px 10px ${alpha(theme.palette.primary.main, 0.35)}` : 'none',
                  transition: 'background-color 0.15s ease',
                }}
              >
                {day}
              </Box>
              <Stack direction="row" spacing={0.4} sx={{ height: 4, mt: 0.25 }}>
                {list?.map((c, i) => (
                  <Box key={i} sx={{ width: 3.5, height: 3.5, borderRadius: '50%', bgcolor: c }} />
                ))}
              </Stack>
            </ButtonBase>
          );
          return canOpen ? (
            <Tooltip key={idx} title={count ? `${count} appointment${count > 1 ? 's' : ''}` : 'Open this day'} arrow disableInteractive>
              {cell}
            </Tooltip>
          ) : (
            cell
          );
        })}
      </Box>
    </Paper>
  );
}
