import type { PatientView } from '@/lib/client-types';
import type { LabOrderView } from '@/features/lab/types';
import type { RoomLine } from '@/lib/ipd';

export interface BedView {
  _id: string;
  wardId: string;
  name: string;
  status: 'available' | 'occupied' | 'reserved' | 'cleaning' | 'maintenance';
  reservedFor?: { name?: string; reason?: string; at?: string };
  isActive: boolean;
  occupant: {
    admissionId: string;
    number: string;
    kind: 'ipd' | 'er';
    patient: string;
    age?: string;
    gender?: string;
    since: string;
    admittedAt: string;
    doctor: string | null;
    triage: 'red' | 'yellow' | 'green' | null;
  } | null;
}
export interface WardView {
  _id: string;
  name: string;
  rateType: 'daily' | 'hourly';
  rate: number;
  isEmergency: boolean;
  isActive: boolean;
  beds: BedView[];
}
export interface OtRoomView {
  _id: string;
  name: string;
  unit: string;
  isActive: boolean;
}
export interface BoardView {
  wards: WardView[];
  otRooms: OtRoomView[];
}

export interface AdmissionRow {
  _id: string;
  kind: 'ipd' | 'er';
  number: string;
  erNumber: string | null;
  status: 'admitted' | 'discharged';
  triage: 'red' | 'yellow' | 'green' | null;
  patient: { name: string; mrNumber: number; guardian?: string; age?: string; gender?: string; phone?: string };
  doctor: string | null;
  bed: string | null;
  admittedAt: string;
  dischargedAt: string | null;
  payer: 'cash' | 'govt_card';
  complaint: string | null;
  net: number;
  paid: number;
  balance: number;
}

export interface BillView {
  roomLines: RoomLine[];
  package: number;
  roomIncluded: number;
  patientShare: number;
  room: number;
  visits: number;
  services: number;
  medicines: number;
  procedures: number;
  other: number;
  gross: number;
  billDiscount: number;
  net: number;
  paid: number;
  balance: number;
  schemeDue: number;
  patientDue: number;
}

export interface ChargeView {
  _id: string;
  kind: 'doctor_visit' | 'service' | 'pharmacy' | 'procedure' | 'er_fee' | 'other';
  label: string;
  doctorId?: string;
  date?: string;
  price: number;
  discount: number;
  payerShare: 'patient' | 'scheme';
  packageId?: string;
  status?: 'pending' | 'processing' | 'ready';
  refunds: { _id: string; amount: number; reason: string; at: string; byName?: string }[];
  addedByName?: string;
  addedAt: string;
}

export interface AdmissionView {
  _id: string;
  kind: 'ipd' | 'er';
  admissionNumber?: number;
  erNumber?: number;
  status: 'admitted' | 'discharged';
  patientId: string;
  patientSnapshot: AdmissionRow['patient'];
  doctorId?: string;
  departmentId?: string;
  triage?: 'red' | 'yellow' | 'green';
  complaint?: string;
  diagnosis?: string;
  admittedAt: string;
  convertedToIpdAt?: string;
  stays: { _id: string; bedId: string; wardName?: string; bedName?: string; rateType: 'daily' | 'hourly'; rate: number; from: string; to?: string }[];
  payer: { type: 'cash' | 'govt_card' | 'panel'; scheme?: string; cnic?: string; region?: string; payerId?: string; coPayPercent?: number; memberNo?: string };
  package?: { packageId?: string; name?: string; price?: number; roomDays?: number };
  charges: ChargeView[];
  payments: { _id: string; kind: 'advance' | 'deposit' | 'final' | 'returned'; amount: number; method: string; receiptNumber?: number; at: string; byName?: string; note?: string }[];
  discount: { amount: number; reason?: string };
  vitals: { _id: string; at: string; bp?: string; pulse?: number; temp?: number; spo2?: number; resp?: number; sugar?: number; note?: string; byName?: string }[];
  attendant?: { name?: string; relation?: string; phone?: string };
  discharge?: {
    at?: string;
    type?: string;
    condition?: string;
    referredTo?: string;
    summary?: { diagnosis?: string; procedures?: string; treatment?: string; advice?: string; followUp?: string };
    override?: { byName?: string; reason?: string; blockers?: string[] };
    creditAmount?: number;
    gatePassNumber?: number;
    byName?: string;
  };
}

export interface OtRequestInfo {
  sourceTokenId?: string;
  doctorId?: string;
  doctorName?: string;
  urgency?: 'elective' | 'urgent' | 'emergency';
  preferredDate?: string;
  stay?: 'day_case' | 'admission';
  estimate?: number;
  notes?: string;
  at?: string;
}

export interface ProcedureView {
  _id: string;
  patientId?: string;
  surgeonId?: string;
  roomId?: string;
  roomName?: string;
  admissionId?: string;
  tokenId?: string;
  unit?: string;
  admissionLabel?: string;
  patientName?: string;
  surgeonName?: string;
  team?: { role?: string; doctorId?: string; name?: string; fee?: number }[];
  anaesthesia?: string;
  operative?: { findings?: string; procedureDone?: string; complications?: string; bloodLoss?: string; postOpPlan?: string };
  implants?: { name: string; serial?: string; lot?: string; quantity?: number; price?: number }[];
  startedAt?: string;
  endedAt?: string;
  name: string;
  /** Empty while status is 'requested'. */
  scheduledAt: string;
  durationMin: number;
  status: 'requested' | 'booked' | 'completed' | 'cancelled';
  charge: number;
  notes?: string;
  cancelReason?: string;
  request?: OtRequestInfo;
  reschedules?: { from?: string; to?: string; roomName?: string; reason?: string; byName?: string; at?: string }[];
  createdAt?: string;
}

export interface AdmissionDetailView {
  admission: AdmissionView;
  number: string;
  erNumber: string | null;
  bill: BillView;
  doctors: { _id: string; name: string; qualification?: string; pmdcNumber?: string }[];
  orders: LabOrderView[];
  procedures: ProcedureView[];
  patient: PatientView | null;
  blockers: string[];
  settings: { requireFullPaymentAtDischarge: boolean; gatePass: boolean; roomChargeRule: string };
}

export const TRIAGE_COLOR = { red: '#dc2626', yellow: '#d97706', green: '#16a34a' } as const;
