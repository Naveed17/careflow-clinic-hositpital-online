/**
 * Prescription presets (from CareFlow) and their Urdu print text.
 * Handover open question 3 (fixed list or typed freely): a fixed list is used
 * to build the Urdu line, and the doctor can still edit it per medicine.
 */
export const DOSAGE_PRESETS = ['1-0-1', '1-1-1', '1-0-0', '0-0-1', '0-1-0', '1/2-0-1/2', '1 Tab BD', '1 Tab OD', '1 Tab TDS', '2 TSF BD', '1 TSF TDS', 'SOS'];
export const DURATION_PRESETS = ['3 Days', '5 Days', '7 Days', '10 Days', '14 Days', '1 Month', 'Continue'];
export const INSTRUCTION_PRESETS = ['After meals', 'Before meals', 'With water', 'At bedtime', 'Empty stomach'];

const DOSAGE_UR: Record<string, string> = {
  '1-0-1': 'صبح، رات',
  '1-1-1': 'صبح، دوپہر، رات',
  '1-0-0': 'صبح',
  '0-0-1': 'رات سونے سے پہلے',
  '0-1-0': 'دوپہر',
  '1/2-0-1/2': 'آدھی گولی صبح، آدھی رات',
  '1 tab bd': 'ایک گولی دن میں دو بار',
  '1 tab od': 'ایک گولی دن میں ایک بار',
  '1 tab tds': 'ایک گولی دن میں تین بار',
  '2 tsf bd': 'دو چمچ دن میں دو بار',
  '1 tsf tds': 'ایک چمچ دن میں تین بار',
  sos: 'ضرورت کے وقت',
};
const INSTRUCTION_UR: Record<string, string> = {
  'after meals': 'کھانے کے بعد',
  'before meals': 'کھانے سے پہلے',
  'with water': 'پانی کے ساتھ',
  'at bedtime': 'سونے سے پہلے',
  'empty stomach': 'خالی پیٹ',
};

function durationUr(d: string): string {
  const s = d.trim().toLowerCase();
  if (!s) return '';
  if (s === 'continue') return 'جاری رکھیں';
  const m = s.match(/^(\d+)\s*(day|days|week|weeks|month|months)$/);
  if (!m) return '';
  const n = m[1];
  const unit = m[2].startsWith('day') ? 'دن' : m[2].startsWith('week') ? 'ہفتے' : 'مہینہ';
  return `${n} ${unit}`;
}

/** Urdu line for one medicine; empty parts are skipped. */
export function urduFor(med: { dosage?: string; instructions?: string; duration?: string }): string {
  return [
    DOSAGE_UR[(med.dosage ?? '').trim().toLowerCase()] ?? '',
    INSTRUCTION_UR[(med.instructions ?? '').trim().toLowerCase()] ?? '',
    durationUr(med.duration ?? ''),
  ]
    .filter(Boolean)
    .join(' · ');
}
