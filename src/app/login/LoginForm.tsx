'use client';

import PersonOutlineOutlinedIcon from '@mui/icons-material/PersonOutlineOutlined';
import VisibilityOffOutlinedIcon from '@mui/icons-material/VisibilityOffOutlined';
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined';
import { Alert, Box, Button, IconButton, InputAdornment, Stack, TextField, Typography } from '@mui/material';
import { useEffect, useRef, useState } from 'react';

/* Animated galaxy background, same as CareFlow's login. */
function GalaxyCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    resize();
    window.addEventListener('resize', resize);

    const stars = Array.from({ length: 180 }, () => ({
      x: Math.random() * window.innerWidth,
      y: Math.random() * window.innerHeight,
      r: Math.random() * 1.6 + 0.3,
      alpha: Math.random(),
      speed: Math.random() * 0.008 + 0.003,
      dir: Math.random() > 0.5 ? 1 : -1,
    }));
    const orbs = [
      { x: 0.15, y: 0.25, r: 320, color: '20,180,120' },
      { x: 0.82, y: 0.6, r: 280, color: '80,60,200' },
      { x: 0.5, y: 0.85, r: 240, color: '0,140,255' },
      { x: 0.7, y: 0.1, r: 200, color: '160,40,220' },
    ];

    let raf = 0;
    const draw = () => {
      const w = canvas.width;
      const h = canvas.height;
      ctx.fillStyle = '#050a14';
      ctx.fillRect(0, 0, w, h);
      orbs.forEach((o) => {
        const grd = ctx.createRadialGradient(o.x * w, o.y * h, 0, o.x * w, o.y * h, o.r);
        grd.addColorStop(0, `rgba(${o.color},0.18)`);
        grd.addColorStop(1, `rgba(${o.color},0)`);
        ctx.fillStyle = grd;
        ctx.fillRect(0, 0, w, h);
      });
      stars.forEach((s) => {
        s.alpha += s.speed * s.dir;
        if (s.alpha >= 1 || s.alpha <= 0.1) s.dir *= -1;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255,255,255,${s.alpha})`;
        ctx.fill();
      });
      raf = requestAnimationFrame(draw);
    };
    draw();

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return <canvas ref={canvasRef} style={{ position: 'fixed', inset: 0, width: '100%', height: '100%', zIndex: 0 }} />;
}

const glassField = {
  '& .MuiOutlinedInput-root': {
    borderRadius: '8px',
    bgcolor: 'rgba(255,255,255,0.07) !important',
    backgroundColor: 'rgba(255,255,255,0.07) !important',
    backdropFilter: 'blur(8px)',
    WebkitBackdropFilter: 'blur(8px)',
    color: '#fff !important',
    overflow: 'hidden',
    boxShadow: 'none !important',
    '& fieldset': { borderRadius: '8px', borderColor: 'rgba(255,255,255,0.22) !important' },
    '&:hover': {
      bgcolor: 'rgba(255,255,255,0.12) !important',
      backgroundColor: 'rgba(255,255,255,0.12) !important',
      '& fieldset': { borderColor: 'rgba(255,255,255,0.45) !important' },
    },
    '&.Mui-focused': {
      bgcolor: 'rgba(255,255,255,0.14) !important',
      backgroundColor: 'rgba(255,255,255,0.14) !important',
      boxShadow: 'none !important',
      '& fieldset': { borderRadius: '8px', borderColor: 'rgba(255,255,255,0.7) !important' },
    },
    '& input': { borderRadius: 0, color: '#fff !important' },
    '& input:-webkit-autofill': {
      borderRadius: '0 !important',
      WebkitBoxShadow: '0 0 0 1000px rgba(255,255,255,0.07) inset !important',
      WebkitTextFillColor: '#fff !important',
      caretColor: '#fff',
      transition: 'background-color 5000s ease-in-out 0s !important',
    },
  },
  '& .MuiInputLabel-root': { color: 'rgba(255,255,255,0.55)' },
  '& .MuiInputLabel-root.Mui-focused': { color: 'rgba(255,255,255,0.9)' },
  input: { color: '#fff !important', '&::placeholder': { color: 'rgba(255,255,255,0.4)' } },
};

export function LoginForm() {
  const passwordRef = useRef<HTMLInputElement>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleLogin() {
    if (!email.trim() || !password) {
      setError('Enter your email and password.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const body = (await res.json().catch(() => null)) as { error?: string; role?: string } | null;
      if (!res.ok) {
        setError(body?.error ?? 'Login failed.');
        setLoading(false);
        return;
      }
      // Full page load so the server reads the new session cookie.
      window.location.href = body?.role === 'super_admin' ? '/admin' : '/dashboard';
    } catch {
      setError('No internet connection. Check your network and try again.');
      setLoading(false);
    }
  }

  return (
    <Box sx={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', position: 'relative', overflow: 'hidden' }}>
      <GalaxyCanvas />

      <Box
        sx={{
          position: 'relative',
          zIndex: 1,
          width: '100%',
          maxWidth: 420,
          mx: 2,
          borderRadius: 1,
          border: '1px solid rgba(255,255,255,0.18)',
          bgcolor: 'rgba(10,20,40,0.55)',
          backdropFilter: 'blur(28px)',
          WebkitBackdropFilter: 'blur(28px)',
          boxShadow: '0 8px 64px rgba(0,0,0,0.55), inset 0 1px 0 rgba(255,255,255,0.12)',
          p: { xs: 3.5, sm: 4.5 },
          '&::before': {
            content: '""',
            position: 'absolute',
            inset: 0,
            borderRadius: 1,
            padding: '1px',
            background:
              'linear-gradient(135deg, rgba(255,255,255,0.25) 0%, rgba(255,255,255,0.04) 50%, rgba(100,200,255,0.15) 100%)',
            WebkitMask: 'linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)',
            WebkitMaskComposite: 'xor',
            maskComposite: 'exclude',
            pointerEvents: 'none',
          },
        }}
      >
        <Stack direction="row" alignItems="center" gap={1.5} sx={{ mb: 3 }}>
          <Box
            sx={{
              width: 42,
              height: 42,
              borderRadius: 2.5,
              bgcolor: 'background.paper',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: '0 0 20px rgba(22,163,74,0.45)',
              overflow: 'hidden',
              p: 0.5,
            }}
          >
            <Box component="img" src="/brand/logo.png" alt="Carefellow" sx={{ width: '100%', height: '100%', objectFit: 'contain' }} />
          </Box>
          <Box>
            <Typography fontWeight={800} fontSize={22} color="#fff" lineHeight={1.1}>
              Carefellow
            </Typography>
            <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.5)' }}>
              Hospital Management
            </Typography>
          </Box>
        </Stack>

        <Typography variant="h4" fontWeight={800} color="#fff" sx={{ mb: 0.5 }}>
          Login
        </Typography>
        <Typography sx={{ color: 'rgba(255,255,255,0.55)', mb: 3, fontSize: 14 }}>
          Welcome back, please login to your account
        </Typography>

        <Stack
          component="form"
          spacing={2}
          onSubmit={(e) => {
            e.preventDefault();
            void handleLogin();
          }}
        >
          {error && (
            <Alert
              severity="error"
              sx={{
                bgcolor: 'rgba(211,47,47,0.2)',
                color: '#ff8a80',
                border: '1px solid rgba(211,47,47,0.35)',
                '& .MuiAlert-icon': { color: '#ff8a80' },
              }}
            >
              {error}
            </Alert>
          )}

          <TextField
            label="Email"
            type="email"
            autoComplete="username"
            fullWidth
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            sx={glassField}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                passwordRef.current?.focus();
              }
            }}
            slotProps={{
              input: {
                startAdornment: (
                  <InputAdornment position="start">
                    <PersonOutlineOutlinedIcon sx={{ color: 'rgba(255,255,255,0.4)', fontSize: 20 }} />
                  </InputAdornment>
                ),
              },
            }}
          />

          <TextField
            label="Password"
            type={showPw ? 'text' : 'password'}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            fullWidth
            inputRef={passwordRef}
            autoComplete="current-password"
            sx={glassField}
            slotProps={{
              input: {
                endAdornment: (
                  <InputAdornment position="end">
                    <IconButton
                      aria-label={showPw ? 'Hide password' : 'Show password'}
                      onClick={() => setShowPw((v) => !v)}
                      edge="end"
                      sx={{ color: 'rgba(255,255,255,0.4)', '&:hover': { color: '#fff' } }}
                    >
                      {showPw ? <VisibilityOutlinedIcon fontSize="small" /> : <VisibilityOffOutlinedIcon fontSize="small" />}
                    </IconButton>
                  </InputAdornment>
                ),
              },
            }}
          />

          <Button
            type="submit"
            fullWidth
            variant="contained"
            size="large"
            loading={loading}
            sx={{
              borderRadius: 3,
              py: 1.5,
              fontWeight: 700,
              fontSize: 16,
              background: 'linear-gradient(90deg, #0f766e 0%, #16a34a 100%)',
              boxShadow: '0 4px 24px rgba(15,118,110,0.45)',
              '&:hover': { background: 'linear-gradient(90deg, #0d6460 0%, #15803d 100%)', transform: 'translateY(-1px)' },
              '&:active': { transform: 'translateY(0)' },
            }}
          >
            Login
          </Button>
        </Stack>
      </Box>
    </Box>
  );
}
