'use client';

import { Box, Stack, Tab, Tabs, Typography } from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import { useState } from 'react';
import { IndentQueue } from '@/features/nursing/IndentQueue';
import { Pos } from '@/features/pharmacy/Pos';
import { MedicinesTab } from '@/features/pharmacy/MedicinesTab';
import { PurchasesTab, SuppliersTab } from '@/features/pharmacy/PurchasesTab';
import { SaleDialog, SalesTab } from '@/features/pharmacy/SalesTab';
import { StockHistoryTab } from '@/features/pharmacy/StockHistoryTab';

type TabKey = 'pos' | 'medicines' | 'purchases' | 'suppliers' | 'sales' | 'history';

export default function PharmacyPage() {
  const theme = useTheme();
  const [tab, setTab] = useState<TabKey>('pos');
  const [invoice, setInvoice] = useState<string | null>(null);
  return (
    <Stack spacing={2.5} sx={{ pb: 2 }}>
      <Box sx={{ display: 'flex', alignItems: { sm: 'flex-end' }, flexDirection: { xs: 'column', sm: 'row' }, gap: 2, justifyContent: 'space-between' }}>
        <Box>
          <Typography variant="body2" color="text.secondary" fontWeight={600}>
            Medicines, stock & sales
          </Typography>
          <Typography variant="h4" fontWeight={900} sx={{ letterSpacing: '-0.02em', mt: 0.25 }}>
            Pharmacy
          </Typography>
        </Box>
        <Tabs
          value={tab}
          onChange={(_, v) => setTab(v)}
          variant="scrollable"
          sx={{
            minHeight: 0,
            bgcolor: alpha(theme.palette.text.primary, 0.05),
            borderRadius: 99,
            p: '4px',
            '& .MuiTabs-indicator': { height: '100%', borderRadius: 99, bgcolor: 'background.paper', boxShadow: theme.shadows[2], zIndex: 0 },
            '& .MuiTab-root': { zIndex: 1, minHeight: 0, py: 0.85, px: 2.2, borderRadius: 99, textTransform: 'none', fontWeight: 600 },
          }}
        >
          <Tab value="pos" disableRipple label="Sale (POS)" />
          <Tab value="medicines" disableRipple label="Medicines & stock" />
          <Tab value="purchases" disableRipple label="Purchases" />
          <Tab value="suppliers" disableRipple label="Suppliers" />
          <Tab value="sales" disableRipple label="Sales & returns" />
          <Tab value="history" disableRipple label="Stock history" />
        </Tabs>
      </Box>
      {tab === 'pos' && <IndentQueue kinds={['pharmacy']} title="Ward medicine indents (sell to the admission, then mark Supplied)" />}
      {tab === 'pos' && <Pos onOpenInvoice={setInvoice} />}
      {tab === 'medicines' && <MedicinesTab />}
      {tab === 'purchases' && <PurchasesTab />}
      {tab === 'suppliers' && <SuppliersTab />}
      {tab === 'sales' && <SalesTab onOpen={setInvoice} />}
      {tab === 'history' && <StockHistoryTab />}
      {invoice && <SaleDialog invoice={invoice} onClose={() => setInvoice(null)} />}
    </Stack>
  );
}
