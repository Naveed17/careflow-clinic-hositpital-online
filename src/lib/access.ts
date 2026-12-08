/**
 * Business types, roles, modules and action permissions.
 * Rules come from CAREFLOW_HANDOVER.md sections 3.2, 3.3 and 4.
 * This file is shared by the server (API checks) and the client (sidebar).
 */

export const BUSINESS_TYPES = ['hospital', 'clinic', 'medical_store'] as const;
export type BusinessType = (typeof BUSINESS_TYPES)[number];

export const BUSINESS_TYPE_LABEL: Record<BusinessType, string> = {
  hospital: 'Hospital',
  clinic: 'Clinic',
  medical_store: 'Medical Store',
};

export const ROLES = [
  'super_admin',
  'owner',
  'manager',
  'accountant',
  'doctor',
  'nurse',
  'receptionist',
  'lab_tech',
  'pharmacist',
  'cashier',
  // Phase 10
  'medical_officer',
  'procedure_coordinator',
  'radiology_tech',
] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABEL: Record<Role, string> = {
  super_admin: 'Super Admin',
  owner: 'Owner',
  manager: 'Manager',
  accountant: 'Accountant',
  doctor: 'Doctor',
  nurse: 'Nurse',
  receptionist: 'Receptionist',
  lab_tech: 'Lab Technician',
  pharmacist: 'Pharmacist',
  cashier: 'Cashier',
  medical_officer: 'Medical Officer (MO)',
  procedure_coordinator: 'OT / Cath / Dialysis Coordinator',
  radiology_tech: 'Radiology Technician',
};

/** Roles an owner can give staff, per business type (handover 4.2). */
export const ROLES_BY_TYPE: Record<BusinessType, Role[]> = {
  hospital: ['owner', 'manager', 'accountant', 'doctor', 'medical_officer', 'nurse', 'receptionist', 'lab_tech', 'radiology_tech', 'pharmacist', 'procedure_coordinator'],
  clinic: ['owner', 'accountant', 'doctor', 'medical_officer', 'nurse', 'receptionist', 'lab_tech', 'radiology_tech', 'pharmacist'],
  medical_store: ['owner', 'manager', 'accountant', 'cashier', 'pharmacist'],
};

export const MODULES = [
  'dashboard',
  'patients',
  'tokens', // OPD tokens + waiting room + TV display
  'appointments', // taken from CareFlow (LocalPro had none)
  'doctor_panel',
  'billing',
  'lab',
  'xray', // X-Ray department: own queue, tests, tokens and share
  'pharmacy',
  'admissions',
  'emergency',
  'bed_board',
  'ot',
  'doctor_payouts',
  'doctors', // doctor profiles + weekly schedule (CareFlow)
  'cash_shifts',
  'staff',
  'expenses',
  'supplier_log',
  'reports',
  'activity_log',
  'chat', // staff chat (CareFlow)
  'settings',
  'panels', // phase 5: payers, packages, claims
] as const;
export type ModuleKey = (typeof MODULES)[number];

export const MODULE_LABEL: Record<ModuleKey, string> = {
  dashboard: 'Dashboard',
  patients: 'Patients',
  tokens: 'OPD Tokens',
  appointments: 'Appointments',
  doctor_panel: 'Doctor Panel',
  billing: 'Billing',
  lab: 'Lab',
  xray: 'X-Ray',
  pharmacy: 'Pharmacy',
  admissions: 'Admissions',
  emergency: 'Emergency',
  bed_board: 'Bed Board',
  ot: 'Operation Theatre',
  doctor_payouts: 'Doctor Payouts',
  doctors: 'OPD Setup (doctors, departments, tests)',
  cash_shifts: 'Cash Shifts',
  staff: 'Staff',
  expenses: 'Expenses',
  supplier_log: 'Supplier Log',
  reports: 'Reports',
  activity_log: 'Activity Log',
  chat: 'Chat',
  settings: 'Settings',
  panels: 'Panels & Claims',
};

export const PERMISSION_LABEL: Record<ActionPermission, string> = {
  canVoidSale: 'Void a sale',
  canApplyDiscount: 'Give discounts',
  canRefund: 'Give refunds',
  canCancelToken: 'Cancel tokens',
  canViewReports: 'See reports and money totals',
  canManageStaff: 'Manage users and staff',
  canViewCostPrice: 'See cost / purchase price',
  canStockAdjust: 'Adjust stock, delete products',
  canWriteOffDamage: 'Write off damaged / expired stock',
  canDelete: 'Delete records (with a reason)',
};

