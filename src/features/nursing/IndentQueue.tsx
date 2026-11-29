'use client';

import { Paper, Typography } from '@mui/material';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import { IndentRow } from './NursingTabs';
import type { IndentView } from './types';

/** Open ward indents for the lab or pharmacy counter (phase 7). Hidden when there are none. */
export function IndentQueue({ kinds, title }: { kinds: IndentView['kind'][]; title: string }) {
  const qc = useQueryClient();
  const key = ['indents', kinds.join(',')];
  const { data = [] } = useQuery({ queryKey: key, queryFn: () => api<IndentView[]>(`/api/indents?kind=${kinds.join(',')}`), refetchInterval: 60_000 });
  if (data.length === 0) return null;
  return (
    <Paper elevation={0} sx={{ p: 2.25, borderRadius: '20px', border: '1px solid', borderColor: 'warning.main' }}>
      <Typography fontWeight={800}>
        {title} ({data.length})
      </Typography>
      {data.map((ind) => (
        <IndentRow
          key={ind._id}
          ind={ind}
          showPatient
          onDone={() => {
            void qc.invalidateQueries({ queryKey: key });
            void qc.invalidateQueries({ queryKey: ['lab'] });
          }}
        />
      ))}
    </Paper>
  );
}
