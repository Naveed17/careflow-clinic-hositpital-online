'use client';

import { Box, MenuItem, Stack, TextField, Typography } from '@mui/material';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import { PAYER_KIND_LABEL } from '@/lib/payers';

export interface PayerView {
  _id: string;
  name: string;
  kind: 'govt_card' | 'panel' | 'insurance';
  code?: string;
  contactName?: string;
  phone?: string;
  email?: string;
  address?: string;
  coPayPercent: number;
  creditDays: number;
  discountPercent: number;
  consultationFee?: number;
  rateCard: { serviceId: string; name?: string; price: number }[];
  opd: boolean;
  ipd: boolean;
  isActive: boolean;
}

export const usePayers = (all = false) => useQuery({ queryKey: ['payers', all], queryFn: () => api<PayerView[]>(`/api/payers${all ? '?all=1' : ''}`), staleTime: 60_000 });

/**
 * Corporate panel / insurance for this visit (phase 5). Hidden when there are
 * no panels. Choosing one bills at the panel's rates; the patient pays only
 * the co-pay and the rest becomes a claim.
 */
export function PanelPicker({ where, payerId, setPayerId, memberNo, setMemberNo }: { where: 'opd' | 'ipd'; payerId: string; setPayerId: (v: string) => void; memberNo: string; setMemberNo: (v: string) => void }) {
  const { data = [] } = usePayers();
  const panels = data.filter((p) => p.kind !== 'govt_card' && p[where]);
  if (panels.length === 0) return null;
  const chosen = panels.find((p) => p._id === payerId);
  return (
    <Box sx={{ p: 1.5, borderRadius: 2, border: '1px solid', borderColor: chosen ? 'primary.main' : 'divider' }}>
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
        <TextField size="small" select label="Panel / insurance" value={payerId} onChange={(e) => setPayerId(e.target.value)} sx={{ flex: 1 }}>
          <MenuItem value="">None (cash / own payment)</MenuItem>
          {panels.map((p) => (
            <MenuItem key={p._id} value={p._id}>
              {p.name} · {PAYER_KIND_LABEL[p.kind]}
            </MenuItem>
          ))}
        </TextField>
        {chosen && <TextField size="small" label="Card / employee / policy no." value={memberNo} onChange={(e) => setMemberNo(e.target.value)} sx={{ flex: 1 }} />}
      </Stack>
      {chosen && (
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>
          Billed at {chosen.name} rates{chosen.discountPercent ? ` (${chosen.discountPercent}% off items not on the rate card)` : ''}. Patient pays {chosen.coPayPercent}% co-pay; the rest is claimed from the panel.
        </Typography>
      )}
    </Box>
  );
}
