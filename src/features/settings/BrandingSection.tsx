'use client';

import CloudUploadOutlinedIcon from '@mui/icons-material/CloudUploadOutlined';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import { Alert, Box, Button, Stack, TextField, Tooltip, Typography } from '@mui/material';
import { useEffect, useRef, useState } from 'react';
import { DEFAULT_PRIMARY, DEFAULT_SECONDARY, tint } from '@/lib/printBrand';
import { fileToPrintLogoDataUrl, logoMainColors } from '@/utils/avatarImage';

export const PRESETS: { name: string; hex: string }[] = [
  { name: 'Teal (default)', hex: DEFAULT_PRIMARY },
  { name: 'Navy (default)', hex: DEFAULT_SECONDARY },
  { name: 'Red', hex: '#c62828' },
  { name: 'Maroon', hex: '#8e1b3a' },
  { name: 'Blue', hex: '#1565c0' },
  { name: 'Green', hex: '#2e7d32' },
  { name: 'Purple', hex: '#5b2a86' },
  { name: 'Black', hex: '#222222' },
];

export function ColorPicker({ label, value, onChange, swatches, disabled }: { label: string; value: string; onChange: (v: string) => void; swatches: { name: string; hex: string }[]; disabled?: boolean }) {
  return (
    <Box>
      <Typography variant="body2" fontWeight={700} sx={{ mb: 1 }}>
        {label}
      </Typography>
      <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1 }}>
        <Box
          component="input"
          type="color"
          value={value}
          disabled={disabled}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => onChange(e.target.value)}
          sx={{ width: 44, height: 40, p: 0, border: '1px solid', borderColor: 'divider', borderRadius: 1, bgcolor: 'transparent', cursor: disabled ? 'default' : 'pointer' }}
        />
        <TextField
          size="small"
          value={value}
          disabled={disabled}
          onChange={(e) => {
            const v = e.target.value.trim();
            if (/^#?[0-9a-fA-F]{0,6}$/.test(v)) onChange(v.startsWith('#') ? v : `#${v}`);
          }}
          sx={{ width: 120 }}
          slotProps={{ htmlInput: { maxLength: 7, style: { fontFamily: 'monospace' } } }}
        />
      </Stack>
      <Stack direction="row" flexWrap="wrap" gap={0.75}>
        {swatches.map((s) => (
          <Tooltip key={`${s.name}-${s.hex}`} title={`${s.name} ${s.hex}`}>
            <Box
              component="button"
              type="button"
              disabled={disabled}
              onClick={() => onChange(s.hex)}
              sx={{
                width: 26,
                height: 26,
                borderRadius: '50%',
                bgcolor: s.hex,
                cursor: disabled ? 'default' : 'pointer',
                border: '2px solid',
                borderColor: value.toLowerCase() === s.hex.toLowerCase() ? 'text.primary' : 'background.paper',
                outline: '1px solid',
                outlineColor: 'divider',
              }}
            />
          </Tooltip>
        ))}
      </Stack>
    </Box>
  );
}

