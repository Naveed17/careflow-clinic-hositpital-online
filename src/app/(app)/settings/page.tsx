'use client';

import { Alert, Box, Button, FormControlLabel, MenuItem, Paper, Stack, Switch, TextField, Typography } from '@mui/material';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import Link from 'next/link';
import ManageAccountsOutlinedIcon from '@mui/icons-material/ManageAccountsOutlined';
import { ListCardsSkeleton } from '@/components/LoadingUI';
import { showAppToast } from '@/components/AppToast';
import { api, errorMessage } from '@/lib/api-client';
import type { BusinessSettingsView } from '@/lib/client-types';
import { useBusinessSettings } from '@/features/opd/queries';
import { useSession } from '@/app/_providers/SessionContext';
import { BranchesSection } from '@/features/branches/BranchesSection';
import { PhoneField } from '@/components/PkFields';
import { BrandingSection } from '@/features/settings/BrandingSection';
import { AppThemeSection } from '@/features/settings/AppThemeSection';
import { DEFAULT_PRIMARY, DEFAULT_SECONDARY } from '@/lib/printBrand';
import { useRouter } from 'next/navigation';

const cardSx = { p: 3, borderRadius: '24px', border: '1px solid', borderColor: 'divider', bgcolor: 'background.paper' } as const;

function Section({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <Paper elevation={0} sx={cardSx}>
      <Typography fontWeight={800} fontSize={16}>
        {title}
      </Typography>
      {subtitle && (
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          {subtitle}
        </Typography>
      )}
      <Stack spacing={2} sx={{ mt: subtitle ? 0 : 2 }}>
        {children}
      </Stack>
    </Paper>
  );
}

