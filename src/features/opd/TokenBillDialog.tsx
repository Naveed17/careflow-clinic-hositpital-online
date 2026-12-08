'use client';

import AddOutlinedIcon from '@mui/icons-material/AddOutlined';
import UndoOutlinedIcon from '@mui/icons-material/UndoOutlined';
import PrintOutlinedIcon from '@mui/icons-material/PrintOutlined';
import BlockOutlinedIcon from '@mui/icons-material/BlockOutlined';
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  Divider,
  IconButton,
  MenuItem,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import {
  FormDialogTitle,
  SubmitButton,
  dialogActionsSx,
  dialogCancelBtnSx,
  dialogContentSx,
  dialogPaperProps,
} from '@/components/DialogUI';
import { showAppToast } from '@/components/AppToast';
import { VitalsBox } from './VitalsBox';
import { api, errorMessage } from '@/lib/api-client';
import type { ChargeLineView, ServiceView, TokenView } from '@/lib/client-types';
import { formatRs, PAYMENT_METHOD_LABEL, type PaymentMethod } from '@/lib/money';
import { formatPkDateTime } from '@/lib/tz';
import { padToken, TOKEN_STATUS_LABEL, TOKEN_TYPE_LABEL } from '@/lib/opd';
import { useSession } from '@/app/_providers/SessionContext';
import { useServices } from './queries';

type Panel = null | 'service' | 'pharmacy' | 'pay' | 'cancel' | { refund: ChargeLineView };

function useTokenAction(tokenId: string, onDone?: () => void) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ path, body }: { path: string; body: unknown }) => api<TokenView>(`/api/tokens/${tokenId}/${path}`, { body }),
    onSuccess: (token) => {
      qc.setQueryData(['token', tokenId], token);
      void qc.invalidateQueries({ queryKey: ['tokens'] });
      onDone?.();
    },
  });
}

const METHODS: { value: PaymentMethod; label: string }[] = [
  { value: 'cash', label: 'Cash' },
  { value: 'easypaisa', label: 'Easypaisa' },
  { value: 'jazzcash', label: 'JazzCash' },
  { value: 'credit', label: 'Khata' },
];

