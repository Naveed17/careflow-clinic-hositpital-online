import { parseBody, withApi } from '@/lib/server/api';
import { commonTests, importCommonTests, importSchema } from '@/lib/server/lab';

/** CareFlow's list of common tests, for one-click import. */
export const GET = withApi({}, async () => commonTests());

export const POST = withApi({}, async (req, ctx) => importCommonTests(ctx, await parseBody(req, importSchema)));
