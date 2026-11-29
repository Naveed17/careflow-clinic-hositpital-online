import { parseBody, withApi } from '@/lib/server/api';
import { saveService, serviceSchema } from '@/lib/server/setup';
import { Service } from '@/models/Service';

export const GET = withApi({}, async (req, ctx) => {
  const all = new URL(req.url).searchParams.get('all') === '1';
  return Service.find({ businessId: ctx.businessId, ...(all ? {} : { isActive: true }) }).sort({ category: 1, name: 1 }).lean();
});

export const POST = withApi({}, async (req, ctx) => saveService(ctx, await parseBody(req, serviceSchema)));
