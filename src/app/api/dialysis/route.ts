import { withApi } from '@/lib/server/api';
import { dialysisDay, dialysisSetup } from '@/lib/server/dialysis';
import { pkDate } from '@/lib/tz';

/** Chairs, schedules and the day's sessions: ?date=YYYY-MM-DD */
export const GET = withApi({ module: 'ot' }, async (req, ctx) => {
  const d = new URL(req.url).searchParams.get('date');
  const date = d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : pkDate();
  const [setup, sessions] = await Promise.all([dialysisSetup(ctx), dialysisDay(ctx, date)]);
  return { date, ...setup, sessions };
});
