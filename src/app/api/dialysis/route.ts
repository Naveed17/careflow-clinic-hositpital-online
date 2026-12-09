import { parseBody, withApi } from '@/lib/server/api';
import { createEntry, entrySchema, listEntries, listQuery } from '@/lib/server/dialysis';

/** Dialysis register rows: ?q=&from=&to=&status=pending|cleared&payer=ssp|private&page= */
export const GET = withApi({ module: 'ot' }, async (req, ctx) => {
  const params = Object.fromEntries([...new URL(req.url).searchParams].filter(([, v]) => v !== ''));
  return listEntries(ctx, listQuery.parse(params));
});

export const POST = withApi({ module: 'ot' }, async (req, ctx) => createEntry(ctx, await parseBody(req, entrySchema)));
