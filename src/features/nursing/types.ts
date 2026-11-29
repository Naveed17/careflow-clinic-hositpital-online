import type { Frequency, GiveStatus } from '@/lib/nursing';

export interface NursingRecordView {
  _id: string;
  type: 'io' | 'round' | 'note';
  at: string;
  direction?: 'intake' | 'output';
  route?: string;
  amountMl?: number;
  doctorName?: string;
  text?: string;
  shift?: string;
  byName?: string;
}

export interface SlotView {
  at: string;
  state: 'done' | 'held' | 'due' | 'overdue' | 'upcoming';
  status?: GiveStatus;
}

export interface MedicationView {
  _id: string;
  drug: string;
  dose: string;
  route: string;
  frequency: Frequency;
  startAt: string;
  stopAt?: string;
  status: 'active' | 'stopped';
  note?: string;
  orderedByName?: string;
  stoppedByName?: string;
  administrations: { _id: string; at: string; slotAt?: string; status: GiveStatus; note?: string; byName?: string }[];
  today: SlotView[];
}

export interface IndentView {
  _id: string;
  admissionId: string;
  admissionLabel?: string;
  patientName?: string;
  bed?: string;
  kind: 'lab' | 'radiology' | 'pharmacy';
  items: { name: string; quantity?: number; serviceId?: string }[];
  urgent: boolean;
  note?: string;
  status: 'requested' | 'fulfilled' | 'cancelled';
  requestedByName?: string;
  doneByName?: string;
  doneAt?: string;
  reference?: string;
  cancelReason?: string;
  createdAt: string;
}

export interface DischargeMedicineView {
  drug: string;
  dose?: string;
  frequency?: string;
  duration?: string;
  instructions?: string;
  urdu?: string;
}

export interface NursingView {
  records: NursingRecordView[];
  io: { today: { intake: number; output: number; balance: number }; date: string };
  medications: MedicationView[];
  indents: IndentView[];
  dischargeMedicines: DischargeMedicineView[];
  wardMedsCheck?: { at?: string; byName?: string; note?: string };
}

export interface BoardRow {
  _id: string;
  label: string;
  kind: 'ipd' | 'er';
  triage?: string;
  patient: string;
  ageSex: string;
  ward?: string;
  bed?: string;
  lastVitals: { at: string; bp?: string; pulse?: number; temp?: number; spo2?: number } | null;
  activeMeds: number;
  dueNow: string[];
  overdue: string[];
  openIndents: number;
  io: { intake: number; output: number; balance: number };
}

export const INDENT_KIND_LABEL: Record<IndentView['kind'], string> = { lab: 'Lab', radiology: 'X-ray / scan', pharmacy: 'Pharmacy' };
