'use client';

import VolumeUpIcon from '@mui/icons-material/VolumeUp';
import VolumeOffIcon from '@mui/icons-material/VolumeOff';
import FullscreenIcon from '@mui/icons-material/Fullscreen';
import { Box, IconButton, Paper, Stack, Tooltip, Typography } from '@mui/material';
import { alpha } from '@mui/material/styles';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { LiveClock } from '@/components/LiveClock';
import { api } from '@/lib/api-client';
import { padToken } from '@/lib/opd';
import { announceTokenCall } from '@/utils/audioAnnounce';

interface DisplayData {
  date: string;
  businessName: string;
  doctors: {
    id: string;
    name: string;
    room: string | null;
    current: { id: string; tokenNumber: number; patient: string; status: string; calledAt: string } | null;
    waiting: { tokenNumber: number; priority: boolean }[];
    waitingCount: number;
  }[];
}

/** CareFlow's dark queue display, fed by /api/display every 3 seconds. */
export function DisplayScreen({ logo }: { logo: string | null }) {
  // Browsers only allow sound after a click on the page, so the TV starts muted:
  // staff tap the speaker once after opening the screen.
  const [audio, setAudio] = useState(false);
  const announced = useRef<Map<string, string>>(new Map());
  const firstLoad = useRef(true);
  const { data, isError } = useQuery({
    queryKey: ['display'],
    queryFn: () => api<DisplayData>('/api/display'),
    refetchInterval: 3000,
  });

  // Announce every newly called token once (not the ones already on screen when the page opened).
  useEffect(() => {
    if (!data) return;
    const toAnnounce: DisplayData['doctors'] = [];
    for (const d of data.doctors) {
      if (!d.current || d.current.status !== 'called') continue;
      const key = `${d.current.id}:${d.current.calledAt}`;
      if (announced.current.get(d.id) === key) continue;
      announced.current.set(d.id, key);
      if (!firstLoad.current) toAnnounce.push(d);
    }
    firstLoad.current = false;
    if (!audio) return;
    void (async () => {
      for (const d of toAnnounce) {
        await announceTokenCall({
          tokenNumber: d.current!.tokenNumber,
          patientName: d.current!.patient,
          doctorName: d.name,
          roomName: d.room,
        }).catch(() => undefined);
      }
    })();
  }, [data, audio]);

  const doctors = (data?.doctors ?? []).filter((d) => d.current || d.waitingCount > 0);
  const hero = [...doctors].filter((d) => d.current).sort((a, b) => +new Date(b.current!.calledAt) - +new Date(a.current!.calledAt))[0];

  return (
    <Box sx={{ position: 'fixed', inset: 0, bgcolor: '#070b14', color: '#f8fafc', display: 'flex', flexDirection: 'column', overflow: 'hidden', userSelect: 'none' }}>
      {/* Top bar */}
      <Box
        sx={{
          px: { xs: 2.5, md: 4 },
          py: 1.75,
          bgcolor: alpha('#0d1527', 0.85),
          borderBottom: '1px solid',
          borderColor: alpha('#38bdf8', 0.15),
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexShrink: 0,
        }}
      >
        <Stack direction="row" alignItems="center" spacing={2}>
          <Box component="img" src={logo || '/brand/logo.png'} alt="" sx={{ width: 40, height: 40, objectFit: 'contain' }} />
          <Box>
            <Typography variant="h6" fontWeight={900} sx={{ letterSpacing: '-0.02em', lineHeight: 1.1, color: '#fff' }}>
              {data?.businessName ?? ' '}
            </Typography>
            <Stack direction="row" alignItems="center" spacing={1} sx={{ mt: 0.25 }}>
              <Box sx={{ width: 7, height: 7, borderRadius: '50%', bgcolor: isError ? '#ef4444' : '#10b981', boxShadow: `0 0 8px ${isError ? '#ef4444' : '#10b981'}` }} />
              <Typography variant="caption" sx={{ color: isError ? '#ef4444' : '#10b981', fontWeight: 800, letterSpacing: '0.08em' }}>
                {isError ? 'RECONNECTING…' : 'QUEUE DISPLAY LIVE'}
              </Typography>
            </Stack>
          </Box>
        </Stack>
        <Stack direction="row" alignItems="center" spacing={2}>
          <Tooltip title={audio ? 'Announcements on' : 'Announcements off (click to turn on)'}>
            <IconButton
              onClick={() => setAudio((a) => !a)}
              sx={{ bgcolor: audio ? alpha('#38bdf8', 0.15) : alpha('#ef4444', 0.15), color: audio ? '#38bdf8' : '#ef4444' }}
            >
              {audio ? <VolumeUpIcon /> : <VolumeOffIcon />}
            </IconButton>
          </Tooltip>
          <Tooltip title="Full screen">
            <IconButton onClick={() => void document.documentElement.requestFullscreen?.()} sx={{ bgcolor: alpha('#fff', 0.08), color: '#fff' }}>
              <FullscreenIcon />
            </IconButton>
          </Tooltip>
          <Box sx={{ pl: 1, borderLeft: '1px solid', borderColor: alpha('#fff', 0.15), '& .MuiTypography-root': { color: '#fff !important' } }}>
            <LiveClock />
          </Box>
        </Stack>
      </Box>

      <Box sx={{ flex: 1, p: { xs: 2.5, md: 4 }, display: 'grid', gridTemplateColumns: { xs: '1fr', lg: '1.25fr 1fr' }, gap: 3.5, overflow: 'hidden' }}>
        {/* Now serving hero */}
        <Paper
          elevation={0}
          sx={{
            p: { xs: 3, md: 5 },
            borderRadius: '32px',
            background: 'linear-gradient(145deg, #0b1736 0%, #0d2253 50%, #081024 100%)',
            border: '2px solid',
            borderColor: alpha('#38bdf8', 0.35),
            boxShadow: '0 20px 50px rgba(14, 165, 233, 0.2)',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            alignItems: 'center',
            textAlign: 'center',
            color: '#fff',
          }}
        >
          <Typography sx={{ color: '#38bdf8', fontWeight: 900, letterSpacing: '0.2em', fontSize: { xs: 16, md: 22 } }}>NOW SERVING</Typography>
          {hero ? (
            <>
              <Typography sx={{ fontSize: { xs: 120, md: 200 }, fontWeight: 900, lineHeight: 1, my: 2, color: '#fff', textShadow: '0 0 40px rgba(56,189,248,0.45)' }}>
                {padToken(hero.current!.tokenNumber)}
              </Typography>
              <Typography sx={{ fontSize: { xs: 28, md: 40 }, fontWeight: 800, color: '#fff' }}>{hero.current!.patient}</Typography>
              <Typography sx={{ fontSize: { xs: 20, md: 28 }, fontWeight: 700, color: '#94a3b8', mt: 1 }}>
                {hero.name}
                {hero.room ? ` · ${hero.room}` : ''}
              </Typography>
            </>
          ) : (
            <Typography sx={{ fontSize: 32, fontWeight: 700, color: '#94a3b8', mt: 3 }}>Please wait for your number</Typography>
          )}
        </Paper>

        {/* Per-doctor list */}
        <Stack spacing={2} sx={{ overflow: 'auto' }}>
          {doctors.length === 0 && (
            <Typography sx={{ color: '#64748b', fontSize: 22, textAlign: 'center', mt: 6 }}>No patients waiting.</Typography>
          )}
          {doctors.map((d) => (
            <Paper key={d.id} elevation={0} sx={{ p: 2.5, borderRadius: '24px', bgcolor: alpha('#0d1527', 0.9), border: '1px solid', borderColor: alpha('#38bdf8', 0.15), color: '#fff' }}>
              <Stack direction="row" justifyContent="space-between" alignItems="center">
                <Box>
                  <Typography fontWeight={800} fontSize={22} sx={{ color: '#fff' }}>
                    {d.name}
                  </Typography>
                  {d.room && (
                    <Typography sx={{ color: '#94a3b8', fontWeight: 600 }}>{d.room}</Typography>
                  )}
                </Box>
                <Box sx={{ textAlign: 'right' }}>
                  <Typography sx={{ color: '#38bdf8', fontWeight: 800, fontSize: 12, letterSpacing: '0.1em' }}>NOW</Typography>
                  <Typography sx={{ fontSize: 44, fontWeight: 900, lineHeight: 1, color: '#fff' }}>{d.current ? padToken(d.current.tokenNumber) : '—'}</Typography>
                </Box>
              </Stack>
              {d.waiting.length > 0 && (
                <Stack direction="row" spacing={1} sx={{ mt: 1.5 }} flexWrap="wrap" useFlexGap>
                  <Typography sx={{ color: '#64748b', fontWeight: 700, mr: 0.5 }}>Next:</Typography>
                  {d.waiting.map((w) => (
                    <Box key={w.tokenNumber} sx={{ px: 1.25, py: 0.25, borderRadius: 1.5, fontWeight: 800, bgcolor: w.priority ? alpha('#f59e0b', 0.2) : alpha('#fff', 0.08), color: w.priority ? '#fbbf24' : '#e2e8f0' }}>
                      {padToken(w.tokenNumber)}
                    </Box>
                  ))}
                  {d.waitingCount > d.waiting.length && <Typography sx={{ color: '#64748b' }}>+{d.waitingCount - d.waiting.length}</Typography>}
                </Stack>
              )}
            </Paper>
          ))}
        </Stack>
      </Box>
    </Box>
  );
}
