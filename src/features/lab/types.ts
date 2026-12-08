import type { LabFlag, LabParameter, OrderStatus, Range } from '@/lib/lab';

export interface LabOrderView {
  _id: string;
  labNumber: number;
  source: { kind: 'token' | 'admission'; id: string; lineId: string; label?: string };
  patientId: string;
  patientSnapshot: { name: string; mrNumber: number; age?: number; ageUnit?: string; gender?: string; guardian?: string };
  serviceId: string;
  /** Doctor who referred / ordered the test. */
  orderedByDoctorId?: string;
  testName: string;
  category: 'lab' | 'radiology';
  reportFormat: 'numeric' | 'narrative';
  priority: 'routine' | 'stat';
  status: OrderStatus;
  sampleCollectedAt?: string;
  sampleCollectedByName?: string;
  sampleReceivedAt?: string;
  sampleReceivedByName?: string;
  measurements?: { label: string; value?: string; unit?: string }[];
  criticalNote?: string;
  verifiedByName?: string;
  verifiedAt?: string;
  results: { key: string; name: string; unit?: string; heading?: boolean; value?: string; range?: string; flag: LabFlag; critical?: boolean }[];
  findings?: string;
  impression?: string;
  remarks?: string;
  enteredByName?: string;
  reportedAt?: string;
  createdAt: string;
}

export interface LabOrderDetail {
  order: LabOrderView;
  parameters: (LabParameter & { range: Range | null; rangeText: string })[];
  specimen: string | null;
  method?: string | null;
  /** Fixed text printed under the results. */
  reportNote?: string | null;
  narrativeType: string | null;
  /** Last 2 earlier reports of the same test for this patient (trend). */
  /** Printed-report header extras. */
  department?: string | null;
  patientPhone?: string | null;
  patientCnic?: string | null;
  consultant?: string | null;
  previous: { _id: string; labNumber: number; reportedAt?: string; results: { key: string; value?: string; flag: string }[] }[];
}

export const labNo = (n: number) => `LAB-${String(n).padStart(4, '0')}`;
