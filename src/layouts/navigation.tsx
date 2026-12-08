'use client';

import DashboardOutlinedIcon from '@mui/icons-material/DashboardOutlined';
import GroupOutlinedIcon from '@mui/icons-material/GroupOutlined';
import ConfirmationNumberOutlinedIcon from '@mui/icons-material/ConfirmationNumberOutlined';
import CalendarMonthOutlinedIcon from '@mui/icons-material/CalendarMonthOutlined';
import MedicalServicesOutlinedIcon from '@mui/icons-material/MedicalServicesOutlined';
import PaymentsOutlinedIcon from '@mui/icons-material/PaymentsOutlined';
import BiotechOutlinedIcon from '@mui/icons-material/BiotechOutlined';
import AccessibilityNewOutlinedIcon from '@mui/icons-material/AccessibilityNewOutlined';
import MedicationOutlinedIcon from '@mui/icons-material/MedicationOutlined';
import HotelOutlinedIcon from '@mui/icons-material/HotelOutlined';
import EmergencyOutlinedIcon from '@mui/icons-material/EmergencyOutlined';
import BedOutlinedIcon from '@mui/icons-material/BedOutlined';
import ContentCutOutlinedIcon from '@mui/icons-material/ContentCutOutlined';
import HealthAndSafetyOutlinedIcon from '@mui/icons-material/HealthAndSafetyOutlined';
import WaterDropOutlinedIcon from '@mui/icons-material/WaterDropOutlined';
import MonitorHeartOutlinedIcon from '@mui/icons-material/MonitorHeartOutlined';
import SavingsOutlinedIcon from '@mui/icons-material/SavingsOutlined';
import RequestQuoteOutlinedIcon from '@mui/icons-material/RequestQuoteOutlined';
import LocalHospitalOutlinedIcon from '@mui/icons-material/LocalHospitalOutlined';
import PointOfSaleOutlinedIcon from '@mui/icons-material/PointOfSaleOutlined';
import BadgeOutlinedIcon from '@mui/icons-material/BadgeOutlined';
import ReceiptLongOutlinedIcon from '@mui/icons-material/ReceiptLongOutlined';
import LocalShippingOutlinedIcon from '@mui/icons-material/LocalShippingOutlined';
import AssessmentOutlinedIcon from '@mui/icons-material/AssessmentOutlined';
import HistoryOutlinedIcon from '@mui/icons-material/HistoryOutlined';
import ChatOutlinedIcon from '@mui/icons-material/ChatOutlined';
import type { ReactNode } from 'react';
import type { BusinessType, ModuleKey } from '@/lib/access';

export interface NavigationItem {
  module: ModuleKey;
  label: string;
  path: string;
  icon: ReactNode;
}

/** Order = order in the sidebar and topbar tabs. Settings sits at the sidebar bottom. */
const NAV_ITEMS: NavigationItem[] = [
  { module: 'dashboard', label: 'Dashboard', path: '/dashboard', icon: <DashboardOutlinedIcon /> },
  { module: 'tokens', label: 'OPD Tokens', path: '/tokens', icon: <ConfirmationNumberOutlinedIcon /> },
  { module: 'patients', label: 'Patients', path: '/patients', icon: <GroupOutlinedIcon /> },
  { module: 'appointments', label: 'Appointments', path: '/appointments', icon: <CalendarMonthOutlinedIcon /> },
  { module: 'doctor_panel', label: 'Doctor Panel', path: '/doctor-panel', icon: <MedicalServicesOutlinedIcon /> },
  { module: 'doctor_panel', label: 'My Earnings', path: '/my-earnings', icon: <SavingsOutlinedIcon /> },
  { module: 'emergency', label: 'Emergency', path: '/emergency', icon: <EmergencyOutlinedIcon /> },
  { module: 'admissions', label: 'Admissions', path: '/admissions', icon: <HotelOutlinedIcon /> },
  { module: 'admissions', label: 'Nursing', path: '/nursing', icon: <MonitorHeartOutlinedIcon /> },
  { module: 'bed_board', label: 'Bed Board', path: '/bed-board', icon: <BedOutlinedIcon /> },
  { module: 'ot', label: 'OT', path: '/ot', icon: <ContentCutOutlinedIcon /> },
  { module: 'ot', label: 'Dialysis', path: '/dialysis', icon: <WaterDropOutlinedIcon /> },
  { module: 'billing', label: 'Billing', path: '/billing', icon: <PaymentsOutlinedIcon /> },
  { module: 'lab', label: 'Lab', path: '/lab', icon: <BiotechOutlinedIcon /> },
  { module: 'xray', label: 'X-Ray', path: '/xray', icon: <AccessibilityNewOutlinedIcon /> },
  { module: 'pharmacy', label: 'Pharmacy', path: '/pharmacy', icon: <MedicationOutlinedIcon /> },
  { module: 'cash_shifts', label: 'Cash Shifts', path: '/cash-shifts', icon: <PointOfSaleOutlinedIcon /> },
  { module: 'doctors', label: 'OPD Setup', path: '/opd-setup', icon: <LocalHospitalOutlinedIcon /> },
  { module: 'panels', label: 'Panels & Claims', path: '/panels', icon: <HealthAndSafetyOutlinedIcon /> },
  { module: 'doctor_payouts', label: 'Doctor Payouts', path: '/doctor-payouts', icon: <RequestQuoteOutlinedIcon /> },
  { module: 'staff', label: 'Staff', path: '/staff', icon: <BadgeOutlinedIcon /> },
  { module: 'expenses', label: 'Expenses', path: '/expenses', icon: <ReceiptLongOutlinedIcon /> },
  { module: 'supplier_log', label: 'Supplier Log', path: '/supplier-log', icon: <LocalShippingOutlinedIcon /> },
  { module: 'reports', label: 'Reports', path: '/reports', icon: <AssessmentOutlinedIcon /> },
  { module: 'activity_log', label: 'Activity Log', path: '/activity-log', icon: <HistoryOutlinedIcon /> },
  { module: 'chat', label: 'Chat', path: '/chat', icon: <ChatOutlinedIcon /> },
];

export function getNavItems(modules: ModuleKey[], businessType: BusinessType | null): NavigationItem[] {
  const allowed = new Set(modules);
  return NAV_ITEMS.filter((item) => allowed.has(item.module)).map((item) =>
    // A medical store calls patients "Customers" (handover 6.1).
    item.module === 'patients' && businessType === 'medical_store' ? { ...item, label: 'Customers' } : item,
  );
}

export function isActivePath(pathname: string, path: string): boolean {
  return pathname === path || pathname.startsWith(`${path}/`);
}
