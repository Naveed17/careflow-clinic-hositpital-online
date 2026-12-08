'use client';

import { Box, Button, FormControlLabel, Stack, Switch, Typography } from '@mui/material';
import { forest, royal } from '@/theme/colors';
import { brandPaletteColor, validHex } from '@/theme/brand';
import { ColorPicker, PRESETS } from './BrandingSection';

export const CAREFLOW_PRIMARY = forest[600];
export const CAREFLOW_SECONDARY = royal[600];

/**
 * App theme colours. Off = CareFlow green/blue. Values live in the parent
 * settings form ("" = default) and take effect for everyone after Save.
 */
export function AppThemeSection({
  primary,
  secondary,
  onPrimary,
  onSecondary,
  printPrimary,
  printSecondary,
  disabled,
}: {
  primary: string;
  secondary: string;
  onPrimary: (v: string) => void;
  onSecondary: (v: string) => void;
  printPrimary: string;
  printSecondary: string;
  disabled?: boolean;
}) {
  const on = primary !== '' || secondary !== '';
  const p = validHex(primary) ?? CAREFLOW_PRIMARY;
  const s = validHex(secondary) ?? CAREFLOW_SECONDARY;
  const swatches = [
    { name: 'Print primary', hex: printPrimary },
    { name: 'Print secondary', hex: printSecondary },
    { name: 'CareFlow green', hex: CAREFLOW_PRIMARY },
    { name: 'CareFlow blue', hex: CAREFLOW_SECONDARY },
    ...PRESETS.filter((x) => !x.name.includes('(default)')),
  ];

  const toggle = (next: boolean) => {
    if (next) {
      // Start from the print colours: most owners want the app to match their papers.
      onPrimary(printPrimary);
      onSecondary(printSecondary);
    } else {
      onPrimary('');
      onSecondary('');
    }
  };

  const pc = brandPaletteColor(p, 'light');
  const sc = brandPaletteColor(s, 'light');

  return (
    <Stack spacing={2}>
      <FormControlLabel
        control={<Switch checked={on} onChange={(e) => toggle(e.target.checked)} disabled={disabled} />}
        label={on ? 'Using your own colours' : 'Using CareFlow colours (default)'}
      />

      {on && (
        <>
          <Box sx={{ display: 'grid', gap: 2.5, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' } }}>
            <ColorPicker label="Main colour (buttons, menu, links, table heads)" value={primary || p} onChange={onPrimary} swatches={swatches} disabled={disabled} />
            <ColorPicker label="Second colour (accents, badges)" value={secondary || s} onChange={onSecondary} swatches={swatches} disabled={disabled} />
          </Box>
          <Stack direction="row" spacing={1}>
            <Button size="small" variant="outlined" disabled={disabled} onClick={() => toggle(true)}>
              Same as print colours
            </Button>
            <Button size="small" disabled={disabled} onClick={() => toggle(false)}>
              Back to CareFlow default
            </Button>
          </Stack>
        </>
      )}

      {/* Live preview of the app shell */}
      <Box sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 2, overflow: 'hidden', display: 'flex', bgcolor: '#ebebeb', minHeight: 150 }}>
        <Stack spacing={1} sx={{ width: 56, bgcolor: '#fff', alignItems: 'center', py: 1.5, borderRight: '1px solid rgba(0,0,0,0.07)' }}>
          {[true, false, false].map((active, i) => (
            <Box key={i} sx={{ width: 32, height: 32, borderRadius: '10px', bgcolor: active ? pc.main : 'transparent', border: active ? 'none' : '1px solid rgba(0,0,0,0.08)' }} />
          ))}
        </Stack>
        <Stack spacing={1.25} sx={{ flex: 1, p: 1.5 }}>
          <Box sx={{ bgcolor: '#fff', borderRadius: 1.5, overflow: 'hidden' }}>
            <Box sx={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr', bgcolor: pc[50], color: pc.dark, fontSize: 10, fontWeight: 800, letterSpacing: '0.06em', px: 1.5, py: 0.75, borderBottom: `1.5px solid ${pc[200]}` }}>
              <span>PATIENT</span>
              <span>TOKEN</span>
              <span>STATUS</span>
            </Box>
            <Box sx={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr', fontSize: 12, px: 1.5, py: 0.75, alignItems: 'center' }}>
              <span>Ali Raza</span>
              <span style={{ color: pc.main, fontWeight: 700 }}>#14</span>
              <Box component="span" sx={{ bgcolor: sc[100], color: sc[800], borderRadius: 5, px: 1, py: 0.25, fontSize: 10.5, fontWeight: 700, justifySelf: 'start' }}>
                Waiting
              </Box>
            </Box>
          </Box>
          <Stack direction="row" spacing={1}>
            <Box sx={{ bgcolor: pc.main, color: pc.contrastText, borderRadius: 2, px: 1.75, py: 0.75, fontSize: 12.5, fontWeight: 700 }}>New token</Box>
            <Box sx={{ border: `1px solid ${pc.main}`, color: pc.main, borderRadius: 2, px: 1.75, py: 0.75, fontSize: 12.5, fontWeight: 700, bgcolor: '#fff' }}>Print</Box>
            <Box sx={{ bgcolor: sc.main, color: sc.contrastText, borderRadius: 2, px: 1.75, py: 0.75, fontSize: 12.5, fontWeight: 700 }}>Report</Box>
          </Stack>
        </Stack>
      </Box>
      <Typography variant="caption" color="text.secondary" sx={{ mt: -1 }}>
        Applies to every user of this hospital after you press Save. Login page and status colours (paid, overdue, triage) stay the same.
      </Typography>
    </Stack>
  );
}
