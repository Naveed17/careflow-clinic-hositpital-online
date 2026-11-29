'use client';

import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import type { BusinessSettingsView, DepartmentView, DoctorView, ServiceView } from '@/lib/client-types';

export const qk = {
  doctors: (all = false) => ['doctors', all] as const,
  departments: (all = false) => ['departments', all] as const,
  services: (all = false) => ['services', all] as const,
  settings: ['settings'] as const,
  tokens: (date: string, doctorId: string) => ['tokens', date, doctorId] as const,
  token: (id: string) => ['token', id] as const,
  patients: (q: string) => ['patients', q] as const,
  patient: (id: string) => ['patient', id] as const,
};

export function useDoctors(all = false) {
  return useQuery({ queryKey: qk.doctors(all), queryFn: () => api<DoctorView[]>(`/api/doctors${all ? '?all=1' : ''}`) });
}
export function useDepartments(all = false) {
  return useQuery({ queryKey: qk.departments(all), queryFn: () => api<DepartmentView[]>(`/api/departments${all ? '?all=1' : ''}`) });
}
export function useServices(all = false) {
  return useQuery({ queryKey: qk.services(all), queryFn: () => api<ServiceView[]>(`/api/services${all ? '?all=1' : ''}`) });
}
export function useBusinessSettings() {
  return useQuery({ queryKey: qk.settings, queryFn: () => api<BusinessSettingsView>('/api/settings'), staleTime: 5 * 60_000 });
}
