'use client';

import { Alert, Box, Button, Dialog, DialogActions, DialogContent, FormControlLabel, MenuItem, Stack, Switch, TextField, Typography } from '@mui/material';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { FormDialogTitle, SubmitButton, dialogActionsSx, dialogCancelBtnSx, dialogContentSx, dialogPaperProps } from '@/components/DialogUI';
import { PhoneField } from '@/components/PkFields';
import { showAppToast } from '@/components/AppToast';
import { api, errorMessage } from '@/lib/api-client';
import type { DoctorView, ServiceView } from '@/lib/client-types';
import { formatRs } from '@/lib/money';

type Rule = { type: 'percent' | 'fixed'; value: number };

/** "30%" / "Rs 200 per test" / "No share". */
export function shareLabel(rule?: Rule): string {
  if (!rule || !(rule.value > 0)) return 'No share';
  return rule.type === 'percent' ? `${rule.value}% of each test` : `${formatRs(rule.value)} per test`;
}

/**
 * Add / edit an X-Ray test. It is the same record as OPD Setup → Tests & services
 * (one list, never entered twice): while typing a new name, tests already in the
 * system are shown so the existing one is used (and moved to X-Ray if needed).
 */
export function XrayTestDialog({
  service,
  allServices,
  people,
  canSetShare,
  onClose,
}: {
  service: ServiceView | null;
  allServices: ServiceView[];
  people: DoctorView[];
  canSetShare: boolean;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [target, setTarget] = useState<ServiceView | null>(service);
  const [name, setName] = useState(service?.name ?? '');
  const [price, setPrice] = useState(service ? String(service.price) : '');
  const [earner, setEarner] = useState(service?.earningDoctorId ?? '');
  const [active, setActive] = useState(service?.isActive ?? true);
  const moving = Boolean(target && target.category !== 'radiology');

  // Already in the system? (any type, ignoring case / spaces / dashes)
  const norm = (v: string) => v.toLowerCase().replace(/[\s.-]+/g, '');
  const q = norm(name);
  const matches = !target && q.length >= 3 ? allServices.filter((x) => norm(x.name).includes(q) || q.includes(norm(x.name))).slice(0, 5) : [];
  const pickExisting = (x: ServiceView) => {
    setTarget(x);
    setName(x.name);
    setPrice(String(x.price));
    setEarner(x.earningDoctorId ?? '');
    setActive(x.isActive);
  };

  const mutation = useMutation({
    mutationFn: () => {
      const body = {
        name: name.trim(),
        category: 'radiology',
        price: Number(price || 0),
        // Only the owner / manager decides who earns the share (the server enforces it too).
        ...(canSetShare ? { earningDoctorId: earner || null } : {}),
        // New (or moved-in) tests get the X-Ray report template; X-Ray tests keep theirs.
        ...(target && target.category === 'radiology' ? {} : { reportFormat: 'narrative', narrativeType: 'xray' }),
        isActive: active,
      };
      return target ? api(`/api/services/${target._id}`, { method: 'PATCH', body }) : api('/api/services', { body });
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['services'] });
      showAppToast({ type: 'success', message: moving ? 'Moved to X-Ray tests' : target ? 'X-Ray test updated' : 'X-Ray test added' });
      onClose();
    },
  });

  const catLabel = (c: ServiceView['category']) => (c === 'radiology' ? 'X-Ray tests' : `OPD Setup · ${c}`);

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs" PaperProps={dialogPaperProps}>
      <FormDialogTitle
        title={moving ? 'Move to X-Ray tests' : target ? 'Edit X-Ray test' : 'Add X-Ray test'}
        subtitle="Same list as OPD Setup → Tests & services: add a test once, it shows in both."
      />
      <DialogContent sx={dialogContentSx}>
        <Stack spacing={2} sx={{ pt: 0.5 }}>
          {mutation.isError && <Alert severity="error">{errorMessage(mutation.error)}</Alert>}
          {moving && (
            <Alert severity="info">
              &ldquo;{target!.name}&rdquo; is in OPD Setup as <b>{target!.category}</b>. Saving moves it to X-Ray tests (same test, no duplicate).
            </Alert>
          )}
          <TextField label="Test name" required autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="X-Ray Chest PA" />
          {matches.length > 0 && (
            <Box sx={{ p: 1.25, borderRadius: 2, border: '1px dashed', borderColor: 'warning.main' }}>
              <Typography variant="caption" fontWeight={700} color="warning.main">
                Already in the system: use it instead of adding again
              </Typography>
              <Stack spacing={0.75} sx={{ mt: 0.75 }}>
                {matches.map((x) => (
                  <Stack key={x._id} direction="row" alignItems="center" spacing={1}>
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                      <Typography variant="body2" fontWeight={700} noWrap>
                        {x.name}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        {catLabel(x.category)} · {formatRs(x.price)}
                        {x.isActive ? '' : ' · inactive'}
                      </Typography>
                    </Box>
                    <Button size="small" variant="outlined" onClick={() => pickExisting(x)}>
                      Use this
                    </Button>
                  </Stack>
                ))}
              </Stack>
            </Box>
          )}
          <TextField label="Price (Rs)" required type="number" value={price} onChange={(e) => setPrice(e.target.value)} />
          {canSetShare ? (
            <TextField select label="Share goes to" value={earner} onChange={(e) => setEarner(e.target.value)} helperText="X-Ray operator or radiologist. Their share rule is set under X-Ray staff.">
              <MenuItem value="">No one (hospital keeps all)</MenuItem>
              {people.map((d) => (
                <MenuItem key={d._id} value={d._id}>
                  {d.name} · {shareLabel(d.commission?.diagnostics)}
                </MenuItem>
              ))}
            </TextField>
          ) : (
            <Typography variant="caption" color="text.secondary">
              {target?.earningDoctorId ? 'Who gets the share is set by the owner / manager.' : 'Your share is added on this test automatically, at the rate set by the owner / manager.'}
            </Typography>
          )}
          {target && <FormControlLabel control={<Switch checked={active} onChange={(e) => setActive(e.target.checked)} />} label="Active" />}
        </Stack>
      </DialogContent>
      <DialogActions sx={dialogActionsSx}>
        <Button onClick={onClose} sx={dialogCancelBtnSx}>
          Cancel
        </Button>
        <SubmitButton loading={mutation.isPending} disabled={name.trim().length < 2 || price === ''} onClick={() => mutation.mutate()}>
          {moving ? 'Move to X-Ray' : 'Save'}
        </SubmitButton>
      </DialogActions>
    </Dialog>
  );
}

