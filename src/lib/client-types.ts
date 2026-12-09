/** JSON shapes the screens receive from the API (ids and dates as strings). */
import type { ChargeKind, FeeType, LineStatus, TokenStatus, TokenTotals, TokenType } from './opd';

export interface PatientView {
  _id: string;
  mrNumber: number;
  name: string;
  guardianRelation?: 'S/O' | 'D/O' | 'W/O' | 'B/O';
  guardianName?: string;
  gender?: 'male' | 'female' | 'other';
  age?: number;
  ageUnit?: 'years' | 'months' | 'days';
  dob?: string;
  phone?: string;
  whatsapp?: string;
  cnic?: string;
  address?: string;
  city?: string;
  bloodGroup?: string;
  medical?: { allergies?: string; chronicConditions?: string };
  emergencyContact?: { name?: string; phone?: string };
  credit?: { currentBalance: number };
  notes?: string;
  createdAt: string;
}

export interface DepartmentView {
  _id: string;
  name: string;
  govtCard: { enabled: boolean; regions: string[] };
  isActive: boolean;
}

export interface DoctorView {
  _id: string;
  name: string;
  departmentId?: string;
  specialization?: string;
  qualification?: string;
  pmdcNumber?: string;
  phone?: string;
  room?: string;
  consultationFee: number;
  isOwner: boolean;
  /** Share partner only (X-Ray operator etc.): not an OPD / IPD doctor. */
  shareOnly?: boolean;
  /** Share partner's department. Empty = X-Ray (older records). */
  shareDept?: 'xray' | 'lab';
  avatar?: string;
  schedule: { dayOfWeek: number; startTime: string; endTime: string }[];
  commission?: Partial<Record<'opd' | 'ipd_visit' | 'diagnostics' | 'ot' | 'referral', { type: 'percent' | 'fixed'; value: number }>>;
  /** Tests the doctor performs himself and his share on each. */
  testShares?: { serviceId: string; type: 'percent' | 'fixed'; value: number }[];
  userId?: string;
  isActive: boolean;
}

export interface ServiceView {
  _id: string;
  name: string;
  shortName?: string;
  category: 'lab' | 'radiology' | 'procedure' | 'other';
  departmentId?: string;
  price: number;
  earningDoctorId?: string;
  /** This test's own share for the performer; empty = their Diagnostics rate. */
  share?: { type?: 'percent' | 'fixed'; value?: number } | null;
  isActive: boolean;
}

export interface RefundView {
  _id: string;
  amount: number;
  method: string;
  reason: string;
  at: string;
  byName?: string;
}

export interface ChargeLineView {
  _id: string;
  kind: ChargeKind;
  label: string;
  serviceId?: string;
  doctorId?: string;
  feeType?: FeeType;
  price: number;
  discount: number;
  net: number;
  refundable: number;
  payerShare: 'patient' | 'scheme';
  status?: LineStatus;
  refunds: RefundView[];
}

export interface TokenView {
  _id: string;
  date: string;
  tokenNumber: number;
  treatmentNumber: number;
  type: TokenType;
  status: TokenStatus;
  patientId: string;
  patientSnapshot: { name: string; mrNumber: number; guardian?: string; age?: string; gender?: string; phone?: string };
  doctorId?: string;
  doctor: { id: string; name: string; room: string | null; avatar: string | null } | null;
  /** Test Only token: the doctor who ordered the tests. */
  orderedBy?: { id: string; name: string } | null;
  departmentId?: string;
  departmentName: string | null;
  payer: { type: 'cash' | 'govt_card'; scheme?: string; region?: string; cnic?: string };
  referredBy?: string;
  reason?: string;
  notes?: string;
  vitals?: { bp?: string; pulse?: number; temp?: number; weight?: number; height?: number; spo2?: number; sugar?: number };
  charges: ChargeLineView[];
  payments: { _id: string; amount: number; method: string; at: string; byName?: string }[];
  times: { calledAt?: string; startedAt?: string; completedAt?: string };
  cancel?: { at?: string; reason?: string };
  totals: TokenTotals;
  createdAt: string;
}

export interface BusinessSettingsView {
  name: string;
  type: 'hospital' | 'clinic' | 'medical_store';
  address: string;
  phone: string;
  logo: string | null;
  settings: {
    receiptHeader?: string;
    receiptFooter?: string;
    printerWidth?: '58mm' | '80mm';
    printPrimaryColor?: string;
    printSecondaryColor?: string;
    appPrimaryColor?: string;
    appSecondaryColor?: string;
    showCashierOnReceipt?: boolean;
    showCustomerOnReceipt?: boolean;
    expiryAlertDays?: number;
    lowStockThreshold?: number;
    prescriptionHeader?: string;
    consentText?: string;
    requirePatientPhone?: boolean;
    mrNumberStart?: number;
    treatmentNumberStart?: number;
    tokenNumbering?: 'hospital' | 'department' | 'doctor';
    simplifiedBilling?: boolean;
    manualPrescription?: boolean;
    requireCashShift?: boolean;
    govtCardOpd?: boolean;
    govtCardIpd?: boolean;
    roomChargeRule?: 'per24h' | 'calendar';
    erFee?: number;
    bedAfterDischarge?: 'available' | 'cleaning';
    gatePass?: boolean;
    requireFullPaymentAtDischarge?: boolean;
    maxIpdVisitsPerDoctorPerDay?: number;
    govtCardSchemeName?: string;
    disabledModules?: string[];
    enableTestSlip?: boolean;
    enableMedicineReceipt?: boolean;
    commissionDiscountMode?: 'hospital_first' | 'proportional';
    commissionPayableOn?: 'billing' | 'realisation';
    payoutCycle?: 'monthly' | 'weekly' | 'on_demand';
    labSignatories?: { name: string; title?: string }[];
    lateGraceMinutes?: number;
    latesPerDayCut?: number;
  };
}