export function TokenBillDialog({ tokenId, onClose, onPrint }: { tokenId: string; onClose: () => void; onPrint: (t: TokenView) => void }) {
  const theme = useTheme();
  const user = useSession();
  const { data: token, isLoading } = useQuery({ queryKey: ['token', tokenId], queryFn: () => api<TokenView>(`/api/tokens/${tokenId}`) });
  const { data: services = [] } = useServices();
  const [panel, setPanel] = useState<Panel>(null);
  const action = useTokenAction(tokenId, () => setPanel(null));

  // Panel inputs
  const [svc, setSvc] = useState<ServiceView | null>(null);
  const [amount, setAmount] = useState('');
  const [discount, setDiscount] = useState('');
  const [note, setNote] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('cash');
  const [reason, setReason] = useState('');

  const open = (p: Panel) => {
    setPanel(p);
    setSvc(null);
    setAmount('');
    setDiscount('');
    setNote('');
    setReason('');
    setMethod('cash');
    action.reset();
  };

  if (isLoading || !token) {
    return (
      <Dialog open onClose={onClose} fullWidth maxWidth="sm" PaperProps={dialogPaperProps}>
        <DialogContent sx={{ py: 6, textAlign: 'center' }}>Loading…</DialogContent>
      </Dialog>
    );
  }

  const t = token.totals;
  const cancelled = token.status === 'cancelled';
  const isGovt = token.payer.type === 'govt_card';
  const canRefund = user.permissions.canRefund;
  const canCancel = user.permissions.canCancelToken;

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm" PaperProps={dialogPaperProps}>
      <FormDialogTitle
        title={`Token #${padToken(token.tokenNumber)} · ${token.patientSnapshot.name}`}
        subtitle={`MR ${token.patientSnapshot.mrNumber} · ${token.doctor?.name ?? `${token.type === 'xray' ? 'X-Ray' : 'Test only'}${token.orderedBy ? ` · by ${token.orderedBy.name}` : ''}`} · ${TOKEN_TYPE_LABEL[token.type]} · ${formatPkDateTime(token.createdAt)}`}
      />
      <DialogContent sx={dialogContentSx}>
        <Stack spacing={2}>
          <Stack direction="row" spacing={1} flexWrap="wrap">
            <Chip size="small" label={TOKEN_STATUS_LABEL[token.status]} color={cancelled ? 'error' : token.status === 'done' ? 'success' : 'warning'} />
            {isGovt && <Chip size="small" color="secondary" label={`${token.payer.scheme} · patient pays 0`} />}
            {token.departmentName && <Chip size="small" variant="outlined" label={token.departmentName} />}
            {token.referredBy && <Chip size="small" variant="outlined" label={`Ref: ${token.referredBy}`} />}
          </Stack>
          {cancelled && token.cancel?.reason && <Alert severity="error">Cancelled: {token.cancel.reason}</Alert>}
          {token.doctor && <VitalsBox token={token} disabled={cancelled} />}

          {/* Lines */}
          <Box sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 2, overflow: 'hidden' }}>
            {token.charges.map((c, i) => {
              const refunded = c.net - c.refundable;
              return (
                <Box key={c._id} sx={{ px: 1.75, py: 1.25, borderTop: i ? '1px solid' : 'none', borderColor: 'divider' }}>
                  <Stack direction="row" alignItems="center" spacing={1}>
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                      <Typography fontWeight={600} fontSize={14} noWrap>
                        {c.label}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        {formatRs(c.price)}
                        {c.discount > 0 ? ` − ${formatRs(c.discount)} disc` : ''}
                        {c.status ? ` · ${c.status}` : ''}
                        {c.payerShare === 'scheme' ? ' · scheme' : ''}
                      </Typography>
                    </Box>
                    <Box sx={{ textAlign: 'right' }}>
                      <Typography fontWeight={800}>{formatRs(c.net)}</Typography>
                      {refunded > 0 && (
                        <Typography variant="caption" color="error.main" fontWeight={700}>
                          −{formatRs(refunded)} refunded
                        </Typography>
                      )}
                    </Box>
                    {!cancelled && canRefund && c.refundable > 0 && (
                      <Tooltip title="Refund this line">
                        <IconButton size="small" onClick={() => open({ refund: c })}>
                          <UndoOutlinedIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                    )}
                  </Stack>
                  {c.refunds.map((r) => (
                    <Typography key={r._id} variant="caption" color="text.secondary" sx={{ display: 'block', pl: 1 }}>
                      ↩ {formatRs(r.amount)} · {PAYMENT_METHOD_LABEL[r.method as PaymentMethod] ?? r.method} · {r.reason} · {r.byName}
                    </Typography>
                  ))}
                </Box>
              );
            })}
          </Box>

          {/* Totals */}
          <Box sx={{ p: 1.75, borderRadius: 2, bgcolor: alpha(theme.palette.primary.main, 0.06) }}>
            {[
              ['Bill', formatRs(isGovt ? t.schemeDue : t.patientNet)],
              ...(t.refunded > 0 ? [['Refunded', formatRs(t.refunded)]] : []),
              ...(!isGovt ? [['Received', formatRs(t.paidNet)]] : []),
              ...(t.onCredit > 0 ? [['On khata', formatRs(t.onCredit)]] : []),
            ].map(([k, v]) => (
              <Stack key={k} direction="row" justifyContent="space-between">
                <Typography variant="body2" color="text.secondary">
                  {k}
                </Typography>
                <Typography variant="body2" fontWeight={700}>
                  {v}
                </Typography>
              </Stack>
            ))}
            {t.due > 0 && (
              <Stack direction="row" justifyContent="space-between" sx={{ mt: 0.5 }}>
                <Typography fontWeight={800} color="warning.dark">
                  Due now
                </Typography>
                <Typography fontWeight={900} color="warning.dark">
                  {formatRs(t.due)}
                </Typography>
              </Stack>
            )}
          </Box>

          {/* Action buttons */}
          {!cancelled && panel === null && (
            <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
              <Button size="small" variant="outlined" startIcon={<AddOutlinedIcon />} onClick={() => open('service')}>
                Test / service
              </Button>
              <Button size="small" variant="outlined" startIcon={<AddOutlinedIcon />} onClick={() => open('pharmacy')}>
                Pharmacy amount
              </Button>
              {t.due > 0 && (
                <Button size="small" variant="contained" color="warning" onClick={() => open('pay')}>
                  Collect {formatRs(t.due)}
                </Button>
              )}
              {canCancel && (
                <Button size="small" color="error" startIcon={<BlockOutlinedIcon />} onClick={() => open('cancel')} sx={{ ml: 'auto !important' }}>
                  Cancel & refund
                </Button>
              )}
            </Stack>
          )}

          {panel !== null && (
            <Box sx={{ p: 2, borderRadius: 2, border: '1px solid', borderColor: 'divider' }}>
              <Stack spacing={1.5}>
                {action.isError && <Alert severity="error">{errorMessage(action.error)}</Alert>}

                {panel === 'service' && (
                  <>
                    <Typography fontWeight={700}>Add test / service</Typography>
                    <Autocomplete
                      options={services}
                      value={svc}
                      onChange={(_, v) => setSvc(v)}
                      getOptionLabel={(s) => `${s.name} · ${formatRs(s.price)}`}
                      isOptionEqualToValue={(a, b) => a._id === b._id}
                      renderInput={(p) => <TextField {...p} size="small" label="Test / service" autoFocus />}
                    />
                    {!isGovt && <TextField size="small" label="Discount (Rs)" type="number" value={discount} onChange={(e) => setDiscount(e.target.value)} />}
                  </>
                )}
                {panel === 'pharmacy' && (
                  <>
                    <Typography fontWeight={700}>Add pharmacy amount</Typography>
                    <Stack direction="row" spacing={1.5}>
                      <TextField size="small" label="Amount (Rs)" type="number" autoFocus value={amount} onChange={(e) => setAmount(e.target.value)} />
                      {!isGovt && <TextField size="small" label="Discount (Rs)" type="number" value={discount} onChange={(e) => setDiscount(e.target.value)} />}
                    </Stack>
                    <TextField size="small" label="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
                  </>
                )}
                {(panel === 'service' || panel === 'pharmacy' || panel === 'pay') && !isGovt && (
                  <ToggleButtonGroup exclusive size="small" value={method} onChange={(_, v) => v && setMethod(v)}>
                    {METHODS.map((m) => (
                      <ToggleButton key={m.value} value={m.value} sx={{ fontWeight: 700 }}>
                        {m.label}
                      </ToggleButton>
                    ))}
                  </ToggleButtonGroup>
                )}
                {panel === 'pay' && method !== 'credit' && (
                  <TextField size="small" label="Amount (Rs)" type="number" placeholder={String(t.due)} value={amount} onChange={(e) => setAmount(e.target.value)} />
                )}
                {typeof panel === 'object' && panel !== null && 'refund' in panel && (
                  <>
                    <Typography fontWeight={700}>
                      Refund: {panel.refund.label} (up to {formatRs(panel.refund.refundable)})
                    </Typography>
                    <Stack direction="row" spacing={1.5}>
                      <TextField size="small" label="Amount (Rs)" type="number" autoFocus value={amount} placeholder={String(panel.refund.refundable)} onChange={(e) => setAmount(e.target.value)} />
                      {panel.refund.payerShare === 'patient' && (
                        <TextField size="small" select label="Give back by" value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)} sx={{ minWidth: 150 }}>
                          <MenuItem value="cash">Cash</MenuItem>
                          <MenuItem value="easypaisa">Easypaisa</MenuItem>
                          <MenuItem value="jazzcash">JazzCash</MenuItem>
                          <MenuItem value="credit">Take off khata</MenuItem>
                        </TextField>
                      )}
                    </Stack>
                    <TextField size="small" label="Reason" required value={reason} onChange={(e) => setReason(e.target.value)} />
                  </>
                )}
                {panel === 'cancel' && (
                  <>
                    <Typography fontWeight={700} color="error.main">
                      Cancel the whole token and refund {formatRs(Math.max(0, t.paidNet))}
                      {t.onCredit > 0 ? ` (and ${formatRs(t.onCredit)} off the khata)` : ''}?
                    </Typography>
                    {t.paidNet > 0 && (
                      <TextField size="small" select label="Give back by" value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)} sx={{ maxWidth: 200 }}>
                        <MenuItem value="cash">Cash</MenuItem>
                        <MenuItem value="easypaisa">Easypaisa</MenuItem>
                        <MenuItem value="jazzcash">JazzCash</MenuItem>
                      </TextField>
                    )}
                    <TextField size="small" label="Reason" required autoFocus value={reason} onChange={(e) => setReason(e.target.value)} />
                  </>
                )}

                <Divider />
                <Stack direction="row" spacing={1} justifyContent="flex-end">
                  <Button size="small" onClick={() => setPanel(null)} disabled={action.isPending}>
                    Back
                  </Button>
                  <SubmitButton
                    size="small"
                    color={panel === 'cancel' ? 'error' : 'primary'}
                    loading={action.isPending}
                    disabled={
                      (panel === 'service' && !svc) ||
                      (panel === 'pharmacy' && !(Number(amount) > 0)) ||
                      ((panel === 'cancel' || (typeof panel === 'object' && panel !== null)) && reason.trim().length < 3)
                    }
                    onClick={() => {
                      // New line is paid in full by the chosen method (or put on the khata).
                      const payment = isGovt ? undefined : { method };
                      if (panel === 'service') action.mutate({ path: 'charges', body: { kind: 'service', serviceId: svc!._id, discount: Number(discount || 0), payment } });
                      else if (panel === 'pharmacy') action.mutate({ path: 'charges', body: { kind: 'pharmacy', amount: Number(amount), discount: Number(discount || 0), note: note || undefined, payment } });
                      else if (panel === 'pay') action.mutate({ path: 'pay', body: { method, amount: amount ? Number(amount) : undefined } });
                      else if (panel === 'cancel') {
                        action.mutate(
                          { path: 'cancel', body: { reason, refundMethod: method === 'credit' ? 'cash' : method } },
                          { onSuccess: () => showAppToast({ type: 'success', message: 'Token cancelled' }) },
                        );
                      } else if (typeof panel === 'object' && panel) {
                        action.mutate({
                          path: 'refund',
                          body: { lineId: panel.refund._id, amount: Number(amount || panel.refund.refundable), method: panel.refund.payerShare === 'scheme' ? 'credit' : method, reason },
                        });
                      }
                    }}
                  >
                    {panel === 'cancel' ? 'Cancel token' : typeof panel === 'object' ? 'Refund' : panel === 'pay' ? 'Receive' : 'Add'}
                  </SubmitButton>
                </Stack>
              </Stack>
            </Box>
          )}

          {token.payments.length > 0 && (
            <Box>
              <Typography variant="caption" color="text.secondary" fontWeight={700}>
                Payments
              </Typography>
              {token.payments.map((p) => (
                <Typography key={p._id} variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                  {formatPkDateTime(p.at)} · {p.amount < 0 ? `${formatRs(-p.amount)} off khata` : `${formatRs(p.amount)} ${PAYMENT_METHOD_LABEL[p.method as PaymentMethod] ?? p.method}`} · {p.byName}
                </Typography>
              ))}
            </Box>
          )}
        </Stack>
      </DialogContent>
      <DialogActions sx={dialogActionsSx}>
        <Button startIcon={<PrintOutlinedIcon />} onClick={() => onPrint(token)}>
          Print
        </Button>
        <Button onClick={onClose} sx={dialogCancelBtnSx}>
          Close
        </Button>
      </DialogActions>
    </Dialog>
  );
}
