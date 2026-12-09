import { objectId, parseBody, withApi } from '@/lib/server/api';
import { deleteEntry, entrySchema, updateEntry } from '@/lib/server/dialysis';

export const PATCH = withApi({ module: 'ot' }, async (req, ctx, params) => updateEntry(ctx, String(objectId(params.id, 'entry')), await parseBody(req, entrySchema)));

export const DELETE = withApi({ module: 'ot' }, async (_req, ctx, params) => deleteEntry(ctx, String(objectId(params.id, 'entry'))));
