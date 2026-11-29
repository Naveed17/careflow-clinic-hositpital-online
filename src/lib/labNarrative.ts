/**
 * Narrative report templates (handover phase 9): X-Ray, Echo, ECG, USG, CTG.
 * Each gives a measurement grid and normal-study text the reporter edits.
 */
export const NARRATIVE_TYPES = ['xray', 'echo', 'ecg', 'usg', 'ctg', 'other'] as const;
export type NarrativeType = (typeof NARRATIVE_TYPES)[number];
export const NARRATIVE_LABEL: Record<NarrativeType, string> = {
  xray: 'X-Ray',
  echo: 'Echocardiography',
  ecg: 'ECG',
  usg: 'Ultrasound',
  ctg: 'CTG',
  other: 'Other',
};

export interface NarrativeTemplate {
  measurements: { label: string; unit?: string }[];
  findings: string;
  impression: string;
}

export const NARRATIVE_TEMPLATES: Record<NarrativeType, NarrativeTemplate> = {
  xray: {
    measurements: [],
    findings:
      'Both lung fields are clear.\nNo consolidation, collapse or pleural effusion.\nCardiac size and shape are normal.\nBoth costophrenic angles are clear.\nBony thorax is normal.',
    impression: 'Normal study.',
  },
  echo: {
    measurements: [
      { label: 'LVEF', unit: '%' },
      { label: 'LVIDd', unit: 'mm' },
      { label: 'LVIDs', unit: 'mm' },
      { label: 'IVSd', unit: 'mm' },
      { label: 'LVPWd', unit: 'mm' },
      { label: 'LA', unit: 'mm' },
      { label: 'Aortic root', unit: 'mm' },
      { label: 'TAPSE', unit: 'mm' },
      { label: 'PASP', unit: 'mmHg' },
    ],
    findings:
      'Normal size left ventricle with normal wall thickness.\nNo regional wall motion abnormality.\nNormal right ventricular size and function.\nValves are structurally normal; no significant regurgitation or stenosis.\nNo pericardial effusion. No intracardiac clot or vegetation.',
    impression: 'Normal LV systolic function. Structurally normal heart.',
  },
  ecg: {
    measurements: [
      { label: 'Heart rate', unit: 'bpm' },
      { label: 'Rhythm' },
      { label: 'PR interval', unit: 'ms' },
      { label: 'QRS duration', unit: 'ms' },
      { label: 'QT / QTc', unit: 'ms' },
      { label: 'Axis', unit: '°' },
    ],
    findings: 'Sinus rhythm.\nNormal P waves and PR interval.\nNarrow QRS complexes.\nNo ST segment elevation or depression. No pathological Q waves.\nT waves normal.',
    impression: 'Normal ECG.',
  },
  usg: {
    measurements: [
      { label: 'Liver span', unit: 'cm' },
      { label: 'CBD', unit: 'mm' },
      { label: 'Spleen', unit: 'cm' },
      { label: 'Right kidney', unit: 'cm' },
      { label: 'Left kidney', unit: 'cm' },
      { label: 'Bladder volume', unit: 'ml' },
    ],
    findings:
      'Liver: normal in size and echotexture. No focal lesion. No intrahepatic biliary dilatation.\nGallbladder: normally distended, no stones or wall thickening.\nPancreas: visualised parts normal.\nSpleen: normal size and echotexture.\nKidneys: normal size and corticomedullary differentiation. No stone or hydronephrosis.\nUrinary bladder: normal. No free fluid in the abdomen.',
    impression: 'Normal abdominal ultrasound.',
  },
  ctg: {
    measurements: [
      { label: 'Baseline FHR', unit: 'bpm' },
      { label: 'Variability', unit: 'bpm' },
      { label: 'Accelerations' },
      { label: 'Decelerations' },
      { label: 'Contractions', unit: '/10 min' },
      { label: 'Duration', unit: 'min' },
    ],
    findings: 'Baseline fetal heart rate within normal range.\nVariability normal (5–25 bpm).\nAccelerations present. No decelerations.',
    impression: 'Reactive (normal) CTG.',
  },
  other: { measurements: [], findings: '', impression: '' },
};

/** Guess the template from the test name when the catalogue doesn't say. */
export function guessNarrativeType(name: string): NarrativeType {
  const n = name.toLowerCase();
  if (/x-?ray|cxr|radiograph/.test(n)) return 'xray';
  if (/echo/.test(n)) return 'echo';
  if (/\becg\b|\bekg\b|electrocardio/.test(n)) return 'ecg';
  if (/ultra|usg|sono|doppler/.test(n)) return 'usg';
  if (/\bctg\b|cardioto/.test(n)) return 'ctg';
  return 'other';
}
