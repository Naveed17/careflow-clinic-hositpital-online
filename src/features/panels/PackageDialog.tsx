'use client';

import { Alert, Button, Dialog, DialogActions, DialogContent, MenuItem, Stack, TextField, Typography } from '@mui/material';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { FormDialogTitle, SubmitButton, dialogActionsSx, dialogCancelBtnSx, dialogContentSx, dialogPaperProps } from '@/components/DialogUI';
import { showAppToast } from '@/components/AppToast';
import { api, errorMessage } from '@/lib/api-client';
import { formatRs } from '@/lib/money';

export interface PackageView {
  _id: string;
  name: string;
  price: number;
  roomDays: number;
  covers: { visits: boolean; procedures: boolean; medicines: boolean; serviceIds: string[] };
  notes?: string;
  isActive: boolean;
}
export const usePackages = (all = false) => useQuery({ queryKey: ['packages', all], queryFn: () => api<PackageView[]>(`/api/packages${all ? '?all=1' : ''}`) });

const coversText = (p: PackageView) =>
  [p.roomDays ? `${p.roomDays} ward day(s)` : '', p.covers.visits ? 'doctor visits' : '', p.covers.procedures ? 'OT / procedure' : '', p.covers.medicines ? 'medicines' : '', p.covers.serviceIds.length ? `${p.covers.serviceIds.length} test(s)` : '']
    .filter(Boolean)
    .join(', ');

/** Put an admission on a fixed-price package, or take it off (phase 5). */
export function PackageDialog({ admissionId, current, onClose }: { admissionId: string; current: string | null; onClose: () => void }) {
  const { data = [] } = usePackages();
  const [pick, setPick] = useState(current ?? '');
  const save = useMutation({
    mutationFn: (packageId: string | null) => api(`/api/admissions/${admissionId}/package`, { body: { packageId } }),
    onSuccess: (_r, id) => {
      showAppToast({ type: 'success', message: id ? 'Package applied' : 'Package removed' });
      onClose();
    },
  });
  const chosen = data.find((p) => p._id === pick);
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs" PaperProps={dialogPaperProps}>
      <FormDialogTitle title="Package" subtitle="The package price replaces what it covers; everything else is billed as extra." />
      <DialogContent sx={dialogContentSx}>
        <Stack spacing={2} sx={{ pt: 1 }}>
          {save.isError && <Alert severity="error">{errorMessage(save.error)}</Alert>}
          {data.length === 0 && <Alert severity="info">No packages yet. Add them in Panels & Claims → Packages.</Alert>}
          <TextField select label="Package" value={pick} onChange={(e) => setPick(e.target.value)}>
            {data.map((p) => (
              <MenuItem key={p._id} value={p._id}>
                {p.name} · {formatRs(p.price)}
              </MenuItem>
            ))}
          </TextField>
          {chosen && (
            <Typography variant="body2" color="text.secondary">
              Covers {coversText(chosen) || 'nothing listed'}.{chosen.notes ? ` ${chosen.notes}` : ''}
            </Typography>
          )}
        </Stack>
      </DialogContent>
      <DialogActions sx={dialogActionsSx}>
        {current && (
          <Button color="error" disabled={save.isPending} onClick={() => save.mutate(null)} sx={{ mr: 'auto' }}>
            Remove package
          </Button>
        )}
        <Button onClick={onClose} sx={dialogCancelBtnSx}>
          Cancel
        </Button>
        <SubmitButton loading={save.isPending} disabled={!pick || pick === current} onClick={() => save.mutate(pick)}>
          Apply
        </SubmitButton>
      </DialogActions>
    </Dialog>
  );
}
