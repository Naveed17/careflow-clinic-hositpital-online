'use client';

import { Box, Stack, Tab, Tabs, Typography } from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import { useState } from 'react';
import { AdvancesTab, AttendanceTab, LeaveTab, PayrollTab, RosterTab, StaffListTab } from '@/features/staff/StaffTabs';

type TabKey = 'staff' | 'attendance' | 'roster' | 'leave' | 'advances' | 'payroll';

export default function StaffPage() {
  const theme = useTheme();
  const [tab, setTab] = useState<TabKey>('staff');
  return (
    <Stack spacing={2.5} sx={{ pb: 2 }}>
      <Box sx={{ display: 'flex', alignItems: { sm: 'flex-end' }, flexDirection: { xs: 'column', sm: 'row' }, gap: 2, justifyContent: 'space-between' }}>
        <Box>
          <Typography variant="body2" color="text.secondary" fontWeight={600}>
            Records, duty and salaries
          </Typography>
          <Typography variant="h4" fontWeight={900} sx={{ letterSpacing: '-0.02em', mt: 0.25 }}>
            Staff & HR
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
          <Tab value="staff" disableRipple label="Staff" />
          <Tab value="attendance" disableRipple label="Attendance" />
          <Tab value="roster" disableRipple label="Duty roster" />
          <Tab value="leave" disableRipple label="Leave" />
          <Tab value="advances" disableRipple label="Advances" />
          <Tab value="payroll" disableRipple label="Payroll" />
        </Tabs>
      </Box>
      {tab === 'staff' && <StaffListTab />}
      {tab === 'attendance' && <AttendanceTab />}
      {tab === 'roster' && <RosterTab />}
      {tab === 'leave' && <LeaveTab />}
      {tab === 'advances' && <AdvancesTab />}
      {tab === 'payroll' && <PayrollTab />}
    </Stack>
  );
}
