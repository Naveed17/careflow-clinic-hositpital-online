import { parseBody, withApi } from '@/lib/server/api';
import { listPackages, packageSchema, savePackage } from '@/lib/server/payers';

export const GET = withApi({}, async (req, ctx) => listPackages(ctx, new URL(req.url).searchParams.get('all') === '1'));
export const POST = withApi({ module: 'panels' }, async (req, ctx) => savePackage(ctx, await parseBody(req, packageSchema)));