/** Screens a role gets by default in this business type (what "role defaults" means in the UI). */
export function roleDefaultModules(role: Role, type: BusinessType): ModuleKey[] {
  const def = ROLE_DEFAULT_MODULES[role];
  return MODULES_BY_TYPE[type].filter((m) => def === 'all' || def.includes(m));
}

/** Which modules each business type has at all (handover 4.1 + CareFlow extras). */
export const MODULES_BY_TYPE: Record<BusinessType, ModuleKey[]> = {
  hospital: [...MODULES],
  clinic: [
    'dashboard', 'patients', 'tokens', 'appointments', 'doctor_panel', 'billing', 'lab', 'xray', 'pharmacy',
    'doctors', 'cash_shifts', 'staff', 'expenses', 'supplier_log', 'reports', 'activity_log', 'chat',
    'settings', 'panels',
  ],
  medical_store: [
    'dashboard', 'patients', 'pharmacy', 'cash_shifts', 'staff', 'expenses', 'reports',
    'activity_log', 'chat', 'settings',
  ],
};

/** Default screens per role (handover 4.3). Owner edits these per user. */
export const ROLE_DEFAULT_MODULES: Record<Role, ModuleKey[] | 'all'> = {
  super_admin: 'all',
  owner: 'all',
  manager: [
    'dashboard', 'patients', 'pharmacy', 'staff', 'reports', 'expenses', 'tokens', 'appointments',
    'admissions', 'emergency', 'bed_board', 'ot', 'lab', 'xray', 'billing', 'doctors', 'cash_shifts',
    'activity_log', 'chat', 'panels',
  ],
  doctor: ['dashboard', 'tokens', 'appointments', 'doctor_panel', 'patients', 'lab', 'xray', 'admissions', 'emergency', 'chat'],
  receptionist: [
    'dashboard', 'patients', 'tokens', 'appointments', 'billing', 'admissions', 'emergency',
    'bed_board', 'cash_shifts', 'chat',
  ],
  nurse: ['dashboard', 'patients', 'tokens', 'admissions', 'emergency', 'bed_board', 'chat'],
  lab_tech: ['dashboard', 'lab', 'chat'],
  pharmacist: ['dashboard', 'pharmacy', 'billing', 'cash_shifts', 'chat'],
  accountant: [
    'dashboard', 'billing', 'reports', 'expenses', 'supplier_log', 'cash_shifts', 'doctor_payouts',
    'activity_log', 'chat', 'panels',
  ],
  cashier: ['dashboard', 'billing', 'pharmacy', 'patients', 'cash_shifts', 'chat'],
  medical_officer: ['dashboard', 'patients', 'tokens', 'appointments', 'doctor_panel', 'lab', 'xray', 'admissions', 'emergency', 'bed_board', 'ot', 'chat'],
  procedure_coordinator: ['dashboard', 'patients', 'ot', 'admissions', 'bed_board', 'chat'],
  // X-Ray queue, X-Ray tests and own share only: tokens are issued at reception.
  radiology_tech: ['dashboard', 'xray', 'chat'],
};

/** Fine-grained actions. Checked on the server for every API call that does them. */
export const ACTION_PERMISSIONS = [
  'canVoidSale',
  'canApplyDiscount',
  'canRefund',
  'canCancelToken',
  'canViewReports',
  'canManageStaff',
  'canViewCostPrice',
  'canStockAdjust',
  'canWriteOffDamage',
  'canDelete',
] as const;
export type ActionPermission = (typeof ACTION_PERMISSIONS)[number];

export interface PermissionSet {
  canVoidSale: boolean;
  canApplyDiscount: boolean;
  canRefund: boolean;
  canCancelToken: boolean;
  canViewReports: boolean;
  canManageStaff: boolean;
  canViewCostPrice: boolean;
  canStockAdjust: boolean;
  canWriteOffDamage: boolean;
  /** Delete records (expenses, products, …). Always with a reason, always logged. */
  canDelete: boolean;
  /** 0–100. Max discount this user may give; above it the server refuses. */
  maxDiscountPercent: number;
  /** Largest single refund in Rs; 0 = no limit (phase 10). */
  maxRefundAmount: number;
}

/** Trusted roles pass every action permission (handover 3.2). */
export const TRUSTED_ROLES: Role[] = ['super_admin', 'owner', 'manager'];

