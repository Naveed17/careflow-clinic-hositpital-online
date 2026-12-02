'use client';

import AddOutlinedIcon from '@mui/icons-material/AddOutlined';
import { Alert, Box, Button, Chip, FormControlLabel, Paper, Stack, Switch, TextField, Typography } from '@mui/material';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { showAppToast } from '@/components/AppToast';
import { api, errorMessage } from '@/lib/api-client';
import { PhoneField } from '@/components/PkFields';

export interface BranchView {
  _id: string;
  name: string;
  address?: string;
  phone?: string;
  isMain: boolean;
  isActive: boolean;
}

export const useBranches = (all = false) => useQuery({ queryKey: ['branches', all], queryFn: () => api<BranchView[]>(`/api/branches${all ? '?all=1' : ''}`) });

type Form = { id?: string; name: string; address: string; phone: string; isActive: boolean };

/** Owner: add / rename / close branches (handover 2). Staff are tied to one branch on the Users page. */
export function BranchesSection() {
  const qc = useQueryClient();
  const { data = [], isLoading } = useBranches(true);
  const [f, setF] = useState<Form | null>(null);
  const save = useMutation({
    mutationFn: () => {
      const body = { name: f!.name, address: f!.address || undefined, phone: f!.phone || undefined, isActive: f!.isActive };
      return f!.id ? api(`/api/branches/${f!.id}`, { method: 'PATCH', body }) : api('/api/branches', { body });
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['branches'] });
      showAppToast({ type: 'success', message: 'Branch saved' });
      setF(null);
    },
  });
  return (
    <Paper elevation={0} sx={{ p: { xs: 2, sm: 3 }, borderRadius: '24px', border: '1px solid', borderColor: 'divider' }}>
      <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 2 }}>
        <Box>
          <Typography variant="h6" fontWeight={800}>
            Branches
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Each branch has its own tokens, stock and cash. Owner and manager switch branch from the top bar.
          </Typography>
        </Box>
        {!f && (
          <Button startIcon={<AddOutlinedIcon />} onClick={() => setF({ name: '', address: '', phone: '', isActive: true })}>
            Add branch
          </Button>
        )}
      </Stack>
      {save.isError && <Alert severity="error" sx={{ mb: 2 }}>{errorMessage(save.error)}</Alert>}
      {f && (
        <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: { xs: '1fr', sm: '1fr 1.5fr 1fr' }, mb: 2 }}>
          <TextField size="small" label="Name" autoFocus value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
          <TextField size="small" label="Address" value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} />
          <PhoneField kind="phone" size="small" label="Phone" value={f.phone} onChange={(v) => setF({ ...f, phone: v })} />
          <Stack direction="row" spacing={1} alignItems="center" sx={{ gridColumn: '1 / -1' }}>
            {f.id && <FormControlLabel control={<Switch checked={f.isActive} onChange={(e) => setF({ ...f, isActive: e.target.checked })} />} label="Open" />}
            <Box sx={{ flex: 1 }} />
            <Button onClick={() => setF(null)}>Cancel</Button>
            <Button variant="contained" disabled={f.name.trim().length < 2 || save.isPending} onClick={() => save.mutate()}>
              Save
            </Button>
          </Stack>
        </Box>
      )}
      <Stack spacing={1}>
        {isLoading && <Typography color="text.secondary">Loading…</Typography>}
        {data.map((b) => (
          <Stack
            key={b._id}
            direction="row"
            alignItems="center"
            spacing={1.5}
            sx={{ px: 2, py: 1.25, borderRadius: '14px', border: '1px solid', borderColor: 'divider', opacity: b.isActive ? 1 : 0.55, cursor: 'pointer' }}
            onClick={() => setF({ id: b._id, name: b.name, address: b.address ?? '', phone: b.phone ?? '', isActive: b.isActive })}
          >
            <Typography fontWeight={800}>{b.name}</Typography>
            {b.isMain && <Chip size="small" label="Main" color="primary" />}
            {!b.isActive && <Chip size="small" label="Closed" />}
            <Typography variant="body2" color="text.secondary" sx={{ flex: 1 }} noWrap>
              {[b.address, b.phone].filter(Boolean).join(' · ')}
            </Typography>
          </Stack>
        ))}
      </Stack>
    </Paper>
  );
}
