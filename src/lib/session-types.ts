import type { BusinessType, ModuleKey, PermissionSet, Role } from './access';

/** What the browser knows about the logged-in user. Built on the server from the DB. */
export interface SessionUser {
  id: string;
  name: string;
  email: string;
  role: Role;
  avatar: string | null;
  business: { id: string; name: string; type: BusinessType; logo: string | null } | null;
  branch: { id: string; name: string } | null;
  modules: ModuleKey[];
  permissions: PermissionSet;
}