/**
 * Add / edit an X-Ray share partner (operator / technician). Saved as a share-only
 * doctor record, so the share flows into Doctor Payouts like any doctor's, but the
 * person never shows up as an OPD doctor.
 */
export function XrayStaffDialog({ person, dept = 'xray', onClose }: { person: DoctorView | null; dept?: 'xray' | 'lab'; onClose: () => void }) {
  const isLab = dept === 'lab';
  const D = isLab ? 'Lab' : 'X-Ray';
  const qc = useQueryClient();
  const [name, setName] = useState(person?.name ?? '');
  const [phone, setPhone] = useState(person?.phone ?? '');
  const [type, setType] = useState<'percent' | 'fixed'>(person?.commission?.diagnostics?.type ?? 'percent');
  const [value, setValue] = useState(person?.commission?.diagnostics?.value ? String(person.commission.diagnostics.value) : '');
  const [active, setActive] = useState(person?.isActive ?? true);
  const [userId, setUserId] = useState(person?.userId ?? '');
  // Radiology / Lab Technician logins, to link this profile (they then see their own share).
  const users = useQuery({ queryKey: ['users'], queryFn: () => api<{ _id: string; name: string; role: string; isActive: boolean }[]>('/api/users'), retry: false });
  const techRole = isLab ? 'lab_tech' : 'radiology_tech';
  const techs = (users.data ?? []).filter((u) => u.role === techRole && u.isActive);
  const tooHigh = type === 'percent' && Number(value) > 100;

  const mutation = useMutation({
    mutationFn: () => {
      const others = Object.fromEntries(Object.entries(person?.commission ?? {}).filter(([k]) => k !== 'diagnostics'));
      const body = {
        name: name.trim(),
        phone,
        consultationFee: 0,
        isOwner: false,
        shareOnly: true,
        shareDept: dept,
        schedule: [],
        commission: { ...others, ...(Number(value) > 0 ? { diagnostics: { type, value: Number(value) } } : {}) },
        ...(userId ? { userId } : {}),
        isActive: active,
      };
      return person ? api(`/api/doctors/${person._id}`, { method: 'PATCH', body }) : api('/api/doctors', { body });
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['doctors'] });
      showAppToast({ type: 'success', message: person ? 'Saved' : `${D} staff added` });
      onClose();
    },
  });

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs" PaperProps={dialogPaperProps}>
      <FormDialogTitle title={person ? `Edit ${D} staff` : `Add ${D} staff`} subtitle={`Person or department that gets a share of ${D} tests.`} />
      <DialogContent sx={dialogContentSx}>
        <Stack spacing={2} sx={{ pt: 0.5 }}>
          {mutation.isError && <Alert severity="error">{errorMessage(mutation.error)}</Alert>}
          <TextField label="Name" required autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder={isLab ? 'Mohsin Ghazi (Lab)' : 'Muhammad Aslam (X-Ray)'} />
          <PhoneField label="Mobile" value={phone} onChange={setPhone} />
          {users.isSuccess && (
            <TextField
              select
              label={`Login (${isLab ? 'Lab' : 'Radiology'} Technician)`}
              value={userId}
              onChange={(e) => setUserId(e.target.value)}
              helperText={techs.length ? `They will see their own share under ${D} → My share` : `No ${isLab ? 'Lab' : 'Radiology'} Technician login yet: add one on the Users page`}
            >
              <MenuItem value="">Not linked</MenuItem>
              {techs.map((u) => (
                <MenuItem key={u._id} value={u._id}>
                  {u.name}
                </MenuItem>
              ))}
            </TextField>
          )}
          <Box>
            <Typography variant="caption" color="text.secondary" fontWeight={700}>
              Share of each {D} test
            </Typography>
            <Stack direction="row" spacing={1} sx={{ mt: 1 }}>
              <TextField
                size="small"
                type="number"
                label={type === 'percent' ? 'Percent' : 'Amount (Rs)'}
                value={value}
                onChange={(e) => setValue(e.target.value)}
                error={tooHigh}
                helperText={tooHigh ? 'Percent can be at most 100' : 'Empty = no share'}
                sx={{ flex: 1 }}
              />
              <TextField size="small" select value={type} onChange={(e) => setType(e.target.value as 'percent' | 'fixed')} sx={{ width: 120 }}>
                <MenuItem value="percent">% percent</MenuItem>
                <MenuItem value="fixed">Rs fixed</MenuItem>
              </TextField>
            </Stack>
          </Box>
          {person && <FormControlLabel control={<Switch checked={active} onChange={(e) => setActive(e.target.checked)} />} label="Active" />}
        </Stack>
      </DialogContent>
      <DialogActions sx={dialogActionsSx}>
        <Button onClick={onClose} sx={dialogCancelBtnSx}>
          Cancel
        </Button>
        <SubmitButton loading={mutation.isPending} disabled={name.trim().length < 2 || tooHigh} onClick={() => mutation.mutate()}>
          Save
        </SubmitButton>
      </DialogActions>
    </Dialog>
  );
}