function SettingsForm({ initial }: { initial: BusinessSettingsView }) {
  const qc = useQueryClient();
  const user = useSession();
  const isOwner = user.role === 'owner';
  const s = initial.settings;
  const [f, setF] = useState({
    name: initial.name,
    address: initial.address,
    phone: initial.phone,
    receiptHeader: s.receiptHeader ?? '',
    receiptFooter: s.receiptFooter ?? '',
    printerWidth: s.printerWidth ?? '80mm',
    printPrimaryColor: s.printPrimaryColor ?? DEFAULT_PRIMARY,
    printSecondaryColor: s.printSecondaryColor ?? DEFAULT_SECONDARY,
    appPrimaryColor: s.appPrimaryColor ?? '',
    appSecondaryColor: s.appSecondaryColor ?? '',
    consentText: s.consentText ?? '',
    requirePatientPhone: s.requirePatientPhone !== false,
    manualPrescription: s.manualPrescription !== false,
    requireCashShift: s.requireCashShift === true,
    mrNumberStart: String(s.mrNumberStart ?? 1),
    treatmentNumberStart: String(s.treatmentNumberStart ?? 1),
    tokenNumbering: s.tokenNumbering ?? 'doctor',
    govtCardOpd: s.govtCardOpd ?? false,
    govtCardIpd: s.govtCardIpd ?? false,
    roomChargeRule: s.roomChargeRule ?? 'per24h',
    erFee: String(s.erFee ?? 0),
    bedAfterDischarge: s.bedAfterDischarge ?? 'available',
    gatePass: s.gatePass ?? false,
    requireFullPaymentAtDischarge: s.requireFullPaymentAtDischarge !== false,
    maxIpdVisits: String(s.maxIpdVisitsPerDoctorPerDay ?? 0),
    govtCardSchemeName: s.govtCardSchemeName ?? 'Sehat Card',
    enableTestSlip: s.enableTestSlip === true,
    enableMedicineReceipt: s.enableMedicineReceipt === true,
    commissionDiscountMode: s.commissionDiscountMode ?? 'hospital_first',
    commissionPayableOn: s.commissionPayableOn ?? 'billing',
    payoutCycle: s.payoutCycle ?? 'monthly',
    lowStockThreshold: String(s.lowStockThreshold ?? 10),
    expiryAlertDays: String(s.expiryAlertDays ?? 60),
    dialyzerMaxReuse: String(s.dialyzerMaxReuse ?? 6),
    lateGraceMinutes: String(s.lateGraceMinutes ?? 15),
    latesPerDayCut: String(s.latesPerDayCut ?? 0),
  });
  const [signers, setSigners] = useState<{ name: string; title: string }[]>(() => [0, 1, 2].map((i) => ({ name: s.labSignatories?.[i]?.name ?? '', title: s.labSignatories?.[i]?.title ?? '' })));
  const set = (k: keyof typeof f, v: string | boolean) => setF((x) => ({ ...x, [k]: v }));
  const router = useRouter();
  // The logo is a big data URL: send it only when it was changed.
  const [logo, setLogo] = useState<string | null>(initial.logo);
  const [logoChanged, setLogoChanged] = useState(false);

  const mutation = useMutation({
    mutationFn: () =>
      api('/api/settings', {
        method: 'PATCH',
        body: (() => {
          const { maxIpdVisits, ...rest } = f;
          return {
            ...rest,
            mrNumberStart: Number(f.mrNumberStart),
            treatmentNumberStart: Number(f.treatmentNumberStart),
            erFee: Number(f.erFee || 0),
            lowStockThreshold: Number(f.lowStockThreshold || 0),
            expiryAlertDays: Number(f.expiryAlertDays || 0),
            dialyzerMaxReuse: Number(f.dialyzerMaxReuse || 6),
            lateGraceMinutes: Number(f.lateGraceMinutes || 0),
            latesPerDayCut: Number(f.latesPerDayCut || 0),
            labSignatories: signers.filter((x) => x.name.trim().length >= 2),
            maxIpdVisitsPerDoctorPerDay: Number(maxIpdVisits || 0),
            logo: logoChanged ? (logo ?? '') : undefined,
            ...(initial.type === 'hospital' ? {} : { govtCardIpd: undefined, roomChargeRule: undefined, erFee: undefined, bedAfterDischarge: undefined, gatePass: undefined, requireFullPaymentAtDischarge: undefined, maxIpdVisitsPerDoctorPerDay: undefined }),
          };
        })(),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['settings'] });
      setLogoChanged(false);
      // Sidebar and TV screen read the logo from the session; the theme reads the app colours.
      router.refresh();
      showAppToast({ type: 'success', message: 'Settings saved' });
    },
  });

  return (
    <Stack spacing={2.5} sx={{ maxWidth: 860 }}>
      <Stack direction="row" justifyContent="space-between" alignItems="flex-end" flexWrap="wrap" gap={1.5}>
      <Box>
        <Typography variant="h4" fontWeight={900} sx={{ letterSpacing: '-0.02em' }}>
          Settings
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
          {isOwner ? 'Changes are saved to the activity log.' : 'Only the owner can change settings.'}
        </Typography>
      </Box>
      {user.permissions.canManageStaff && (
        <Button component={Link} href="/users" variant="outlined" startIcon={<ManageAccountsOutlinedIcon />} sx={{ borderRadius: 2, fontWeight: 700 }}>
          Users & Access
        </Button>
      )}
      </Stack>
      {mutation.isError && <Alert severity="error">{errorMessage(mutation.error)}</Alert>}

      <Section title="Hospital profile & prints">
        <TextField label="Name" value={f.name} onChange={(e) => set('name', e.target.value)} disabled={!isOwner} />
        <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: '2fr 1fr' } }}>
          <TextField label="Address" value={f.address} onChange={(e) => set('address', e.target.value)} disabled={!isOwner} />
          <PhoneField kind="phone" label="Phone" value={f.phone} onChange={(v) => set('phone', v)} disabled={!isOwner} />
          <TextField label="Receipt header line" value={f.receiptHeader} onChange={(e) => set('receiptHeader', e.target.value)} disabled={!isOwner} />
          <TextField select label="Slip printer" value={f.printerWidth} onChange={(e) => set('printerWidth', e.target.value)} disabled={!isOwner}>
            <MenuItem value="80mm">Thermal 80 mm</MenuItem>
            <MenuItem value="58mm">Thermal 58 mm</MenuItem>
          </TextField>
        </Box>
        <TextField label="Receipt footer" value={f.receiptFooter} onChange={(e) => set('receiptFooter', e.target.value)} disabled={!isOwner} />
        <TextField
          label="Consent line on token (Urdu, optional)"
          value={f.consentText}
          onChange={(e) => set('consentText', e.target.value)}
          disabled={!isOwner}
          multiline
          minRows={2}
          helperText="Printed with signature and thumb boxes. Leave empty to skip."
          slotProps={{ htmlInput: { dir: 'auto' } }}
        />
        <FormControlLabel control={<Switch checked={f.enableTestSlip} onChange={(e) => set('enableTestSlip', e.target.checked)} disabled={!isOwner} />} label="Print a test slip for the lab when a token has tests" />
        <FormControlLabel control={<Switch checked={f.enableMedicineReceipt} onChange={(e) => set('enableMedicineReceipt', e.target.checked)} disabled={!isOwner} />} label="Print a medicine receipt when a token has a pharmacy amount" />
      </Section>

      <Section title="Logo & print colours" subtitle="Shown on receipts, lab reports, discharge papers, bills and other prints. Press Save at the bottom to keep changes.">
        <BrandingSection
          logo={logo}
          onLogo={(v) => {
            setLogo(v);
            setLogoChanged(true);
          }}
          primary={f.printPrimaryColor}
          secondary={f.printSecondaryColor}
          onPrimary={(v) => set('printPrimaryColor', v)}
          onSecondary={(v) => set('printSecondaryColor', v)}
          hospitalName={f.name}
          disabled={!isOwner}
        />
      </Section>

      <Section title="App colours" subtitle="Make CareFlow look like your brand: menu, buttons, links and tables use these colours. Optional.">
        <AppThemeSection
          primary={f.appPrimaryColor}
          secondary={f.appSecondaryColor}
          onPrimary={(v) => set('appPrimaryColor', v)}
          onSecondary={(v) => set('appSecondaryColor', v)}
          printPrimary={f.printPrimaryColor}
          printSecondary={f.printSecondaryColor}
          disabled={!isOwner}
        />
      </Section>

      <Section title="Patients & OPD tokens">
        <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr 1fr' } }}>
          <TextField select label="Token numbers restart daily per" value={f.tokenNumbering} onChange={(e) => set('tokenNumbering', e.target.value)} disabled={!isOwner}>
            <MenuItem value="doctor">Doctor</MenuItem>
            <MenuItem value="department">Department</MenuItem>
            <MenuItem value="hospital">Whole hospital</MenuItem>
          </TextField>
          <TextField label="First MR number" type="number" value={f.mrNumberStart} onChange={(e) => set('mrNumberStart', e.target.value)} disabled={!isOwner} helperText="Continue your paper register" />
          <TextField label="First treatment number" type="number" value={f.treatmentNumberStart} onChange={(e) => set('treatmentNumberStart', e.target.value)} disabled={!isOwner} />
        </Box>
        <Typography variant="caption" color="text.secondary">
          The first-number settings only apply before the first patient / token is created.
        </Typography>
        {/* Mobile is always required for new patients now (with name, gender, age, address). */}
        <FormControlLabel
          control={<Switch checked={!f.manualPrescription} onChange={(e) => set('manualPrescription', !e.target.checked)} disabled={!isOwner} />}
          label="Doctors write prescriptions in CareFlow (turns on the Doctor Panel). Off = paper nuska."
        />
      </Section>

      {initial.type === 'hospital' && (
        <Section title="Hospital: admissions, ER, discharge">
          <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr 1fr' } }}>
            <TextField select label="Room charge (daily wards)" value={f.roomChargeRule} onChange={(e) => set('roomChargeRule', e.target.value)} disabled={!isOwner} helperText={f.roomChargeRule === 'per24h' ? 'Each started 24 hours = a day' : 'Each date counts; transfer day goes to the new bed'}>
              <MenuItem value="per24h">Per 24 hours</MenuItem>
              <MenuItem value="calendar">Per calendar day</MenuItem>
            </TextField>
            <TextField label="ER fee (one time, Rs)" type="number" value={f.erFee} onChange={(e) => set('erFee', e.target.value)} disabled={!isOwner} />
            <TextField select label="Bed after discharge" value={f.bedAfterDischarge} onChange={(e) => set('bedAfterDischarge', e.target.value)} disabled={!isOwner}>
              <MenuItem value="available">Available at once</MenuItem>
              <MenuItem value="cleaning">Cleaning (until marked clean)</MenuItem>
            </TextField>
            <TextField label="Max doctor visits billed per day (0 = no cap)" type="number" value={f.maxIpdVisits} onChange={(e) => set('maxIpdVisits', e.target.value)} disabled={!isOwner} />
          </Box>
          <FormControlLabel control={<Switch checked={f.requireFullPaymentAtDischarge} onChange={(e) => set('requireFullPaymentAtDischarge', e.target.checked)} disabled={!isOwner} />} label="Bill must be fully paid before discharge (owner can override with a reason)" />
          <FormControlLabel control={<Switch checked={f.gatePass} onChange={(e) => set('gatePass', e.target.checked)} disabled={!isOwner} />} label="Print a numbered gate pass at discharge" />
        </Section>
      )}

      {initial.type !== 'medical_store' && (
        <Section title="Doctor commission" subtitle="Each doctor's share is set on the Doctors page.">
          <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr 1fr' } }}>
            <TextField select label="Discount comes out of" value={f.commissionDiscountMode} onChange={(e) => set('commissionDiscountMode', e.target.value)} disabled={!isOwner}>
              <MenuItem value="hospital_first">Hospital share first</MenuItem>
              <MenuItem value="proportional">Both, in proportion</MenuItem>
            </TextField>
            <TextField select label="Doctor share is owed" value={f.commissionPayableOn} onChange={(e) => set('commissionPayableOn', e.target.value)} disabled={!isOwner} helperText={f.commissionPayableOn === 'realisation' ? 'Khata / Sehat Card shares wait as Pending' : undefined}>
              <MenuItem value="billing">When billed</MenuItem>
              <MenuItem value="realisation">When money is received</MenuItem>
            </TextField>
            <TextField select label="Payout cycle" value={f.payoutCycle} onChange={(e) => set('payoutCycle', e.target.value)} disabled={!isOwner}>
              <MenuItem value="monthly">Monthly</MenuItem>
              <MenuItem value="weekly">Weekly</MenuItem>
              <MenuItem value="on_demand">On demand</MenuItem>
            </TextField>
          </Box>
        </Section>
      )}

      <Section title="Pharmacy">
        <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' } }}>
          <TextField label="Low stock below (units)" type="number" value={f.lowStockThreshold} onChange={(e) => set('lowStockThreshold', e.target.value)} disabled={!isOwner} helperText="Default for medicines without their own limit" />
          <TextField label="Expiry alert (days before)" type="number" value={f.expiryAlertDays} onChange={(e) => set('expiryAlertDays', e.target.value)} disabled={!isOwner} />
        </Box>
      </Section>

      <Section title="Lab reports" subtitle="Names printed at the bottom of every lab / radiology report (up to 3).">
        {signers.map((x, i) => (
          <Box key={i} sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: '1fr 1.5fr' } }}>
            <TextField size="small" label={`Signatory ${i + 1} name`} value={x.name} onChange={(e) => setSigners(signers.map((y, j) => (j === i ? { ...y, name: e.target.value } : y)))} disabled={!isOwner} placeholder="Dr. Sana Malik" />
            <TextField size="small" label="Title" value={x.title} onChange={(e) => setSigners(signers.map((y, j) => (j === i ? { ...y, title: e.target.value } : y)))} disabled={!isOwner} placeholder="Consultant Pathologist, MBBS, FCPS" />
          </Box>
        ))}
      </Section>

      <Section title="Staff attendance (biometric)" subtitle="Used when device punches are turned into attendance, and in payroll.">
        <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' } }}>
          <TextField label="Late after (minutes past duty start)" type="number" value={f.lateGraceMinutes} onChange={(e) => set('lateGraceMinutes', e.target.value)} disabled={!isOwner} />
          <TextField label="Late days that cost 1 day's pay (0 = never)" type="number" value={f.latesPerDayCut} onChange={(e) => set('latesPerDayCut', e.target.value)} disabled={!isOwner} />
        </Box>
      </Section>

      {initial.type === 'hospital' && (
        <Section title="Dialysis">
          <TextField label="Dialyzer reuse limit (uses)" type="number" value={f.dialyzerMaxReuse} onChange={(e) => set('dialyzerMaxReuse', e.target.value)} disabled={!isOwner} sx={{ maxWidth: 280 }} />
        </Section>
      )}

      <Section title="Cash">
        <FormControlLabel control={<Switch checked={f.requireCashShift} onChange={(e) => set('requireCashShift', e.target.checked)} disabled={!isOwner} />} label="Staff must open a cash shift before taking money" />
      </Section>

      <Section title="Govt card (Sehat Card)" subtitle="Turn on here, then on each department that accepts it.">
        <FormControlLabel control={<Switch checked={f.govtCardOpd} onChange={(e) => set('govtCardOpd', e.target.checked)} disabled={!isOwner} />} label="Accept govt card in OPD" />
        <FormControlLabel control={<Switch checked={f.govtCardIpd} onChange={(e) => set('govtCardIpd', e.target.checked)} disabled={!isOwner} />} label="Accept govt card for admissions (IPD/ER)" />
        {(f.govtCardOpd || f.govtCardIpd) && <TextField label="Scheme name (printed)" value={f.govtCardSchemeName} onChange={(e) => set('govtCardSchemeName', e.target.value)} disabled={!isOwner} />}
      </Section>

      {isOwner && (
        <Box>
          <Button variant="contained" size="large" loading={mutation.isPending} onClick={() => mutation.mutate()} sx={{ borderRadius: 2, fontWeight: 700 }}>
            Save settings
          </Button>
        </Box>
      )}
    </Stack>
  );
}

export default function SettingsPage() {
  const { data, isLoading, isError } = useBusinessSettings();
  const user = useSession();
  if (isLoading) return <ListCardsSkeleton count={3} />;
  if (isError || !data) return <Alert severity="error">Could not load settings.</Alert>;
  return (
    <Stack spacing={2.5} sx={{ maxWidth: 860 }}>
      <SettingsForm initial={data} />
      {user.role === 'owner' && <BranchesSection />}
    </Stack>
  );
}
