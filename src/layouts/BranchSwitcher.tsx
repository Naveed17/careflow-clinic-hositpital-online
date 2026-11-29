'use client';

import StorefrontOutlinedIcon from '@mui/icons-material/StorefrontOutlined';
import { Chip, Menu, MenuItem, Tooltip } from '@mui/material';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useSession } from '@/app/_providers/SessionContext';
import { showAppToast } from '@/components/AppToast';
import { TRUSTED_ROLES } from '@/lib/access';
import { api, errorMessage } from '@/lib/api-client';

/** Branch chip in the top bar. Owner / manager with more than one branch can switch (handover 2). */
export function BranchSwitcher() {
  const user = useSession();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const canSwitch = TRUSTED_ROLES.includes(user.role);
  const { data = [] } = useQuery({
    queryKey: ['branches', false],
    queryFn: () => api<{ _id: string; name: string }[]>('/api/branches'),
    enabled: canSwitch,
    staleTime: 300_000,
  });
  if (!user.branch) return null;
  const many = canSwitch && data.length > 1;
  const pick = async (id: string) => {
    setAnchor(null);
    if (id === user.branch?.id) return;
    try {
      await api('/api/branches/switch', { body: { branchId: id } });
      // Everything on screen belongs to the old branch: reload fully.
      window.location.reload();
    } catch (err) {
      showAppToast({ type: 'error', message: errorMessage(err) });
    }
  };
  return (
    <>
      <Tooltip title={many ? 'Switch branch' : (user.business?.name ?? '')}>
        <Chip
          icon={<StorefrontOutlinedIcon sx={{ fontSize: 16 }} />}
          label={user.branch.name}
          size="small"
          variant="outlined"
          onClick={many ? (e) => setAnchor(e.currentTarget) : undefined}
          sx={{ display: { xs: 'none', lg: 'flex' }, fontWeight: 600, fontSize: 12, height: 26, borderRadius: 99 }}
        />
      </Tooltip>
      <Menu anchorEl={anchor} open={Boolean(anchor)} onClose={() => setAnchor(null)}>
        {data.map((b) => (
          <MenuItem key={b._id} selected={b._id === user.branch?.id} onClick={() => void pick(b._id)}>
            {b.name}
          </MenuItem>
        ))}
      </Menu>
    </>
  );
}
