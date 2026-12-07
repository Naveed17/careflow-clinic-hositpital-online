'use client';

import FileDownloadOutlinedIcon from '@mui/icons-material/FileDownloadOutlined';
import { Alert, Button, Checkbox, Dialog, DialogActions, DialogContent, FormControlLabel, Stack, Typography } from '@mui/material';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { FormDialogTitle, SubmitButton, dialogActionsSx, dialogCancelBtnSx, dialogContentSx, dialogPaperProps } from '@/components/DialogUI';
import { showAppToast } from '@/components/AppToast';
import { api, errorMessage } from '@/lib/api-client';
import { MEDICINE_CSV_COLUMNS, medicinesFromCsv, toCsv } from '@/lib/pharmacy';
import { pkDate } from '@/lib/tz';
import type { ProductView } from './types';

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob(['﻿' + text], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Medicine list (with this branch's stock) as a CSV that Excel opens; the same columns import back. */
export function ExportMedicinesButton() {
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try {
      const list = await api<ProductView[]>('/api/pharmacy/products?filter=&limit=500');
      const rows = list.map((p) => [...MEDICINE_CSV_COLUMNS.map((c) => (c === 'prescriptionRequired' ? (p.prescriptionRequired ? 'yes' : '') : (p[c as keyof ProductView] as string | number | null | undefined))), p.stock, p.nextExpiry ?? '']);
      download(`medicines-${pkDate()}.csv`, toCsv([[...MEDICINE_CSV_COLUMNS, 'stock', 'nextExpiry'], ...rows]));
      if (list.length >= 500) showAppToast({ type: 'success', message: 'First 500 medicines exported.' });
    } catch (err) {
      showAppToast({ type: 'error', message: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Button variant="outlined" startIcon={<FileDownloadOutlinedIcon />} disabled={busy} onClick={run} sx={{ borderRadius: 2, fontWeight: 700 }}>
      Export CSV
    </Button>
  );
}

interface ImportResult {
  added: number;
  updated: number;
  skipped: number;
  errors: { row: number; message: string }[];
}

/** Bulk add medicines from a CSV / Excel "Save as CSV" sheet. Stock still comes in through Purchases. */
export function ImportMedicinesDialog({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const [rows, setRows] = useState<Record<string, string>[]>([]);
  const [fileName, setFileName] = useState('');
  const [overwrite, setOverwrite] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);
  const missingName = rows.filter((r) => !r.name).length;
  const save = useMutation({
    mutationFn: () => api<ImportResult>('/api/pharmacy/products/import', { body: { rows: rows.filter((r) => r.name), overwrite } }),
    onSuccess: (r) => {
      setResult(r);
      void qc.invalidateQueries({ queryKey: ['products'] });
      void qc.invalidateQueries({ queryKey: ['pos-catalog'] });
      void qc.invalidateQueries({ queryKey: ['stock-summary'] });
    },
  });
  const template = () => download('medicines-template.csv', toCsv([[...MEDICINE_CSV_COLUMNS], ['Panadol 500mg', 'Paracetamol', 'GSK', 'Tablets & Capsules', 'Tablet', '', 'Tablet', 'Strip', 10, 3, 30, 20, 'A1', '', '']]));
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm" PaperProps={dialogPaperProps}>
      <FormDialogTitle title="Import medicines (CSV)" subtitle="Adds medicine names and prices. Stock and batches still come in through Purchases." />
      <DialogContent sx={dialogContentSx}>
        <Stack spacing={2} sx={{ pt: 0.5 }}>
          {save.isError && <Alert severity="error">{errorMessage(save.error)}</Alert>}
          <Typography variant="body2" color="text.secondary">
            Columns: {MEDICINE_CSV_COLUMNS.join(', ')}. Only <b>name</b> and <b>salePrice</b> are required. In Excel use File → Save As → CSV.
          </Typography>
          <Stack direction="row" spacing={1}>
            <Button variant="outlined" component="label" sx={{ borderRadius: 2, fontWeight: 700 }}>
              Choose CSV file
              <input
                hidden
                type="file"
                accept=".csv,text/csv"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  setFileName(file.name);
                  setResult(null);
                  setRows(medicinesFromCsv(await file.text()));
                }}
              />
            </Button>
            <Button onClick={template}>Download template</Button>
          </Stack>
          {fileName && (
            <Alert severity={rows.length ? 'info' : 'warning'}>
              {fileName}: {rows.length} rows{missingName ? ` (${missingName} without a name will be skipped)` : ''}.
              {rows[0] && ` First: ${rows[0].name ?? '—'}, price ${rows[0].salePrice ?? '—'}.`}
            </Alert>
          )}
          <FormControlLabel control={<Checkbox checked={overwrite} onChange={(e) => setOverwrite(e.target.checked)} />} label="Update medicines that already exist (same barcode or name)" />
          {result && (
            <Alert severity={result.errors.length ? 'warning' : 'success'}>
              Added {result.added}, updated {result.updated}, skipped {result.skipped} (already there).
              {result.errors.length > 0 && (
                <>
                  <br />
                  Problems: {result.errors.slice(0, 8).map((x) => `row ${x.row}: ${x.message}`).join(' · ')}
                  {result.errors.length > 8 && ' …'}
                </>
              )}
            </Alert>
          )}
        </Stack>
      </DialogContent>
      <DialogActions sx={dialogActionsSx}>
        <Button onClick={onClose} sx={dialogCancelBtnSx}>
          {result ? 'Close' : 'Cancel'}
        </Button>
        {!result && (
          <SubmitButton loading={save.isPending} disabled={rows.length - missingName === 0} onClick={() => save.mutate()}>
            Import {rows.length - missingName || ''}
          </SubmitButton>
        )}
      </DialogActions>
    </Dialog>
  );
}