const NONE: PermissionSet = {
  canVoidSale: false,
  canApplyDiscount: false,
  canRefund: false,
  canCancelToken: false,
  canViewReports: false,
  canManageStaff: false,
  canViewCostPrice: false,
  canStockAdjust: false,
  canWriteOffDamage: false,
  canDelete: false,
  maxDiscountPercent: 0,
  maxRefundAmount: 0,
};

/** Conservative defaults: only owner/manager/pharmacist see cost price or adjust stock. */
export function defaultPermissions(role: Role): PermissionSet {
  if (TRUSTED_ROLES.includes(role)) {
    return {
      canVoidSale: true, canApplyDiscount: true, canRefund: true, canCancelToken: true,
      canViewReports: true, canManageStaff: true, canViewCostPrice: true, canStockAdjust: true,
      canWriteOffDamage: true, canDelete: true, maxDiscountPercent: 100, maxRefundAmount: 0,
    };
  }
  switch (role) {
    case 'pharmacist':
      return { ...NONE, canApplyDiscount: true, canViewCostPrice: true, canStockAdjust: true, canWriteOffDamage: true, maxDiscountPercent: 10 };
    case 'receptionist':
      return { ...NONE, canApplyDiscount: true, canRefund: true, canCancelToken: true, maxDiscountPercent: 50, maxRefundAmount: 5000 };
    case 'cashier':
      return { ...NONE, canApplyDiscount: true, maxDiscountPercent: 10 };
    case 'accountant':
      return { ...NONE, canViewReports: true };
    default:
      return { ...NONE };
  }
}

export interface AccessSubject {
  role: Role;
  /** Per-user override. Empty or missing = role defaults. */
  moduleAccess?: ModuleKey[] | null;
  /** Stored overrides; unset fields (null/undefined) fall back to role defaults. */
  permissions?: { [K in keyof PermissionSet]?: PermissionSet[K] | null } | null;
}

export interface AccessBusiness {
  type: BusinessType;
  settings?: {
    disabledModules?: ModuleKey[];
    simplifiedBilling?: boolean;
    manualPrescription?: boolean;
  } | null;
}

/** Modules the user can open: role/user list ∩ business type − switched-off modules. */
export function effectiveModules(user: AccessSubject, business: AccessBusiness): ModuleKey[] {
  const typeModules = MODULES_BY_TYPE[business.type];
  const roleDefault = ROLE_DEFAULT_MODULES[user.role];
  const wanted: readonly ModuleKey[] =
    user.role === 'owner' || user.role === 'super_admin' || roleDefault === 'all'
      ? typeModules
      : user.moduleAccess && user.moduleAccess.length > 0
        ? user.moduleAccess
        : roleDefault;

  const off = new Set<ModuleKey>(business.settings?.disabledModules ?? []);
  // Simplified billing (default on): money is taken on the token, no separate billing queue.
  if (business.settings?.simplifiedBilling !== false) off.add('billing');
  // Manual prescription (default on): doctors write on paper, Doctor Panel hidden.
  if (business.settings?.manualPrescription !== false) off.add('doctor_panel');
  // Dashboard and settings can't be switched off.
  off.delete('dashboard');
  off.delete('settings');

  const out = typeModules.filter((m) => wanted.includes(m) && !off.has(m));
  // X-Ray switched off (or not in this plan): X-Ray staff work from the Lab screen, where radiology then shows.
  const xrayOff = !typeModules.includes('xray') || off.has('xray');
  if (xrayOff && wanted.includes('xray') && typeModules.includes('lab') && !off.has('lab') && !out.includes('lab')) out.push('lab');
  return out;
}

export function effectivePermissions(user: AccessSubject): PermissionSet {
  const base = defaultPermissions(user.role);
  if (TRUSTED_ROLES.includes(user.role) || !user.permissions) return base;
  const out: PermissionSet = { ...base };
  for (const key of ACTION_PERMISSIONS) {
    const v = user.permissions[key];
    if (typeof v === 'boolean') out[key] = v;
  }
  const max = user.permissions.maxDiscountPercent;
  if (typeof max === 'number' && Number.isFinite(max)) out.maxDiscountPercent = Math.min(100, Math.max(0, max));
  const refundMax = user.permissions.maxRefundAmount;
  if (typeof refundMax === 'number' && Number.isFinite(refundMax)) out.maxRefundAmount = Math.max(0, Math.round(refundMax));
  return out;
}

export function hasPermission(user: AccessSubject, permission: ActionPermission): boolean {
  return effectivePermissions(user)[permission] === true;
}
