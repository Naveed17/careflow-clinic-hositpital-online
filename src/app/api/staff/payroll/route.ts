import { withApi } from '@/lib/server/api';
import { payrollFor } from '@/lib/server/staff';
import { pkDate } from '@/lib/tz';

/** GET ?month=YYYY-MM; POST ?month= rebuilds the drafts from attendance, leave and advances. */
export const GET = withApi({ module: 'staff' }, async (req, ctx) => payrollFor(ctx, new URL(req.url).searchParams.get('month') || pkDate().slice(0, 7), false));
export const POST = withApi({ module: 'staff' }, async (req, ctx) => payrollFor(ctx, new URL(req.url).searchParams.get('month') || pkDate().slice(0, 7), true));
