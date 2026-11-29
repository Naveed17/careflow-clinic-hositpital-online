import { parseBody, withApi } from '@/lib/server/api';
import { listTemplates, saveTemplate, templateInput } from '@/lib/server/prescriptions';

export const GET = withApi({ module: 'doctor_panel' }, async (req, ctx) => listTemplates(ctx, new URL(req.url).searchParams.get('doctorId')));

export const POST = withApi({ module: 'doctor_panel' }, async (req, ctx) => saveTemplate(ctx, await parseBody(req, templateInput)));
