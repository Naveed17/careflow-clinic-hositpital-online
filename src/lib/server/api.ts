import 'server-only';
import mongoose from 'mongoose';
import { ZodError, type ZodType } from 'zod';
import { resolveSession, type ResolvedSession } from './session';
import { hasPermission, type ActionPermission, type ModuleKey, type Role } from '@/lib/access';
import type { BusinessDoc } from '@/models/Business';

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

/**
 * Who is calling, always taken from the session — never from the request body
 * (handover 3.1).
 */
export interface ApiContext {
  businessId: mongoose.Types.ObjectId;
  branchId: mongoose.Types.ObjectId;
  business: BusinessDoc;
  user: { id: mongoose.Types.ObjectId; name: string; role: Role };
  session: ResolvedSession;
  /** Throws 403 unless the user has this action permission. */
  require: (permission: ActionPermission) => void;
}

interface ApiOptions {
  /** User must have this module (handover 3.2 layer 1). */
  module?: ModuleKey;
  /** User must have this action permission (layer 3), checked before the handler runs. */
  permission?: ActionPermission;
  /** Only these roles. */
  roles?: Role[];
}

type RouteParams = { params: Promise<Record<string, string>> };
type Handler = (req: Request, ctx: ApiContext, params: Record<string, string>) => Promise<Response | unknown>;

/**
 * Wraps a tenant route handler: checks login, module, permission and role,
 * turns thrown errors into JSON. Returning a plain object sends it as JSON.
 */
export function withApi(options: ApiOptions, handler: Handler) {
  return async (req: Request, route: RouteParams): Promise<Response> => {
    try {
      const session = await resolveSession();
      if (!session) throw new ApiError(401, 'Please log in again.');
      if (!session.business || !session.branch) throw new ApiError(403, 'This account has no hospital or store.');
      if (options.module && !session.modules.includes(options.module)) {
        throw new ApiError(403, 'You do not have access to this section.');
      }
      if (options.roles && !options.roles.includes(session.user.role)) {
        throw new ApiError(403, 'Your role cannot do this.');
      }
      const subject = {
        role: session.user.role,
        permissions: session.sessionUser.permissions,
      };
      const require = (permission: ActionPermission) => {
        if (!hasPermission(subject, permission)) {
          throw new ApiError(403, 'You do not have permission for this action.');
        }
      };
      if (options.permission) require(options.permission);

      const ctx: ApiContext = {
        businessId: session.business._id,
        branchId: session.branch._id,
        business: session.business,
        user: { id: session.user.id, name: session.user.name, role: session.user.role },
        session,
        require,
      };
      const params = route?.params ? await route.params : {};
      const result = await handler(req, ctx, params);
      return result instanceof Response ? result : Response.json(result ?? { ok: true });
    } catch (err) {
      return errorResponse(err);
    }
  };
}

export function errorResponse(err: unknown): Response {
  if (err instanceof ApiError) return Response.json({ error: err.message }, { status: err.status });
  if (err instanceof ZodError) {
    const first = err.issues[0];
    const field = first?.path.join('.') || 'input';
    return Response.json({ error: `${field}: ${first?.message ?? 'invalid'}`, issues: err.issues }, { status: 400 });
  }
  if (err instanceof mongoose.Error.ValidationError) {
    return Response.json({ error: Object.values(err.errors)[0]?.message ?? 'Invalid data' }, { status: 400 });
  }
  // Atlas unreachable (no internet, or this computer's IP not in Atlas Network Access).
  const name = (err as { name?: string } | null)?.name ?? '';
  if (/MongooseServerSelectionError|MongoServerSelectionError|MongoNetworkError|MongoNetworkTimeoutError/.test(name)) {
    console.error('[api] database unreachable:', (err as Error).message);
    return Response.json(
      { error: "Can't reach the database. Check the internet; on MongoDB Atlas, add this computer's IP under Network Access." },
      { status: 503 },
    );
  }
  console.error('[api]', err);
  return Response.json({ error: 'Something went wrong. Please try again.' }, { status: 500 });
}

/** Parse and validate a JSON body. */
export async function parseBody<T>(req: Request, schema: ZodType<T>): Promise<T> {
  let json: unknown;
  try {
    json = await req.json();
  } catch {
    throw new ApiError(400, 'Request body must be JSON.');
  }
  return schema.parse(json);
}

export function objectId(value: string | undefined | null, label = 'id'): mongoose.Types.ObjectId {
  if (!value || !mongoose.isValidObjectId(value)) throw new ApiError(400, `Invalid ${label}.`);
  return new mongoose.Types.ObjectId(value);
}
