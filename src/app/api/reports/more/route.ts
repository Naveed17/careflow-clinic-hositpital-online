import { ApiError, withApi } from '@/lib/server/api';
import { labTatReport } from '@/lib/server/lab';
import { branchesReport, censusReport, commissionReport, creditReport, inventoryReport, patientsReport, profitReport, rangeOf, staffReport } from '@/lib/server/reports';

/** GET ?report=profit|patients|inventory|credit|commission|staff&from=&to= (handover 6.15). */
export const GET = withApi({ module: 'reports', permission: 'canViewReports' }, async (req, ctx) => {
  const u = new URL(req.url).searchParams;
  const r = rangeOf(u);
  switch (u.get('report')) {
    case 'profit':
      return profitReport(ctx, r);
    case 'patients':
      return patientsReport(ctx, r);
    case 'inventory':
      return inventoryReport(ctx);
    case 'credit':
      return creditReport(ctx);
    case 'commission':
      return commissionReport(ctx, r);
    case 'census':
      return censusReport(ctx, r);
    case 'branches':
      return branchesReport(ctx, r);
    case 'lab':
      return labTatReport(ctx, r.from, r.to);
    case 'staff':
      return staffReport(ctx, r);
    default:
      throw new ApiError(400, 'Unknown report.');
  }
});
