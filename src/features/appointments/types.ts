export type AppointmentStatus = 'scheduled' | 'confirmed' | 'checked_in' | 'completed' | 'cancelled' | 'no_show';

export const APPOINTMENT_STATUS_LABEL: Record<AppointmentStatus, string> = {
  scheduled: 'Scheduled',
  confirmed: 'Confirmed',
  checked_in: 'Checked in',
  completed: 'Completed',
  cancelled: 'Cancelled',
  no_show: 'No show',
};

export const APPOINTMENT_STATUS_COLOR: Record<AppointmentStatus, 'default' | 'info' | 'primary' | 'success' | 'error' | 'warning'> = {
  scheduled: 'default',
  confirmed: 'info',
  checked_in: 'primary',
  completed: 'success',
  cancelled: 'error',
  no_show: 'warning',
};

export interface AppointmentView {
  _id: string;
  patientId: string;
  patientSnapshot: { name: string; mrNumber: number; phone?: string };
  doctorId: string;
  doctorName: string;
  date: string;
  time: string;
  durationMin: number;
  status: AppointmentStatus;
  reason?: string;
  notes?: string;
  tokenId?: string;
  cancelReason?: string;
}

export interface SlotsView {
  doctorId: string;
  date: string;
  sits: boolean;
  slots: { time: string; free: boolean; past: boolean; patient?: string }[];
}
