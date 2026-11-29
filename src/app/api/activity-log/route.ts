import { withApi } from '@/lib/server/api';
import { AuditLog } from '@/models/AuditLog';
import { User } from '@/models/User';

const isDate = (v: string | null): v is string => Boolean(v && /^\d{4}-\d{2}-\d{2}$/.test(v));

/**
 * Activity log (handover 6.16): owner / manager / accountant.
 * GET /api/activity-log?from=&to=&group=token&userId=&q=&before=<ISO date for paging>
 */
export const GET = withApi({ module: 'activity_log', roles: ['owner', 'manager', 'accountant'] }, async (req, ctx) => {
  const u = new URL(req.url).searchParams;
  const filter: Record<string, unknown> = { businessId: ctx.businessId };
  const at: Record<string, Date> = {};
  if (isDate(u.get('from'))) at.$gte = new Date(`${u.get('from')}T00:00:00+05:00`);
  if (isDate(u.get('to'))) at.$lte = new Date(`${u.get('to')}T23:59:59.999+05:00`);
  const before = u.get('before');
  if (before && !Number.isNaN(Date.parse(before))) at.$lt = new Date(before);
  if (Object.keys(at).length) filter.at = at;
  const group = u.get('group');
  if (group && /^[a-z_]+$/.test(group)) filter.action = { $regex: `^${group}\\.` };
  const userId = u.get('userId');
  if (userId && /^[a-f0-9]{24}$/.test(userId)) filter.userId = userId;
  const q = (u.get('q') ?? '').trim();
  if (q) {
    const rx = { $regex: q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
    filter.$or = [{ entityLabel: rx }, { reason: rx }, { userName: rx }];
  }
  const rows = await AuditLog.find(filter).sort({ at: -1 }).limit(100).lean();
  const users = await User.find({ businessId: ctx.businessId }).select('name role').sort({ name: 1 }).lean();
  return {
    rows,
    users: users.map((x) => ({ id: String(x._id), name: x.name, role: x.role })),
    nextBefore: rows.length === 100 ? rows[rows.length - 1].at : null,
  };
});
