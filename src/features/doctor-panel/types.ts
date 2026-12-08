import type { PatientView, TokenView } from '@/lib/client-types';
import type { LabOrderView } from '@/features/lab/types';
import type { ProcedureView } from '@/features/ipd/types';

export interface MedicineForm {
  name: string;
  dosage: string;
  duration: string;
  instructions: string;
  urdu: string;
}

export interface VitalsForm {
  bp: string;
  pulse: string;
  temp: string;
  weight: string;
  height: string;
  spo2: string;
  sugar: string;
}

export interface RxForm {
  vitals: VitalsForm;
  complaint: string;
  diagnosis: string;
  notes: string;
  advice: string;
  medicines: MedicineForm[];
  testIds: string[];
  followUpDate: string;
  referral: string;
}

export interface SavedPrescription {
  _id: string;
  tokenId: string;
  vitals?: Partial<Record<keyof VitalsForm, string | number>>;
  complaint?: string;
  diagnosis?: string;
  notes?: string;
  advice?: string;
  medicines: Partial<MedicineForm>[];
  testsOrdered: { serviceId: string; name: string }[];
  followUpDate?: string;
  referral?: string;
  createdAt: string;
}

export interface ConsultView {
  token: TokenView;
  patient: PatientView | null;
  prescription: SavedPrescription | null;
  history: SavedPrescription[];
  doctor: { _id: string; name: string; qualification?: string; specialization?: string; pmdcNumber?: string; signatureUrl?: string } | null;
  labs: LabOrderView[];
  /** Advised / booked OT for this patient. */
  otCases?: ProcedureView[];
}

export interface TemplateView {
  _id: string;
  name: string;
  diagnosis?: string;
  advice?: string;
  medicines: Partial<MedicineForm>[];
}

export const emptyMedicine = (): MedicineForm => ({ name: '', dosage: '', duration: '', instructions: '', urdu: '' });
