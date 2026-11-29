'use client';

import { Stack, Typography } from '@mui/material';
import { useSyncExternalStore } from 'react';
import { PK_TZ } from '@/lib/tz';

const partsFmt = new Intl.DateTimeFormat('en-US', {
  timeZone: PK_TZ,
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});

/** Ticks once a second. Snapshot is the current second, so React re-renders only on change. */
function subscribe(onChange: () => void): () => void {
  const id = window.setInterval(onChange, 1000);
  return () => window.clearInterval(id);
}
const getSecond = () => Math.floor(Date.now() / 1000);
const getServerSecond = () => 0;

/** CareFlow's digital clock, always in Pakistan time. */
export function LiveClock() {
  const second = useSyncExternalStore(subscribe, getSecond, getServerSecond);

  if (second === 0) return <Typography fontSize={40} sx={{ lineHeight: 1 }}>&nbsp;</Typography>;

  const now = new Date(second * 1000);
  const parts = partsFmt.formatToParts(now);
  const hour = (parts.find((p) => p.type === 'hour')?.value ?? '').padStart(2, '0');
  const minute = parts.find((p) => p.type === 'minute')?.value ?? '';
  const period = parts.find((p) => p.type === 'dayPeriod')?.value ?? '';
  const showDots = second % 2 === 0;

  return (
    <Stack direction="row" alignItems="baseline" spacing={0.6} className="digital-clock" sx={{ userSelect: 'none' }}>
      <Typography fontWeight={800} fontSize={40} sx={{ lineHeight: 1, color: 'text.primary' }}>
        {hour}
      </Typography>
      <Typography
        fontWeight={800}
        fontSize={40}
        sx={{ lineHeight: 1, color: 'text.primary', opacity: showDots ? 1 : 0.18, transition: 'opacity 0.15s linear' }}
      >
        :
      </Typography>
      <Typography fontWeight={800} fontSize={40} sx={{ lineHeight: 1, color: 'text.primary' }}>
        {minute}
      </Typography>
      <Typography fontWeight={800} fontSize={16} sx={{ color: 'text.secondary', ml: 0.5 }}>
        {period}
      </Typography>
    </Stack>
  );
}
