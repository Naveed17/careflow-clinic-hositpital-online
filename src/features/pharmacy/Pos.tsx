'use client';

import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import PauseCircleOutlineIcon from '@mui/icons-material/PauseCircleOutline';
import CloudOffOutlinedIcon from '@mui/icons-material/CloudOffOutlined';
import QrCodeScannerOutlinedIcon from '@mui/icons-material/QrCodeScannerOutlined';
import {
  Alert,
  Box,
  Button,
  Chip,
  IconButton,
  InputAdornment,
  MenuItem,
  Paper,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { showAppToast } from '@/components/AppToast';
import { PatientPicker } from '@/features/patients/PatientPicker';
import { useBusinessSettings } from '@/features/opd/queries';
import { printHtml } from '@/features/opd/printToken';
import { useSession } from '@/app/_providers/SessionContext';
import { api, errorMessage } from '@/lib/api-client';
import type { PatientView } from '@/lib/client-types';
import { formatRs } from '@/lib/money';
import { lineTotal } from '@/lib/pharmacy';
import { pkDate } from '@/lib/tz';
import { cacheCatalog, cachedCatalog, enqueue, flushQueue, newClientSaleId, readQueue } from './offlineQueue';
import { saleReceiptHtml } from './printReceipt';
import type { CartLine, ProductView, SaleView } from './types';

const HELD_KEY = 'carefellow-pos-held';
const METHODS = [
  { value: 'cash', label: 'Cash' },
  { value: 'easypaisa', label: 'Easypaisa' },
  { value: 'jazzcash', label: 'JazzCash' },
] as const;

type Held = { at: string; cart: CartLine[] }[];
const subscribeHeld = (cb: () => void) => {
  window.addEventListener('carefellow-pos-held', cb);
  window.addEventListener('storage', cb);
  return () => {
    window.removeEventListener('carefellow-pos-held', cb);
    window.removeEventListener('storage', cb);
  };
};
const heldRaw = () => localStorage.getItem(HELD_KEY) ?? '[]';
function saveHeld(h: Held) {
  localStorage.setItem(HELD_KEY, JSON.stringify(h));
  window.dispatchEvent(new Event('carefellow-pos-held'));
}

function unitPrice(l: CartLine) {
  return l.sellUnit === 'pack' ? (l.product.packSalePrice ?? l.product.salePrice * l.product.unitsPerPack) : l.product.salePrice;
}

export function Pos({ onOpenInvoice }: { onOpenInvoice: (inv: string) => void }) {
  const theme = useTheme();
  const qc = useQueryClient();
  const user = useSession();
  const { data: business } = useBusinessSettings();
  const searchRef = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState('');
  const [cart, setCart] = useState<CartLine[]>([]);
  const [customer, setCustomer] = useState<PatientView | null>(null);
  const [admissionId, setAdmissionId] = useState('');
  const [billDiscount, setBillDiscount] = useState('');
  const [method, setMethod] = useState<(typeof METHODS)[number]['value']>('cash');
  const [received, setReceived] = useState('');
  const [queued, setQueued] = useState(0);
  const [online, setOnline] = useState(true);

  // Full product list once (cached for offline search), filtered here as you type.
  const catalog = useQuery({
    queryKey: ['pos-catalog'],
    queryFn: async () => {
      try {
        const list = await api<ProductView[]>('/api/pharmacy/products?filter=in_stock&limit=500');
        cacheCatalog(list);
        return list;
      } catch (e) {
        const cached = cachedCatalog<ProductView>();
        if (cached.length) return cached;
        throw e;
      }
    },
    staleTime: 60_000,
  });
  const admissions = useQuery({ queryKey: ['open-admissions'], queryFn: () => api<{ _id: string; label: string; patient: string; bed: string }[]>('/api/pharmacy/open-admissions') });

  // Offline queue: count, and send whenever we are back online.
  useEffect(() => {
    const refresh = () => setQueued(readQueue().length);
    const sync = async () => {
      setOnline(navigator.onLine);
      const n = await flushQueue();
      if (n > 0) {
        showAppToast({ type: 'success', message: `${n} offline sale(s) sent` });
        void qc.invalidateQueries({ queryKey: ['pos-catalog'] });
        void qc.invalidateQueries({ queryKey: ['sales'] });
      }
      refresh();
    };
    refresh();
    void sync();
    const id = window.setInterval(() => void sync(), 30_000);
    window.addEventListener('online', sync);
    window.addEventListener('offline', () => setOnline(false));
    window.addEventListener('carefellow-pos-queue', refresh);
    return () => {
      window.clearInterval(id);
      window.removeEventListener('online', sync);
      window.removeEventListener('carefellow-pos-queue', refresh);
    };
  }, [qc]);

  const q = search.trim().toLowerCase();
  const results = useMemo(
    () =>
      q.length < 2
        ? []
        : (catalog.data ?? []).filter((p) => p.name.toLowerCase().includes(q) || (p.genericName ?? '').toLowerCase().includes(q) || p.barcode === search.trim()).slice(0, 12),
    [q, search, catalog.data],
  );

  const add = (p: ProductView) => {
    setCart((c) => {
      const i = c.findIndex((x) => x.product._id === p._id && x.sellUnit === 'unit');
      if (i >= 0) return c.map((x, j) => (j === i ? { ...x, qty: x.qty + 1 } : x));
      return [...c, { product: p, sellUnit: p.unitsPerPack > 1 ? 'pack' : 'unit', qty: 1, discountPct: 0 }];
    });
    setSearch('');
    searchRef.current?.focus();
  };

  // Barcode scanner = keyboard that types fast and presses Enter.
  const onEnter = async () => {
    const code = search.trim();
    if (!code) return;
    if (/^(I|RTN)-/i.test(code)) {
      onOpenInvoice(code.toUpperCase());
      setSearch('');
      return;
    }
    const local = (catalog.data ?? []).find((p) => p.barcode === code);
    if (local) return add(local);
    if (results.length === 1) return add(results[0]);
    try {
      const r = await api<{ product: ProductView | null }>(`/api/pharmacy/products?barcode=${encodeURIComponent(code)}`);
      if (r.product) add(r.product);
      else showAppToast({ type: 'error', message: `No medicine with barcode ${code}` });
    } catch {
      /* offline: list search only */
    }
  };

  const lines = cart.map((l) => ({ ...l, total: lineTotal(l.qty, unitPrice(l), l.discountPct), baseQty: l.qty * (l.sellUnit === 'pack' ? l.product.unitsPerPack : 1) }));
  const afterLines = lines.reduce((s, l) => s + l.total, 0);
  const disc = Math.min(Math.round(Number(billDiscount || 0)), afterLines);
  const total = afterLines - disc;
  const receivedNum = received === '' ? total : Math.round(Number(received));
  const change = Math.max(0, receivedNum - total);
  const short = Math.max(0, total - receivedNum);
  const ward = Boolean(admissionId);
  const overStock = lines.find((l) => l.baseQty > l.product.stock);

  const sale = useMutation({
    mutationFn: async () => {
      const body: Record<string, unknown> = {
        items: cart.map((l) => ({ productId: l.product._id, sellUnit: l.sellUnit, qty: l.qty, discountPct: l.discountPct })),
        billDiscount: disc,
        customerId: customer?._id,
        admissionId: admissionId || undefined,
        payments: ward ? [] : [{ method, amount: Math.min(receivedNum, total) }],
        clientSaleId: newClientSaleId(),
      };
      try {
        return { sale: await api<SaleView>('/api/pharmacy/sales', { body }), offline: false };
      } catch (e) {
        // Only a lost connection queues the sale; real refusals are shown.
        if (!ward && (!navigator.onLine || /internet connection/i.test(errorMessage(e)))) {
          enqueue({ clientSaleId: body.clientSaleId as string, body, queuedAt: new Date().toISOString() });
          return { sale: null, offline: true };
        }
        throw e;
      }
    },
    onSuccess: ({ sale: s, offline }) => {
      if (s && business) printHtml(saleReceiptHtml(s, business));
      showAppToast({ type: 'success', message: offline ? 'Saved offline. It will be sent when the internet is back.' : `Sale ${s?.invoiceNumber} done` });
      setCart([]);
      setBillDiscount('');
      setReceived('');
      setCustomer(null);
      setAdmissionId('');
      void qc.invalidateQueries({ queryKey: ['pos-catalog'] });
      void qc.invalidateQueries({ queryKey: ['sales'] });
      void qc.invalidateQueries({ queryKey: ['products'] });
      searchRef.current?.focus();
    },
  });

  const held = JSON.parse(useSyncExternalStore(subscribeHeld, heldRaw, () => '[]')) as Held;
  const hold = () => {
    saveHeld([...held, { at: new Date().toISOString(), cart }]);
    setCart([]);
    showAppToast({ type: 'success', message: 'Cart held' });
  };
  const recall = (i: number) => {
    setCart(held[i].cart);
    saveHeld(held.filter((_, j) => j !== i));
  };

  const canDiscount = user.permissions.canApplyDiscount;
  const softCard = { borderRadius: '20px', border: '1px solid', borderColor: 'divider', bgcolor: 'background.paper' } as const;

  return (
    <Box sx={{ display: 'grid', gap: 2.5, gridTemplateColumns: { xs: '1fr', lg: 'minmax(0, 1.6fr) minmax(320px, 1fr)' }, alignItems: 'start' }}>
      <Stack spacing={2}>
        {(!online || queued > 0) && (
          <Alert severity={online ? 'info' : 'warning'} icon={<CloudOffOutlinedIcon />}>
            {online ? `${queued} offline sale(s) waiting to send…` : `No internet. Sales are saved on this computer${queued ? ` (${queued} waiting)` : ''} and sent later.`}
          </Alert>
        )}
        <Paper elevation={0} sx={{ p: 2, ...softCard }}>
          <TextField
            fullWidth
            inputRef={searchRef}
            autoFocus
            placeholder="Scan barcode, type medicine / generic name, or invoice no. (I-0012)"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void onEnter();
              }
            }}
            slotProps={{ input: { startAdornment: <InputAdornment position="start"><QrCodeScannerOutlinedIcon /></InputAdornment> } }}
          />
          {results.length > 0 && (
            <Stack sx={{ mt: 1, maxHeight: 320, overflowY: 'auto' }}>
              {results.map((p) => (
                <Stack
                  key={p._id}
                  direction="row"
                  alignItems="center"
                  spacing={1.5}
                  onClick={() => add(p)}
                  sx={{ p: 1, borderRadius: 1.5, cursor: 'pointer', '&:hover': { bgcolor: alpha(theme.palette.primary.main, 0.06) } }}
                >
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Typography fontWeight={700} fontSize={14} noWrap>
                      {p.name} {p.prescriptionRequired && <Chip size="small" label="Rx" color="warning" sx={{ height: 16, fontSize: 10 }} />}
                    </Typography>
                    <Typography variant="caption" color="text.secondary" noWrap>
                      {[p.genericName, p.company, p.rackLocation && `Rack ${p.rackLocation}`, p.nextExpiry && `Exp ${p.nextExpiry}`].filter(Boolean).join(' · ')}
                    </Typography>
                  </Box>
                  <Typography variant="caption" fontWeight={700} color={p.low ? 'warning.dark' : 'text.secondary'}>
                    {p.stock} {p.unit}
                  </Typography>
                  <Typography fontWeight={800}>{formatRs(p.salePrice)}</Typography>
                </Stack>
              ))}
            </Stack>
          )}
        </Paper>

        <Paper elevation={0} sx={{ p: 2, ...softCard }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1 }}>
            <Typography fontWeight={800}>Cart ({cart.length})</Typography>
            <Stack direction="row" spacing={1}>
              {held.map((h, i) => (
                <Chip key={h.at} size="small" label={`Held ${i + 1} (${h.cart.length})`} onClick={() => recall(i)} />
              ))}
              {cart.length > 0 && (
                <Button size="small" startIcon={<PauseCircleOutlineIcon />} onClick={hold}>
                  Hold
                </Button>
              )}
            </Stack>
          </Stack>
          {cart.length === 0 ? (
            <Typography color="text.secondary" variant="body2" sx={{ py: 4, textAlign: 'center' }}>
              Scan or search a medicine to start.
            </Typography>
          ) : (
            <Stack spacing={1}>
              {lines.map((l, i) => (
                <Stack key={`${l.product._id}-${i}`} direction="row" alignItems="center" spacing={1} sx={{ p: 1, borderRadius: 1.5, border: '1px solid', borderColor: l.baseQty > l.product.stock ? 'error.main' : 'divider' }}>
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Typography fontWeight={700} fontSize={13.5} noWrap>
                      {l.product.name}
                    </Typography>
                    <Typography variant="caption" color={l.baseQty > l.product.stock ? 'error.main' : 'text.secondary'}>
                      {formatRs(unitPrice(l))} / {l.sellUnit === 'pack' ? l.product.packName : l.product.unit} · stock {l.product.stock}
                    </Typography>
                  </Box>
                  {l.product.unitsPerPack > 1 && (
                    <ToggleButtonGroup size="small" exclusive value={l.sellUnit} onChange={(_, v) => v && setCart((c) => c.map((x, j) => (j === i ? { ...x, sellUnit: v } : x)))}>
                      <ToggleButton value="unit" sx={{ px: 1, fontSize: 11 }}>
                        {l.product.unit}
                      </ToggleButton>
                      <ToggleButton value="pack" sx={{ px: 1, fontSize: 11 }}>
                        {l.product.packName}
                      </ToggleButton>
                    </ToggleButtonGroup>
                  )}
                  <TextField size="small" type="number" value={l.qty} onChange={(e) => setCart((c) => c.map((x, j) => (j === i ? { ...x, qty: Math.max(1, Math.floor(Number(e.target.value) || 1)) } : x)))} sx={{ width: 70 }} slotProps={{ htmlInput: { min: 1 } }} />
                  {canDiscount && (
                    <TextField size="small" type="number" label="%" value={l.discountPct || ''} onChange={(e) => setCart((c) => c.map((x, j) => (j === i ? { ...x, discountPct: Math.min(100, Math.max(0, Number(e.target.value) || 0)) } : x)))} sx={{ width: 64 }} />
                  )}
                  <Typography fontWeight={800} sx={{ width: 80, textAlign: 'right' }}>
                    {formatRs(l.total)}
                  </Typography>
                  <IconButton size="small" onClick={() => setCart((c) => c.filter((_, j) => j !== i))} aria-label="Remove">
                    <DeleteOutlineIcon fontSize="small" />
                  </IconButton>
                </Stack>
              ))}
            </Stack>
          )}
        </Paper>
      </Stack>

      {/* Checkout */}
      <Paper elevation={0} sx={{ p: 2.25, ...softCard, position: { lg: 'sticky' }, top: 0 }}>
        <Stack spacing={1.75}>
          <Typography fontWeight={800}>Checkout</Typography>
          {(admissions.data?.length ?? 0) > 0 && (
            <TextField select size="small" label="Charge to admitted patient (ward)" value={admissionId} onChange={(e) => setAdmissionId(e.target.value)}>
              <MenuItem value="">No — paid at counter</MenuItem>
              {admissions.data!.map((a) => (
                <MenuItem key={a._id} value={a._id}>
                  {a.label} · {a.patient} · {a.bed}
                </MenuItem>
              ))}
            </TextField>
          )}
          {!ward && <PatientPicker value={customer} onChange={setCustomer} />}
          {canDiscount && <TextField size="small" label="Bill discount (Rs)" type="number" value={billDiscount} onChange={(e) => setBillDiscount(e.target.value)} />}
          <Box sx={{ p: 1.75, borderRadius: 2, bgcolor: alpha(theme.palette.primary.main, 0.06) }}>
            <Stack direction="row" justifyContent="space-between">
              <Typography color="text.secondary">Items</Typography>
              <Typography>{formatRs(afterLines)}</Typography>
            </Stack>
            {disc > 0 && (
              <Stack direction="row" justifyContent="space-between">
                <Typography color="text.secondary">Discount</Typography>
                <Typography>−{formatRs(disc)}</Typography>
              </Stack>
            )}
            <Stack direction="row" justifyContent="space-between" alignItems="baseline">
              <Typography fontWeight={800}>Total</Typography>
              <Typography fontWeight={900} fontSize={28}>
                {formatRs(total)}
              </Typography>
            </Stack>
          </Box>
          {ward ? (
            <Typography variant="body2" color="text.secondary">
              Goes on the IPD bill at retail price; stock is taken now. No money here.
            </Typography>
          ) : (
            <>
              <ToggleButtonGroup exclusive size="small" fullWidth value={method} onChange={(_, v) => v && setMethod(v)}>
                {METHODS.map((m) => (
                  <ToggleButton key={m.value} value={m.value} sx={{ fontWeight: 700 }}>
                    {m.label}
                  </ToggleButton>
                ))}
              </ToggleButtonGroup>
              <TextField size="small" label="Received (Rs)" type="number" placeholder={String(total)} value={received} onChange={(e) => setReceived(e.target.value)} />
              {change > 0 && (
                <Typography fontWeight={800} color="success.main">
                  Give change: {formatRs(change)}
                </Typography>
              )}
              {short > 0 && (
                <Typography variant="body2" color={customer ? 'warning.dark' : 'error.main'} fontWeight={700}>
                  {customer ? `${formatRs(short)} goes on ${customer.name}'s khata` : `Short by ${formatRs(short)}: pick a customer for khata`}
                </Typography>
              )}
            </>
          )}
          {overStock && <Alert severity="error">Not enough stock of {overStock.product.name}.</Alert>}
          {sale.isError && <Alert severity="error">{errorMessage(sale.error)}</Alert>}
          <Button
            variant="contained"
            size="large"
            loading={sale.isPending}
            disabled={cart.length === 0 || Boolean(overStock) || (!ward && short > 0 && !customer)}
            onClick={() => sale.mutate()}
            sx={{ borderRadius: 2, fontWeight: 800, py: 1.25 }}
          >
            {ward ? 'Charge to ward & print' : 'Complete sale & print'}
          </Button>
          <Typography variant="caption" color="text.secondary">
            {pkDate()} · {user.name} · oldest expiry is sold first
          </Typography>
          {cart.length > 0 && (
            <Tooltip title="Empty the cart">
              <Button size="small" color="inherit" onClick={() => setCart([])}>
                Clear cart
              </Button>
            </Tooltip>
          )}
        </Stack>
      </Paper>
    </Box>
  );
}