/** Logo + print colours. Values live in the parent settings form; the logo is sent only when changed. */
export function BrandingSection({
  logo,
  onLogo,
  primary,
  secondary,
  onPrimary,
  onSecondary,
  hospitalName,
  disabled,
}: {
  logo: string | null;
  onLogo: (dataUrl: string | null) => void;
  primary: string;
  secondary: string;
  onPrimary: (v: string) => void;
  onSecondary: (v: string) => void;
  hospitalName: string;
  disabled?: boolean;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [fromLogo, setFromLogo] = useState<{ logo: string; colors: string[] } | null>(null);

  useEffect(() => {
    let live = true;
    if (logo) void logoMainColors(logo).then((colors) => live && setFromLogo({ logo, colors }));
    return () => {
      live = false;
    };
  }, [logo]);

  const logoColors = logo && fromLogo?.logo === logo ? fromLogo.colors : [];
  const swatches = [...logoColors.map((hex, i) => ({ name: `From your logo ${i + 1}`, hex })), ...PRESETS];

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setBusy(true);
    try {
      const data = await fileToPrintLogoDataUrl(file);
      onLogo(data);
      // First logo: take its colours straight away (they can still be changed).
      const colors = await logoMainColors(data);
      if (colors[0]) onPrimary(colors[0]);
      if (colors[1]) onSecondary(colors[1]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not read that image.');
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  return (
    <Stack spacing={2.5}>
      {error && <Alert severity="error">{error}</Alert>}
      <Box sx={{ display: 'grid', gap: 2.5, gridTemplateColumns: { xs: '1fr', sm: '220px 1fr' }, alignItems: 'start' }}>
        <Box>
          <Box
            sx={{
              height: 130,
              borderRadius: 2,
              border: '1px dashed',
              borderColor: 'divider',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              bgcolor: '#fff',
              p: 1.5,
            }}
          >
            {logo ? (
              <Box component="img" src={logo} alt="Logo" sx={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }} />
            ) : (
              <Typography variant="caption" color="text.secondary" textAlign="center">
                No logo yet
              </Typography>
            )}
          </Box>
          <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" hidden onChange={(e) => void pick(e.target.files?.[0])} />
          <Stack direction="row" spacing={1} sx={{ mt: 1 }}>
            <Button size="small" variant="outlined" startIcon={<CloudUploadOutlinedIcon />} disabled={disabled || busy} onClick={() => fileRef.current?.click()}>
              {logo ? 'Change' : 'Upload logo'}
            </Button>
            {logo && (
              <Button size="small" color="error" startIcon={<DeleteOutlineIcon />} disabled={disabled || busy} onClick={() => onLogo(null)}>
                Remove
              </Button>
            )}
          </Stack>
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.5 }}>
            PNG, JPG, WebP or SVG. Empty margins are trimmed.
          </Typography>
        </Box>

        <Stack spacing={2}>
          <ColorPicker label="Primary colour (bands, table headings)" value={primary} onChange={onPrimary} swatches={swatches} disabled={disabled} />
          <ColorPicker label="Secondary colour (hospital name, text accents)" value={secondary} onChange={onSecondary} swatches={swatches} disabled={disabled} />
        </Stack>
      </Box>

      {/* Live preview of an A4 header */}
      <Box sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 2, overflow: 'hidden', bgcolor: '#fff', color: secondary }}>
        <Stack direction="row" spacing={1.5} alignItems="center" sx={{ p: 1.5 }}>
          {logo && <Box component="img" src={logo} alt="" sx={{ height: 44, maxWidth: 110, objectFit: 'contain' }} />}
          <Box>
            <Typography fontWeight={900} fontSize={17} sx={{ color: secondary, lineHeight: 1.2 }}>
              {hospitalName || 'Hospital name'}
            </Typography>
            <Typography fontSize={11} sx={{ color: primary, fontWeight: 700, letterSpacing: 1 }}>
              DEPARTMENT OF PATHOLOGY
            </Typography>
          </Box>
        </Stack>
        <Box sx={{ background: `linear-gradient(90deg, ${primary}, ${tint(primary, 0.25)})`, color: '#fff', px: 1.5, py: 0.75, fontSize: 12, fontWeight: 800, letterSpacing: 1 }}>
          LABORATORY REPORT
        </Box>
        <Box sx={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr', fontSize: 11 }}>
          {['TEST', 'RESULT', 'NORMAL'].map((h) => (
            <Box key={h} sx={{ bgcolor: primary, color: '#fff', px: 1.5, py: 0.5, fontWeight: 700, borderTop: '1px solid #fff' }}>
              {h}
            </Box>
          ))}
          {['Hemoglobin', '13.2 g/dl', '11.5 – 16.0'].map((c) => (
            <Box key={c} sx={{ px: 1.5, py: 0.5, bgcolor: tint(primary, 0.92), color: secondary }}>
              {c}
            </Box>
          ))}
        </Box>
      </Box>
      <Typography variant="caption" color="text.secondary" sx={{ mt: -1 }}>
        Colours are used on A4 prints (lab reports, discharge, bills, prescriptions). Thermal slips print in black with the logo.
      </Typography>
    </Stack>
  );
}
