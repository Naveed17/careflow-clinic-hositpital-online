'use client';

import { IndentQueue } from '@/features/nursing/IndentQueue';
import LibraryAddOutlinedIcon from '@mui/icons-material/LibraryAddOutlined';
import TuneOutlinedIcon from '@mui/icons-material/TuneOutlined';
import { Alert, Box, Button, IconButton, Paper, Stack, Tab, Tabs, Tooltip, Typography } from '@mui/material';
import Link from 'next/link';
import { alpha, useTheme } from '@mui/material/styles';
import { useState } from 'react';
import { actionBtnSx } from '@/components/TableUI';
import { formatRs } from '@/lib/money';
import { useSession } from '@/app/_providers/SessionContext';
import { useServices } from '@/features/opd/queries';
import { ResultDialog } from '@/features/lab/ResultDialog';
import { ImportTestsDialog, ParametersDialog, type LabServiceSetup } from '@/features/lab/CatalogDialogs';
import { OrderQueue } from '@/features/lab/OrderQueue';

type ServiceWithLab = LabServiceSetup;

export default function LabPage() {
  const theme = useTheme();
  const user = useSession();
  const canSetup = user.role === 'owner' || user.role === 'manager';
  const [tab, setTab] = useState<'queue' | 'catalogue'>('queue');
  // With the X-Ray module, radiology has its own screen; here only lab tests.
  const splitXray = user.modules.includes('xray');
  const [openCount, setOpenCount] = useState(0);
  const [openId, setOpenId] = useState<string | null>(null);
  const [editing, setEditing] = useState<ServiceWithLab | null>(null);
  const [importing, setImporting] = useState(false);

  const services = useServices(true);
  const labTests = ((services.data ?? []) as ServiceWithLab[]).filter((s) => s.category === 'lab' || (!splitXray && s.category === 'radiology'));

  const softCard = { borderRadius: '20px', border: '1px solid', borderColor: 'divider', boxShadow: `0 4px 18px ${alpha(theme.palette.common.black, 0.04)}` } as const;
  const pill = {
    minHeight: 0,
    bgcolor: alpha(theme.palette.text.primary, 0.05),
    borderRadius: 99,
    p: '4px',
    '& .MuiTabs-indicator': { height: '100%', borderRadius: 99, bgcolor: 'background.paper', boxShadow: theme.shadows[2], zIndex: 0 },
    '& .MuiTab-root': { zIndex: 1, minHeight: 0, py: 0.85, px: 2.2, borderRadius: 99, textTransform: 'none', fontWeight: 600 },
  } as const;

  return (
    <>
      <Stack spacing={2.5} sx={{ pb: 2 }}>
        <Box sx={{ display: 'flex', alignItems: { sm: 'flex-end' }, flexDirection: { xs: 'column', sm: 'row' }, gap: 2, justifyContent: 'space-between' }}>
          <Box>
            <Typography variant="body2" color="text.secondary" fontWeight={600}>
              {splitXray ? 'Laboratory' : 'Laboratory & radiology'}
            </Typography>
            <Typography variant="h4" fontWeight={900} sx={{ letterSpacing: '-0.02em', mt: 0.25 }}>
              Lab
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
              Tests ordered on tokens arrive here. Enter results, then print the report.
            </Typography>
          </Box>
          {tab === 'catalogue' && canSetup && (
            <Button variant="contained" startIcon={<LibraryAddOutlinedIcon />} onClick={() => setImporting(true)} sx={{ borderRadius: 2, fontWeight: 700 }}>
              Add common tests
            </Button>
          )}
        </Box>
        <IndentQueue kinds={splitXray ? ['lab'] : ['lab', 'radiology']} title="Ward indents (Accept adds the tests to the bill and this queue)" />

        <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ ...pill, alignSelf: 'flex-start' }}>
          <Tab value="queue" disableRipple label={`Queue${openCount ? ` (${openCount})` : ''}`} />
          <Tab value="catalogue" disableRipple label={`Test catalogue (${labTests.length})`} />
        </Tabs>

        {tab === 'queue' && (
          <OrderQueue
            category={splitXray ? 'lab' : undefined}
            onOpen={setOpenId}
            onCount={setOpenCount}
            emptyHint={labTests.length === 0 ? 'Set up tests in the Test catalogue first.' : 'Tests added to a token show up here.'}
          />
        )}

        {tab === 'catalogue' && splitXray && (
          <Alert severity="info">
            X-Ray tests are on the <Link href="/xray">X-Ray page</Link> (X-Ray tests tab).
          </Alert>
        )}
        {tab === 'catalogue' && (
          <Paper elevation={0} sx={{ p: 2.25, ...softCard }}>
            {labTests.length === 0 ? (
              <Box sx={{ py: 5, textAlign: 'center' }}>
                <Typography fontWeight={700}>No lab tests yet</Typography>
                <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                  Add common tests in one click, or add tests (type Lab / Radiology) in Doctors & OPD setup.
                </Typography>
                {canSetup && (
                  <Button variant="contained" startIcon={<LibraryAddOutlinedIcon />} onClick={() => setImporting(true)}>
                    Add common tests
                  </Button>
                )}
              </Box>
            ) : (
              <Stack spacing={1}>
                {labTests.map((s) => (
                  <Stack key={s._id} direction="row" alignItems="center" spacing={2} sx={{ p: 1.5, borderRadius: 1, border: '1px solid', borderColor: 'divider', opacity: s.isActive ? 1 : 0.5 }}>
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                      <Typography fontWeight={700} fontSize={14}>
                        {s.name}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        {s.category === 'radiology' ? 'Radiology' : 'Lab'} ·{' '}
                        {(s.reportFormat ?? (s.category === 'radiology' ? 'narrative' : 'numeric')) === 'narrative' ? 'written report' : `${s.parameters?.filter((p) => p.input !== 'heading').length ?? 0} parameter(s)`}
                        {s.specimen ? ` · ${s.specimen}` : ''}
                        {s.turnaroundHours ? ` · ${s.turnaroundHours} h` : ''}
                      </Typography>
                    </Box>
                    <Typography fontWeight={800}>{formatRs(s.price)}</Typography>
                    {canSetup && (
                      <Tooltip title="Parameters & ranges">
                        <IconButton size="small" sx={actionBtnSx} onClick={() => setEditing(s)}>
                          <TuneOutlinedIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                    )}
                  </Stack>
                ))}
              </Stack>
            )}
          </Paper>
        )}
      </Stack>

      {openId && <ResultDialog orderId={openId} onClose={() => setOpenId(null)} />}
      {editing && <ParametersDialog service={editing} onClose={() => setEditing(null)} />}
      {importing && <ImportTestsDialog onClose={() => setImporting(false)} />}
    </>
  );
}
