'use client';

import AddOutlinedIcon from '@mui/icons-material/AddOutlined';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import ConfirmationNumberOutlinedIcon from '@mui/icons-material/ConfirmationNumberOutlined';
import { Button, Chip, IconButton, Stack, Tooltip, Typography } from '@mui/material';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import {
  SearchField,
  TableBody,
  TableCell,
  TableHead,
  TablePageShell,
  TableRow,
  actionBtnSx,
  tableSx,
} from '@/components/TableUI';
import { TableRowsSkeleton } from '@/components/LoadingUI';
import { useDebounce } from '@/hooks/useDebounce';
import { api } from '@/lib/api-client';
import type { PatientView } from '@/lib/client-types';
import { ageLabel } from '@/lib/opd';
import { formatRs } from '@/lib/money';
import { PatientDialog } from '@/features/patients/PatientDialog';
import { useSession } from '@/app/_providers/SessionContext';

export default function PatientsPage() {
  const router = useRouter();
  const user = useSession();
  const isStore = user.business?.type === 'medical_store';
  const word = isStore ? 'Customer' : 'Patient';
  const [search, setSearch] = useState('');
  const q = useDebounce(search, 300);
  const [editing, setEditing] = useState<PatientView | null>(null);
  const [adding, setAdding] = useState(false);

  const { data = [], isLoading, isFetching, isError } = useQuery({
    queryKey: ['patients', q],
    queryFn: () => api<PatientView[]>(`/api/patients?q=${encodeURIComponent(q)}&limit=50`),
  });

  return (
    <>
      <TablePageShell
        title={`${word}s`}
        subtitle={`Search by MR number, phone, CNIC or name. One phone shows the whole family.`}
        fetching={isFetching && !isLoading}
        action={
          <Button variant="contained" startIcon={<AddOutlinedIcon />} onClick={() => setAdding(true)} sx={{ borderRadius: 2, fontWeight: 700 }}>
            Add {word.toLowerCase()}
          </Button>
        }
        toolbar={<SearchField value={search} onChange={setSearch} placeholder="MR, phone, CNIC or name…" sx={{ width: { xs: '100%', sm: 360 } }} />}
        error={isError ? <Typography color="error" sx={{ px: 3, pt: 2 }}>Could not load {word.toLowerCase()}s.</Typography> : null}
      >
        <TableHead sx={tableSx.head}>
          <TableRow>
            <TableCell>MR #</TableCell>
            <TableCell>Name</TableCell>
            <TableCell>Age / Gender</TableCell>
            <TableCell>Phone</TableCell>
            <TableCell>CNIC</TableCell>
            <TableCell align="right">Khata</TableCell>
            <TableCell align="right">Actions</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {isLoading ? (
            <TableRowsSkeleton cols={7} />
          ) : data.length === 0 ? (
            <TableRow>
              <TableCell colSpan={7} align="center" sx={{ py: 6, color: 'text.secondary' }}>
                {q ? 'No match. Add a new one.' : `No ${word.toLowerCase()}s yet.`}
              </TableCell>
            </TableRow>
          ) : (
            data.map((p) => (
              <TableRow key={p._id} hover sx={{ ...tableSx.row, cursor: 'pointer' }} onClick={() => router.push(`/patients/${p._id}`)}>
                <TableCell sx={{ fontWeight: 800 }}>{p.mrNumber}</TableCell>
                <TableCell>
                  <Typography fontWeight={700} fontSize={14}>
                    {p.name}
                  </Typography>
                  {p.guardianName && (
                    <Typography variant="caption" color="text.secondary">
                      {p.guardianRelation} {p.guardianName}
                    </Typography>
                  )}
                </TableCell>
                <TableCell>
                  {[ageLabel(p), p.gender ? p.gender[0].toUpperCase() : ''].filter(Boolean).join(' · ') || '—'}
                </TableCell>
                <TableCell>{p.phone || '—'}</TableCell>
                <TableCell>{p.cnic || '—'}</TableCell>
                <TableCell align="right">
                  {(p.credit?.currentBalance ?? 0) > 0 ? (
                    <Chip size="small" color="warning" label={formatRs(p.credit!.currentBalance)} sx={{ fontWeight: 700 }} />
                  ) : (
                    '—'
                  )}
                </TableCell>
                <TableCell align="right" onClick={(e) => e.stopPropagation()}>
                  <Stack direction="row" spacing={0.75} justifyContent="flex-end">
                    {!isStore && user.modules.includes('tokens') && (
                      <Tooltip title="Issue token">
                        <IconButton size="small" sx={actionBtnSx} onClick={() => router.push(`/tokens?patient=${p._id}`)}>
                          <ConfirmationNumberOutlinedIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                    )}
                    <Tooltip title="Edit">
                      <IconButton size="small" sx={actionBtnSx} onClick={() => setEditing(p)}>
                        <EditOutlinedIcon fontSize="small" />
                      </IconButton>
                    </Tooltip>
                  </Stack>
                </TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </TablePageShell>

      {(adding || editing) && (
        <PatientDialog
          open
          patient={editing}
          onClose={() => {
            setAdding(false);
            setEditing(null);
          }}
          onSaved={(p) => {
            setAdding(false);
            setEditing(null);
            if (adding) router.push(`/patients/${p._id}`);
          }}
        />
      )}
    </>
  );
}
