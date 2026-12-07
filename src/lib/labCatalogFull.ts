/**
 * Full lab test list as used by a typical Pakistani hospital lab (taken from
 * Al-Ghafoor Hospital's old lab software, its printed reports and its wall
 * rate list, Dec 2026). Units, male / female / child ranges, age bands,
 * section headings, result choices, report notes and the current price.
 *
 * Imported per business from Lab → Catalogue → "Add common tests". After that
 * the owner or manager can change any range, unit or price.
 *
 * Where the photos showed no range (mostly sent-out tests), a common adult
 * reference range is used; those tests have `stdRange: true`.
 */
import type { AgeBand } from './lab';

type Pair = [number | null, number | null];

export interface CatParam {
  key: string;
  name: string;
  unit?: string;
  input: 'number' | 'text' | 'heading';
  all?: Pair;
  male?: Pair;
  female?: Pair;
  child?: Pair;
  bands?: AgeBand[];
  /** Printed range (overrides the numbers), may be several lines. */
  label?: string;
  /** Normal text result, e.g. "Negative". */
  normal?: string;
  options?: string[];
}

export interface CatTest {
  key: string;
  name: string;
  section: 'Haematology' | 'Chemistry' | 'Serology' | 'Hormones & markers' | 'Urine & stool' | 'Microbiology & PCR';
  specimen: string;
  method?: string;
  price: number;
  /** Hours from sample to report. */
  tat: number;
  /** Sent to an outside lab. */
  outsourced?: boolean;
  /** Printed under the results. */
  note?: string;
  /** Range not on the lab's own sheets; common adult reference used. */
  stdRange?: boolean;
  params: CatParam[];
}

/* ── Small builders ─────────────────────────────────────────── */

const num = (key: string, name: string, unit: string, all: Pair, extra: Partial<CatParam> = {}): CatParam => ({ key, name, unit, input: 'number', all, ...extra });
const mf = (key: string, name: string, unit: string, male: Pair, female: Pair, child?: Pair, extra: Partial<CatParam> = {}): CatParam => ({ key, name, unit, input: 'number', male, female, child, ...extra });
const txt = (key: string, name: string, normal?: string, options?: string[], extra: Partial<CatParam> = {}): CatParam => ({ key, name, input: 'text', normal, options, ...extra });
const head = (name: string): CatParam => ({ key: `h-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`, name, input: 'heading' });
const lines = (...l: string[]) => l.join('\n');

const NEG_POS = ['Negative', 'Positive'];
const NEG_POS_B = ['Negative', 'Positive', 'Borderline'];
const NOT_SEEN = ['Not Seen', 'Seen'];
const NOT_DET = ['Not Detected', 'Detected'];
const NIL = ['Nil', 'Occasional', 'Few', '+', '++', '+++'];
const BLOOD_GROUP = ['A', 'B', 'AB', 'O'];
const RH = ['Positive', 'Negative'];
const COMPAT = ['Compatible', 'Incompatible'];

const ICT_NOTE = lines(
  '1- A positive result should always be confirmed by ELISA / PCR.',
  '2- If the result is negative and symptoms continue, follow-up tests by ELISA / PCR should be done.',
);

/* ── Tests ──────────────────────────────────────────────────── */

export const FULL_LAB_CATALOG: CatTest[] = [
  /* Haematology */
  {
    key: 'cbc',
    name: 'Complete Blood Count (CBC)',
    section: 'Haematology',
    specimen: 'EDTA blood',
    method: 'Automated haematology analyser',
    price: 600,
    tat: 1,
    params: [
      // Same names, order and units as the hospital's printed CBC.
      num('hb', 'Hemoglobin', 'g/dl', [11.5, 16.0]),
      num('wbc', 'WBC (TLC)', '10^3/ul', [4.0, 11.0]),
      num('rbc', 'Total RBC', '10^6/ul', [4.0, 5.5]),
      num('mcv', 'MCV', 'fl', [76, 96]),
      num('hct', 'HCT (PCV)', '%', [36, 46]),
      num('plt', 'Platelets', '10^3/ul', [150, 450]),
      num('mch', 'MCH', 'pg', [27, 32]),
      num('mchc', 'MCHC', 'g/dl', [30, 35]),
      head('Differential Leucocytes Count'),
      num('neut', 'Neutrophils', '%', [35, 70]),
      num('lymph', 'Lymphocytes', '%', [20, 40]),
      num('mono', 'Monocytes', '%', [1, 8]),
      num('eos', 'Eosinophils', '%', [1, 4]),
    ],
  },
  {
    key: 'hb',
    name: 'Haemoglobin (Hb)',
    section: 'Haematology',
    specimen: 'EDTA blood',
    price: 300,
    tat: 1,
    params: [num('hb', 'Haemoglobin (Hb)', 'g/dL', [11.5, 16.0], { bands: [{ label: '6–12 months', ageFrom: 6, ageTo: 12, ageUnit: 'months', low: 11.3, high: 14.1 }] })],
  },
  {
    key: 'esr',
    name: 'ESR',
    section: 'Haematology',
    specimen: 'Whole blood in ESR tube',
    method: 'Westergren',
    price: 300,
    tat: 1,
    params: [
      num('esr', 'ESR', 'mm/1st hr', [0, 15], {
        label: lines('Men under 50: 0 – 15', 'Men over 50: 0 – 20', 'Women under 50: 0 – 20', 'Women over 50: 0 – 30', 'Children: 0 – 10'),
        bands: [
          { label: 'Children', ageTo: 12, ageUnit: 'years', low: 0, high: 10 },
          { label: 'Men under 50', gender: 'male', ageTo: 50, ageUnit: 'years', low: 0, high: 15 },
          { label: 'Men over 50', gender: 'male', ageFrom: 50, ageUnit: 'years', low: 0, high: 20 },
          { label: 'Women under 50', gender: 'female', ageTo: 50, ageUnit: 'years', low: 0, high: 20 },
          { label: 'Women over 50', gender: 'female', ageFrom: 50, ageUnit: 'years', low: 0, high: 30 },
        ],
      }),
    ],
  },
  {
    key: 'blood-group',
    name: 'Blood Group & Rh Factor',
    section: 'Haematology',
    specimen: 'EDTA blood',
    price: 200,
    tat: 1,
    params: [txt('abo', 'Blood Group', undefined, BLOOD_GROUP), txt('rh', 'Rh Factor', undefined, RH)],
  },
  {
    key: 'mp-ict',
    name: 'Malarial Parasite ICT (MP)',
    section: 'Haematology',
    specimen: 'EDTA blood',
    method: 'Immunochromatography (ICT)',
    price: 500,
    tat: 1,
    params: [txt('pf', 'Plasmodium Falciparum', 'Negative', NEG_POS), txt('pv', 'Plasmodium Vivax', 'Negative', NEG_POS)],
  },
  {
    key: 'mp-slide',
    name: 'MP by Slide',
    section: 'Haematology',
    specimen: 'EDTA blood',
    method: 'Slide staining',
    price: 800,
    tat: 2,
    params: [head('Malarial Parasites'), txt('pf', 'Plasmodium Falciparum', 'Not Seen', NOT_SEEN), txt('pv', 'Plasmodium Vivax', 'Not Seen', NOT_SEEN)],
  },
  {
    key: 'pt-aptt',
    name: 'Coagulation Profile PT/INR, APTT',
    section: 'Haematology',
    specimen: 'Sodium citrate blood',
    price: 1400,
    tat: 1,
    params: [
      num('pt', 'PT', 'Sec', [11, 15]),
      num('pt-c', 'PT Control', 'Sec', [null, null]),
      num('inr', 'INR', '', [0.8, 1.2]),
      num('aptt', 'APTT', 'Sec', [25, 35]),
      num('aptt-c', 'APTT Control', 'Sec', [null, null]),
    ],
  },
  {
    key: 'pt-inr',
    name: 'PT / INR',
    section: 'Haematology',
    specimen: 'Sodium citrate blood',
    price: 700,
    tat: 1,
    params: [num('pt', 'Prothrombin Time (PT)', 'Sec', [11, 15]), num('pt-c', 'Control', 'Sec', [null, null]), num('inr', 'INR', '', [0.8, 1.2])],
  },
  {
    key: 'aptt',
    name: 'APTT',
    section: 'Haematology',
    specimen: 'Sodium citrate blood',
    price: 700,
    tat: 1,
    params: [num('aptt', 'APTT', 'Sec', [25, 35]), num('aptt-c', 'Control', 'Sec', [null, null])],
  },
  {
    key: 'bt-ct',
    name: 'BT / CT',
    section: 'Haematology',
    specimen: 'Fresh blood (bedside)',
    method: 'Coagulation study',
    price: 800,
    tat: 1,
    params: [num('bt', 'Bleeding Time (BT)', 'min', [2, 7]), num('ct', 'Clotting Time (CT)', 'min', [5, 11])],
  },
  {
    key: 'hba1c',
    name: 'HbA1c',
    section: 'Haematology',
    specimen: 'EDTA blood',
    method: 'FIA',
    price: 1800,
    tat: 1,
    note: lines(
      'Interpretation (ADA): HbA1c reflects average blood glucose over the last 2–3 months.',
      'Where the link between HbA1c and glucose is altered (haemoglobin disorders such as sickle cell disease, pregnancy in the 2nd/3rd trimester and after delivery, G6PD deficiency, HIV, dialysis, recent blood loss or transfusion, or erythropoietin treatment), only plasma glucose should be used to diagnose diabetes.',
    ),
    params: [
      num('hba1c', 'HbA1c', '%', [null, 5.6], { label: lines('Non-diabetic: < 5.7', 'At risk: 5.7 – 6.4', 'Diabetic: > 6.4') }),
      num('eag', 'Estimated Average Glucose (eAG)', 'mg/dL', [null, 116]),
    ],
  },
  {
    key: 'p-film',
    name: 'Peripheral Smear (P Film)',
    section: 'Haematology',
    specimen: 'EDTA blood',
    price: 1000,
    tat: 24,
    params: [txt('rbc', 'RBC Morphology'), txt('wbc', 'WBC'), txt('plt', 'Platelets'), txt('imp', 'Impression')],
  },
  {
    key: 'hb-electro',
    name: 'Hb Electrophoresis',
    section: 'Haematology',
    specimen: 'EDTA blood',
    price: 3500,
    tat: 24,
    outsourced: true,
    stdRange: true,
    params: [num('hba', 'HbA', '%', [95, 98]), num('hba2', 'HbA2', '%', [1.5, 3.5]), num('hbf', 'HbF', '%', [null, 2]), txt('imp', 'Impression')],
  },
  {
    key: 'cross-match',
    name: 'Cross Matching with Screening',
    section: 'Haematology',
    specimen: 'Clotted + EDTA blood (patient and donor)',
    price: 2000,
    tat: 1,
    params: [
      head('Patient Details'),
      txt('p-group', 'Patient Blood Group', undefined, BLOOD_GROUP),
      txt('p-rh', 'Patient Rh Factor', undefined, RH),
      head('Donor Details'),
      txt('d-name', 'Donor Name'),
      txt('d-group', 'Donor Blood Group', undefined, BLOOD_GROUP),
      txt('d-rh', 'Donor Rh Factor', undefined, RH),
      num('d-hb', 'Donor Hb', 'g/dL', [12.5, null]),
      txt('d-bag', 'Blood Bag No'),
      head('Cross Matching'),
      txt('xm', "Donor's cells with recipient's serum in saline, Coomb's and albumin phase are", 'Compatible', COMPAT),
      head('Donor Screening Report'),
      txt('d-hcv', 'Anti HCV', 'Negative', NEG_POS),
      txt('d-hbsag', 'HBsAg', 'Negative', NEG_POS),
      txt('d-vdrl', 'VDRL', 'Negative', NEG_POS),
      txt('d-hiv', 'HIV', 'Negative', NEG_POS),
      txt('d-mp', 'MP (Malarial Parasites)', 'Negative', NEG_POS),
    ],
  },
  {
    key: 'donor-screening',
    name: 'Donor Screening Report',
    section: 'Serology',
    specimen: 'Clotted blood',
    method: 'Immunochromatography (ICT)',
    price: 1500,
    tat: 1,
    note: ICT_NOTE,
    params: [
      txt('hcv', 'Anti HCV', 'Negative', NEG_POS),
      txt('hbsag', 'HBsAg', 'Negative', NEG_POS),
      txt('hiv', 'HIV', 'Negative', NEG_POS),
      txt('vdrl', 'VDRL', 'Negative', NEG_POS),
      txt('mp', 'MP (Malarial Parasites)', 'Negative', NEG_POS),
    ],
  },

  /* Chemistry */
  {
    key: 'rbs',
    name: 'Random Blood Sugar (RBS)',
    section: 'Chemistry',
    specimen: 'Clotted blood / fluoride',
    price: 150,
    tat: 1,
    params: [num('rbs', 'Random Blood Sugar', 'mg/dL', [80, 160], { bands: [{ label: 'Infant (1–7 days)', ageTo: 8, ageUnit: 'days', low: 50, high: 80 }] })],
  },
  {
    key: 'fbs',
    name: 'Fasting Blood Sugar (FBS)',
    section: 'Chemistry',
    specimen: 'Clotted blood / fluoride (fasting)',
    price: 150,
    tat: 1,
    params: [num('fbs', 'Fasting Blood Sugar', 'mg/dL', [60, 110])],
  },
  {
    key: 'ogtt',
    name: 'OGTT (Glucose Tolerance Test)',
    section: 'Chemistry',
    specimen: 'Fluoride blood: fasting, then 1 h and 2 h after 75 g glucose',
    price: 500,
    tat: 3,
    // Fasting range from the old lab's sheet; 1 h / 2 h are the common 75 g OGTT cut-offs.
    stdRange: true,
    params: [
      num('fasting', 'Fasting', 'mg/dL', [80, 110]),
      num('h1', 'After 1 Hour (75 gm Glucose)', 'mg/dL', [null, 180], { label: '< 180' }),
      num('h2', 'After 2 Hours', 'mg/dL', [null, 140], { label: lines('Normal: < 140', 'Impaired: 140 – 199', 'Diabetic: ≥ 200') }),
    ],
  },
  {
    key: 'lft',
    name: 'Liver Function Tests (LFT)',
    section: 'Chemistry',
    specimen: 'Clotted blood',
    method: 'Spectrophotometric',
    price: 1000,
    tat: 1,
    params: [
      mf('bili-t', 'Total Bilirubin', 'mg/dL', [0.2, 1.1], [0.2, 1.0], [0.2, 1.0]),
      num('bili-d', 'Direct Bilirubin', 'mg/dL', [null, 0.2]),
      mf('alt', 'SGPT (ALT)', 'U/L', [null, 45], [5, 42], [5, 42]),
      mf('ast', 'SGOT (AST)', 'U/L', [null, 35], [5, 34], [5, 34]),
      num('alp', 'Alkaline Phosphatase', 'U/L', [45, 258]),
      mf('ggt', 'Gamma GT (GGT)', 'U/L', [11, 50], [7, 32], [7, 32]),
      num('tp', 'Total Protein', 'g/dL', [6.0, 8.3]),
      num('alb', 'Albumin', 'g/dL', [3.5, 5.2]),
      num('glob', 'Globulin', 'g/dL', [2.0, 3.5]),
      num('ag', 'A/G Ratio', '', [1.1, 2.2]),
    ],
  },
  {
    key: 'rft',
    name: 'Renal Function Tests (RFT)',
    section: 'Chemistry',
    specimen: 'Clotted blood',
    method: 'Spectrophotometric',
    price: 800,
    tat: 1,
    params: [
      mf('urea', 'Urea', 'mg/dL', [10, 50], [12, 50], [12, 50]),
      num('crea', 'Creatinine', 'mg/dL', [0.5, 1.2]),
      num('bun', 'BUN', 'mg/dL', [7, 25]),
      mf('uric', 'Uric Acid', 'mg/dL', [3.5, 7.0], [2.6, 6.0], [2.6, 6.0]),
      head('Electrolytes'),
      num('na', 'Sodium (Na⁺)', 'mmol/L', [135, 150]),
      num('k', 'Potassium (K⁺)', 'mmol/L', [3.5, 5.5]),
      num('cl', 'Chloride (Cl⁻)', 'mmol/L', [92, 110]),
    ],
  },
  { key: 'urea', name: 'Urea', section: 'Chemistry', specimen: 'Clotted blood', price: 400, tat: 1, params: [mf('urea', 'Urea', 'mg/dL', [10, 50], [12, 50], [12, 50])] },
  { key: 'creatinine', name: 'Creatinine', section: 'Chemistry', specimen: 'Clotted blood', price: 400, tat: 1, params: [num('crea', 'Creatinine', 'mg/dL', [0.5, 1.2])] },
  { key: 'uric-acid', name: 'Uric Acid', section: 'Chemistry', specimen: 'Clotted blood', price: 400, tat: 1, params: [mf('uric', 'Uric Acid', 'mg/dL', [3.5, 7.0], [2.6, 6.0], [2.6, 6.0])] },
  { key: 'alt', name: 'SGPT (ALT)', section: 'Chemistry', specimen: 'Clotted blood', price: 400, tat: 1, params: [mf('alt', 'SGPT (ALT)', 'U/L', [null, 45], [5, 42], [5, 42])] },
  { key: 'ast', name: 'SGOT (AST)', section: 'Chemistry', specimen: 'Clotted blood', price: 400, tat: 1, params: [mf('ast', 'SGOT (AST)', 'U/L', [null, 35], [5, 34], [5, 34])] },
  { key: 'alp', name: 'Alkaline Phosphatase (ALP)', section: 'Chemistry', specimen: 'Clotted blood', price: 400, tat: 1, params: [num('alp', 'Alkaline Phosphatase', 'U/L', [45, 258])] },
  { key: 'bilirubin', name: 'Bilirubin Total', section: 'Chemistry', specimen: 'Clotted blood', price: 400, tat: 1, params: [mf('bili-t', 'Total Bilirubin', 'mg/dL', [0.2, 1.1], [0.2, 1.0], [0.2, 1.0])] },
  {
    key: 'calcium',
    name: 'Serum Calcium',
    section: 'Chemistry',
    specimen: 'Clotted blood (no tourniquet)',
    method: 'Spectrophotometric',
    price: 600,
    tat: 1,
    params: [
      num('ca', 'Serum Calcium', 'mg/dL', [8.5, 10.5], {
        label: lines('Newborn (0–3 days): 7.0 – 12.0', 'Infant (3–7 days): 8.0 – 11.0', '1 week – 1 year: 8.5 – 10.5', 'Children: 10.0 – 12.0', 'Adults: 8.5 – 10.5'),
        bands: [
          { label: 'Newborn (0–3 days)', ageTo: 3, ageUnit: 'days', low: 7.0, high: 12.0 },
          { label: 'Infant (3–7 days)', ageFrom: 3, ageTo: 7, ageUnit: 'days', low: 8.0, high: 11.0 },
          { label: '1 week – 1 year', ageFrom: 7, ageTo: 365, ageUnit: 'days', low: 8.5, high: 10.5 },
          { label: 'Children', ageFrom: 1, ageTo: 12, ageUnit: 'years', low: 10.0, high: 12.0 },
        ],
      }),
    ],
  },
  {
    key: 'lipid',
    name: 'Lipid Profile',
    section: 'Chemistry',
    specimen: 'Clotted blood (fasting 9–12 hours)',
    method: 'Spectrophotometric',
    price: 1000,
    tat: 1,
    params: [
      num('chol', 'Cholesterol', 'mg/dL', [null, 199], { label: lines('Desirable: < 200', 'Borderline high: 200 – 239', 'High: > 239') }),
      num('tg', 'Triglycerides', 'mg/dL', [null, 149], { label: lines('Normal: < 150', 'Borderline high: 150 – 200', 'High: > 200') }),
      num('hdl', 'HDL Cholesterol', 'mg/dL', [40, 65], { label: 'Normal: 40 – 65' }),
      num('ldl', 'LDL Cholesterol', 'mg/dL', [null, 129], { label: lines('Normal: < 130', 'Borderline high: 130 – 159', 'High: 160 – 190') }),
      num('vldl', 'VLDL Cholesterol', 'mg/dL', [5, 40]),
      num('chol-hdl', 'Cholesterol / HDL Ratio', '', [null, 5.0]),
    ],
  },
  {
    key: 'cholesterol',
    name: 'Cholesterol',
    section: 'Chemistry',
    specimen: 'Clotted blood',
    price: 400,
    tat: 1,
    params: [num('chol', 'Cholesterol', 'mg/dL', [null, 199], { label: lines('Desirable: < 200', 'Borderline high: 200 – 239', 'High: > 239') })],
  },
  {
    key: 'triglycerides',
    name: 'Triglycerides',
    section: 'Chemistry',
    specimen: 'Clotted blood (fasting)',
    price: 400,
    tat: 1,
    params: [num('tg', 'Triglycerides', 'mg/dL', [null, 149], { label: lines('Normal: < 150', 'Borderline high: 150 – 200', 'High: > 200') })],
  },
  {
    key: 'ldl',
    name: 'LDL Cholesterol',
    section: 'Chemistry',
    specimen: 'Clotted blood (fasting)',
    price: 500,
    tat: 1,
    params: [num('ldl', 'LDL Cholesterol', 'mg/dL', [null, 129], { label: lines('Normal: < 130', 'Borderline high: 130 – 159', 'High: 160 – 190') })],
  },
  {
    key: 'amylase',
    name: 'Serum Amylase',
    section: 'Chemistry',
    specimen: 'Clotted blood',
    method: 'Enzymatic',
    price: 1200,
    tat: 1,
    params: [mf('amy', 'Serum Amylase', 'U/L', [null, 96], [null, 96], [null, 140])],
  },
  { key: 'albumin', name: 'Serum Albumin', section: 'Chemistry', specimen: 'Clotted blood', price: 500, tat: 1, params: [num('alb', 'Albumin', 'g/dL', [3.5, 5.0])] },
  { key: 'egfr', name: 'eGFR', section: 'Chemistry', specimen: 'Clotted blood', price: 1000, tat: 24, params: [num('egfr', 'eGFR', 'mL/min/1.73m²', [90, null])] },
  {
    key: 'electrolytes',
    name: 'Serum Electrolytes',
    section: 'Chemistry',
    specimen: 'Clotted blood',
    method: 'Ion selective electrodes (ISE)',
    price: 1300,
    tat: 24,
    params: [
      num('na', 'Sodium (Na⁺)', 'mmol/L', [135, 150]),
      num('k', 'Potassium (K⁺)', 'mmol/L', [3.5, 5.5]),
      num('cl', 'Chloride (Cl⁻)', 'mmol/L', [92, 110]),
      num('ica', 'Ionic Calcium (Ca⁺⁺)', 'mmol/L', [1.1, 1.35]),
    ],
  },
  { key: 'sodium', name: 'Sodium (Na)', section: 'Chemistry', specimen: 'Clotted blood', price: 500, tat: 1, params: [num('na', 'Sodium (Na⁺)', 'mmol/L', [135, 150])] },
  { key: 'potassium', name: 'Potassium (K)', section: 'Chemistry', specimen: 'Clotted blood', price: 500, tat: 1, params: [num('k', 'Potassium (K⁺)', 'mmol/L', [3.5, 5.5])] },
  { key: 'chloride', name: 'Chloride', section: 'Chemistry', specimen: 'Clotted blood', price: 500, tat: 1, params: [num('cl', 'Chloride (Cl⁻)', 'mmol/L', [92, 110])] },
  { key: 'phosphorus', name: 'Serum Phosphorus', section: 'Chemistry', specimen: 'Clotted blood', price: 500, tat: 24, params: [num('po4', 'Phosphorus', 'mg/dL', [2.5, 4.5])] },
  { key: 'magnesium', name: 'Magnesium', section: 'Chemistry', specimen: 'Clotted blood', price: 1000, tat: 72, params: [num('mg', 'Magnesium', 'mg/dL', [1.6, 2.6])] },
  { key: 'bicarbonate', name: 'Bicarbonate (HCO3)', section: 'Chemistry', specimen: 'Clotted blood', price: 1000, tat: 24, params: [num('hco3', 'Bicarbonate (HCO₃⁻)', 'mmol/L', [20, 30])] },
  { key: 'iron', name: 'Serum Iron', section: 'Chemistry', specimen: 'Clotted blood', price: 1000, tat: 24, params: [num('fe', 'Serum Iron', 'µg/dL', [60, 170])] },
  {
    key: 'lipase',
    name: 'Serum Lipase',
    section: 'Chemistry',
    specimen: 'Clotted blood',
    method: 'Enzymatic colorimetric (Cobas c311)',
    price: 1400,
    tat: 72,
    outsourced: true,
    params: [num('lipase', 'Lipase (Serum)', 'U/L', [13, 60])],
  },
  { key: 'ldh', name: 'LDH (Serum)', section: 'Chemistry', specimen: 'Clotted blood', price: 800, tat: 24, outsourced: true, params: [num('ldh', 'LDH', 'U/L', [135, 225])] },
  { key: 'ldh-fluid', name: 'LDH (Pleural Fluid)', section: 'Chemistry', specimen: 'Pleural fluid', method: 'Enzymatic', price: 1000, tat: 24, params: [num('ldh', 'LDH (Fluid)', 'U/L', [null, 130])] },
  { key: 'cpk', name: 'CPK', section: 'Chemistry', specimen: 'Clotted blood', price: 800, tat: 24, outsourced: true, stdRange: true, params: [mf('cpk', 'CPK', 'U/L', [39, 308], [26, 192])] },
  { key: 'ck-mb', name: 'CK-MB', section: 'Chemistry', specimen: 'Clotted blood', price: 1000, tat: 24, params: [num('ckmb', 'CK-MB', 'U/L', [null, 25])] },
  { key: 'urine-albumin', name: 'Albumin (Spot Urine)', section: 'Chemistry', specimen: 'Random urine', method: 'Spectrophotometric', price: 600, tat: 1, params: [num('ualb', 'Urine Albumin', 'mg/L', [null, 30])] },
  { key: 'lactate', name: 'Serum Lactate', section: 'Chemistry', specimen: 'Fluoride blood (on ice)', price: 3500, tat: 24, outsourced: true, stdRange: true, params: [num('lac', 'Lactate', 'mmol/L', [0.5, 2.2])] },

  /* Serology */
  { key: 'hbsag', name: 'HBsAg (ICT)', section: 'Serology', specimen: 'Clotted blood', method: 'Immunochromatography (ICT)', price: 400, tat: 1, note: ICT_NOTE, params: [txt('hbsag', 'HBsAg', 'Negative', NEG_POS)] },
  { key: 'anti-hcv', name: 'Anti HCV (ICT)', section: 'Serology', specimen: 'Clotted blood', method: 'Immunochromatography (ICT)', price: 400, tat: 1, note: ICT_NOTE, params: [txt('hcv', 'Anti HCV', 'Negative', NEG_POS)] },
  { key: 'hiv', name: 'HIV (ICT)', section: 'Serology', specimen: 'Clotted blood', method: 'Immunochromatography (ICT)', price: 500, tat: 1, note: ICT_NOTE, params: [txt('hiv', 'HIV 1 & 2 Antibodies', 'Negative', NEG_POS)] },
  {
    key: 'viral-profile',
    name: 'Viral Profile (HBsAg, HCV, HIV)',
    section: 'Serology',
    specimen: 'Clotted / EDTA blood',
    method: 'Immunochromatography (ICT)',
    price: 1600,
    tat: 1,
    note: ICT_NOTE,
    params: [txt('hbsag', 'HBsAg (ICT)', 'Negative', NEG_POS), txt('hcv', 'HCV Ab (ICT)', 'Negative', NEG_POS), txt('hiv', 'HIV Ab (ICT)', 'Negative', NEG_POS)],
  },
  { key: 'hbsag-elisa', name: 'HBsAg (ELISA)', section: 'Serology', specimen: 'Clotted blood', method: 'ELISA', price: 2000, tat: 1, params: [num('hbsag', 'HBsAg (ELISA)', 'Index', [null, 0.8], { label: 'Non-reactive: < 0.80' })] },
  { key: 'hcv-elisa', name: 'Anti HCV (ELISA)', section: 'Serology', specimen: 'Clotted blood', method: 'ELISA', price: 2000, tat: 1, params: [num('hcv', 'Anti HCV (ELISA)', 'Index', [null, 1.0], { label: 'Non-reactive: < 1.00' })] },
  { key: 'hiv-elisa', name: 'HIV (ELISA)', section: 'Serology', specimen: 'Clotted blood', method: 'ELISA', price: 2500, tat: 24, params: [num('hiv', 'HIV 1 & 2 (ELISA)', 'Index', [null, 1.0], { label: 'Non-reactive: < 1.00' })] },
  { key: 'h-pylori', name: 'H. Pylori (Antibody)', section: 'Serology', specimen: 'Clotted blood', method: 'Immunochromatography (ICT)', price: 800, tat: 1, params: [txt('hp', 'H. Pylori Antibodies', 'Negative', NEG_POS)] },
  { key: 'h-pylori-stool', name: 'H. Pylori Stool Antigen', section: 'Serology', specimen: 'Stool', method: 'Immunochromatography (ICT)', price: 1000, tat: 1, params: [txt('hpsa', 'H. Pylori Stool Antigen', 'Negative', NEG_POS)] },
  {
    key: 'typhidot',
    name: 'Typhidot (IgG & IgM)',
    section: 'Serology',
    specimen: 'Clotted blood',
    method: 'Immunochromatography (ICT)',
    price: 800,
    tat: 1,
    note: lines(
      'Clinical interpretation:',
      'IgM positive only: acute typhoid fever.',
      'IgG and IgM positive: acute typhoid fever (middle stage of infection).',
      'IgG positive only: past infection (this fever may not be typhoid) or relapse / re-infection; read with the symptoms.',
      'IgG and IgM negative: probably not typhoid.',
    ),
    params: [txt('igm', 'Typhidot IgM', 'Negative', NEG_POS), txt('igg', 'Typhidot IgG', 'Negative', NEG_POS)],
  },
  { key: 'dengue-ns1', name: 'Dengue NS1', section: 'Serology', specimen: 'Clotted blood', method: 'Immunoassay', price: 1500, tat: 1, params: [txt('ns1', 'Dengue NS1 Antigen', 'Negative', NEG_POS)] },
  {
    key: 'dengue-ab',
    name: 'Dengue Serology (IgG / IgM)',
    section: 'Serology',
    specimen: 'Clotted blood',
    method: 'Immunochromatography (ICT)',
    price: 1600,
    tat: 1,
    params: [txt('igm', 'Dengue IgM', 'Negative', NEG_POS), txt('igg', 'Dengue IgG', 'Negative', NEG_POS)],
  },
  {
    key: 'dengue-profile',
    name: 'Dengue Profile (NS1, IgM, IgG)',
    section: 'Serology',
    specimen: 'Clotted blood',
    method: 'Immunochromatography (ICT)',
    price: 2500,
    tat: 1,
    params: [txt('ns1', 'Dengue NS1 Antigen', 'Negative', NEG_POS), txt('igm', 'Dengue IgM', 'Negative', NEG_POS), txt('igg', 'Dengue IgG', 'Negative', NEG_POS)],
  },
  {
    key: 'vdrl',
    name: 'VDRL',
    section: 'Serology',
    specimen: 'Clotted blood',
    method: 'Immunochromatography (ICT)',
    price: 500,
    tat: 1,
    note: ICT_NOTE.replace(/ELISA \/ PCR/g, 'ELISA'),
    params: [txt('vdrl', 'VDRL', 'Negative', NEG_POS)],
  },
  { key: 'ra', name: 'RA Factor', section: 'Serology', specimen: 'Clotted blood', method: 'Latex agglutination', price: 800, tat: 1, params: [txt('ra', 'Rheumatoid Factor', 'Negative', NEG_POS)] },
  { key: 'ra-qn', name: 'RA Factor (Quantitative)', section: 'Serology', specimen: 'Clotted blood', method: 'Agglutination', price: 2500, tat: 24, params: [txt('ra', 'RA Factor Titre', undefined, undefined, { label: '1:20 – 1:40' })] },
  { key: 'crp', name: 'CRP', section: 'Serology', specimen: 'Clotted blood', method: 'FIA', price: 1200, tat: 1, params: [num('crp', 'C-Reactive Protein', 'mg/L', [null, 6])] },
  { key: 'crp-qn', name: 'CRP (Quantitative)', section: 'Serology', specimen: 'Clotted blood', method: 'FIA', price: 1500, tat: 1, params: [num('crp', 'C-Reactive Protein', 'mg/L', [null, 6])] },
  { key: 'aso', name: 'ASO Titre', section: 'Serology', specimen: 'Clotted blood', method: 'Agglutination', price: 800, tat: 1, params: [txt('aso', 'Anti-Streptolysin O', 'Negative', NEG_POS)] },
  { key: 'asot', name: 'ASOT (Quantitative)', section: 'Serology', specimen: 'Clotted blood', price: 1200, tat: 1, params: [num('asot', 'ASO Titre', 'IU/mL', [null, 200])] },
  { key: 'mycodot', name: 'Mycodot (TB)', section: 'Serology', specimen: 'Clotted blood', method: 'Immunochromatography (ICT)', price: 800, tat: 1, params: [txt('igm', 'Mycodot IgM', 'Negative', NEG_POS), txt('igg', 'Mycodot IgG', 'Negative', NEG_POS)] },
  { key: 'trop-i', name: 'Troponin I (Qualitative)', section: 'Serology', specimen: 'Clotted blood', method: 'Immunochromatography (ICT)', price: 1500, tat: 1, params: [txt('tni', 'Troponin I', 'Negative', NEG_POS)] },
  { key: 'trop-i-qn', name: 'Troponin I (Quantitative)', section: 'Serology', specimen: 'Clotted blood', method: 'FIA', price: 2200, tat: 1, stdRange: true, params: [num('tni', 'Troponin I', 'ng/mL', [null, 0.04])] },
  { key: 'trop-t', name: 'Troponin T', section: 'Serology', specimen: 'EDTA blood', method: 'Immunochromatography (ICT)', price: 2500, tat: 1, params: [txt('tnt', 'Troponin T', 'Negative', NEG_POS)] },
  { key: 'upt', name: 'Urine Pregnancy Test (UPT)', section: 'Serology', specimen: 'Urine', method: 'Strip test', price: 150, tat: 1, params: [txt('upt', 'Pregnancy Test', undefined, NEG_POS)] },
  { key: 'spt', name: 'Serum Pregnancy Test', section: 'Serology', specimen: 'Clotted blood', price: 300, tat: 1, params: [txt('spt', 'Pregnancy Test', undefined, NEG_POS)] },
  {
    key: 'beta-hcg',
    name: 'Beta HCG',
    section: 'Serology',
    specimen: 'Clotted blood',
    method: 'FIA',
    price: 2000,
    tat: 1,
    params: [
      mf('bhcg', 'Beta HCG', 'mIU/mL', [null, 5], [null, null], undefined, {
        label: lines('Male: < 5', 'Non-pregnant: < 10', '1st week pregnancy: 25 – 50', '4th week pregnancy: 1,000 – 30,000', '12th week pregnancy: 15,000 – 2,20,000', 'Trophoblastic disease: > 1,00,000'),
      }),
    ],
  },
  { key: 'brucella', name: 'Brucella', section: 'Serology', specimen: 'Clotted blood', price: 3000, tat: 72, outsourced: true, params: [num('bru', 'Serum Brucella IgM', 'Index', [null, 0.8], { label: 'Negative: < 0.8' })] },
  {
    key: 'anti-ccp',
    name: 'Anti CCP',
    section: 'Serology',
    specimen: 'Clotted blood',
    price: 4000,
    tat: 24,
    outsourced: true,
    params: [num('ccp', 'Anti CCP', 'U/mL', [null, 4.99], { label: lines('Negative: < 5.0', 'Positive: ≥ 5.0') })],
  },
  { key: 'ana', name: 'ANA', section: 'Serology', specimen: 'Clotted blood', price: 8000, tat: 24, outsourced: true, params: [txt('ana', 'Antinuclear Antibodies', 'Negative', NEG_POS_B)] },
  { key: 'anti-cardiolipin', name: 'Anti Cardiolipin', section: 'Serology', specimen: 'Clotted blood', price: 3500, tat: 24, outsourced: true, params: [txt('acl', 'Anti Cardiolipin Antibodies', 'Negative', NEG_POS_B)] },
  { key: 'attg', name: 'Anti tTG (IgA)', section: 'Serology', specimen: 'Clotted blood', price: 4000, tat: 24, outsourced: true, stdRange: true, params: [num('attg', 'Anti tTG IgA', 'U/mL', [null, 10])] },

  /* Hormones & markers */
  {
    key: 'tft',
    name: 'Thyroid Function Tests (T3, T4, TSH)',
    section: 'Hormones & markers',
    specimen: 'Clotted blood',
    price: 4000,
    tat: 24,
    params: [num('t3', 'T3', 'ng/mL', [0.8, 1.6]), num('t4', 'T4', 'µg/dL', [5.0, 11.5]), num('tsh', 'TSH', 'µIU/mL', [0.23, 4.0])],
  },
  { key: 'tsh', name: 'TSH', section: 'Hormones & markers', specimen: 'Clotted blood', price: 2000, tat: 24, params: [num('tsh', 'TSH', 'µIU/mL', [0.23, 4.0])] },
  { key: 't3', name: 'T3', section: 'Hormones & markers', specimen: 'Clotted blood', price: 2000, tat: 24, params: [num('t3', 'T3', 'ng/mL', [0.8, 1.6])] },
  { key: 't4', name: 'T4', section: 'Hormones & markers', specimen: 'Clotted blood', price: 2000, tat: 24, params: [num('t4', 'T4', 'µg/dL', [5.0, 11.5])] },
  { key: 'ft3', name: 'Free T3', section: 'Hormones & markers', specimen: 'Clotted blood', price: 2000, tat: 24, outsourced: true, stdRange: true, params: [num('ft3', 'Free T3', 'pg/mL', [2.0, 4.4])] },
  { key: 'ft4', name: 'Free T4', section: 'Hormones & markers', specimen: 'Clotted blood', price: 2000, tat: 24, outsourced: true, params: [num('ft4', 'Free T4', 'pg/mL', [7.3, 15.4])] },
  {
    key: 'fsh',
    name: 'FSH',
    section: 'Hormones & markers',
    specimen: 'Clotted blood',
    price: 2500,
    tat: 72,
    params: [mf('fsh', 'FSH', 'mIU/mL', [0.7, 11.1], [null, null], undefined, { label: lines('Male: 0.70 – 11.1', 'Female follicular: 1.20 – 15.0', 'Female luteal: 1.30 – 11.0', 'Menopause: 36.0 – 138.0') })],
  },
  {
    key: 'lh',
    name: 'LH',
    section: 'Hormones & markers',
    specimen: 'Clotted blood',
    method: 'CMIA (Abbott Architect)',
    price: 2500,
    tat: 72,
    params: [mf('lh', 'LH', 'mIU/mL', [0.8, 7.6], [null, null], undefined, { label: lines('Male: 0.8 – 7.6', 'Female follicular: 1.25 – 12.5', 'Female luteal: 0.40 – 19.0', 'Menopause: 14.0 – 48.0') })],
  },
  { key: 'prolactin', name: 'Prolactin', section: 'Hormones & markers', specimen: 'Clotted blood', price: 2500, tat: 72, params: [mf('prl', 'Prolactin', 'ng/mL', [4.0, 15.2], [3.0, 23.0])] },
  {
    key: 'vit-d',
    name: 'Vitamin D3',
    section: 'Hormones & markers',
    specimen: 'Clotted blood',
    method: 'FIA',
    price: 3000,
    tat: 72,
    params: [num('vitd', '25-OH Vitamin D', 'ng/mL', [30, 100], { label: lines('Seriously deficient: < 10', 'Insufficient: 10 – 30', 'Normal: 30 – 100', 'Toxicity: > 100') })],
  },
  {
    key: 'vit-b12',
    name: 'Vitamin B12',
    section: 'Hormones & markers',
    specimen: 'Clotted blood',
    price: 3000,
    tat: 72,
    outsourced: true,
    params: [num('b12', 'Vitamin B12', 'pg/mL', [180, 900], { label: lines('Deficient: < 145', 'Indeterminate: 145 – 180', 'Normal: 180 – 900', 'High: > 900') })],
  },
  { key: 'ferritin', name: 'Serum Ferritin', section: 'Hormones & markers', specimen: 'Clotted blood', method: 'FIA', price: 2800, tat: 1, params: [mf('ferr', 'Ferritin', 'ng/mL', [30, 400], [14, 150])] },
  { key: 'pth', name: 'PTH (Parathyroid Hormone)', section: 'Hormones & markers', specimen: 'Clotted blood', method: 'CLIA', price: 3000, tat: 24, outsourced: true, params: [num('pth', 'Intact PTH', 'pg/mL', [10, 88])] },
  {
    key: 'amh',
    name: 'AMH (Anti Mullerian Hormone)',
    section: 'Hormones & markers',
    specimen: 'Clotted blood',
    price: 6500,
    tat: 24,
    outsourced: true,
    params: [
      num('amh', 'AMH', 'ng/mL', [null, null], {
        label: lines('Female under 33 years: 2.00 – 6.00', 'Female 33 – 40 years: 1.70 – 5.00', 'Female over 40 years: 1.10 – 4.60'),
        bands: [
          { label: 'Under 33 years', gender: 'female', ageTo: 33, ageUnit: 'years', low: 2.0, high: 6.0 },
          { label: '33 – 40 years', gender: 'female', ageFrom: 33, ageTo: 41, ageUnit: 'years', low: 1.7, high: 5.0 },
          { label: 'Over 40 years', gender: 'female', ageFrom: 41, ageUnit: 'years', low: 1.1, high: 4.6 },
        ],
      }),
    ],
  },
  { key: 'testosterone', name: 'Testosterone', section: 'Hormones & markers', specimen: 'Clotted blood', price: 3000, tat: 24, outsourced: true, stdRange: true, params: [mf('testo', 'Testosterone', 'ng/dL', [280, 1100], [15, 70])] },
  {
    key: 'progesterone',
    name: 'Progesterone',
    section: 'Hormones & markers',
    specimen: 'Clotted blood',
    price: 3000,
    tat: 24,
    outsourced: true,
    stdRange: true,
    params: [num('prog', 'Progesterone', 'ng/mL', [null, null], { label: lines('Male: 0.2 – 1.4', 'Female follicular: 0.2 – 1.5', 'Female luteal: 1.7 – 27.0', 'Postmenopause: < 0.7') })],
  },
  { key: 'insulin', name: 'Insulin (Fasting)', section: 'Hormones & markers', specimen: 'Clotted blood (fasting)', price: 3500, tat: 24, outsourced: true, stdRange: true, params: [num('ins', 'Insulin', 'µIU/mL', [2.6, 24.9])] },
  { key: 'psa', name: 'PSA', section: 'Hormones & markers', specimen: 'Clotted blood', price: 2800, tat: 24, outsourced: true, stdRange: true, params: [num('psa', 'Total PSA', 'ng/mL', [null, 4.0])] },
  { key: 'cea', name: 'CEA', section: 'Hormones & markers', specimen: 'Clotted blood', price: 3500, tat: 24, outsourced: true, stdRange: true, params: [num('cea', 'CEA', 'ng/mL', [null, 5.0])] },
  { key: 'ca-125', name: 'CA-125', section: 'Hormones & markers', specimen: 'Clotted blood', price: 4000, tat: 24, outsourced: true, stdRange: true, params: [num('ca125', 'CA-125', 'U/mL', [null, 35])] },
  { key: 'ca-19-9', name: 'CA 19-9', section: 'Hormones & markers', specimen: 'Clotted blood', price: 4000, tat: 24, outsourced: true, stdRange: true, params: [num('ca199', 'CA 19-9', 'U/mL', [null, 37])] },
  { key: 'ige', name: 'IgE (Total)', section: 'Hormones & markers', specimen: 'Clotted blood', price: 2500, tat: 24, outsourced: true, stdRange: true, params: [num('ige', 'Total IgE', 'IU/mL', [null, 100])] },
  { key: 'iga', name: 'IgA', section: 'Hormones & markers', specimen: 'Clotted blood', price: 3500, tat: 24, outsourced: true, stdRange: true, params: [num('iga', 'IgA', 'mg/dL', [70, 400])] },
  { key: 'pro-bnp', name: 'NT Pro BNP', section: 'Hormones & markers', specimen: 'EDTA blood', price: 3000, tat: 24, outsourced: true, stdRange: true, params: [num('probnp', 'NT Pro BNP', 'pg/mL', [null, 125])] },
  { key: 'bnp', name: 'BNP', section: 'Hormones & markers', specimen: 'EDTA blood', price: 3000, tat: 24, outsourced: true, stdRange: true, params: [num('bnp', 'BNP', 'pg/mL', [null, 100])] },

  /* Urine & stool */
  {
    key: 'urine-re',
    name: 'Urine R/E',
    section: 'Urine & stool',
    specimen: 'Urine (container)',
    price: 300,
    tat: 1,
    params: [
      head('Physical Examination'),
      txt('colour', 'Colour', 'Yellow', ['Pale Yellow', 'Yellow', 'Dark Yellow', 'Amber', 'Reddish', 'Colourless']),
      txt('appear', 'Turbidity', 'Nil', ['Nil', 'Clear', 'Slightly Turbid', 'Turbid']),
      txt('deposit', 'Deposit', 'Nil', NIL),
      head('Chemical Analysis'),
      num('sg', 'Specific Gravity', '', [1.005, 1.03]),
      num('ph', 'pH', '', [5.0, 7.5], { label: '6.0' }),
      txt('sugar', 'Glucose', 'Nil', NIL),
      txt('prot', 'Proteins', 'Nil', NIL),
      txt('nitrite', 'Nitrite', 'Negative', NEG_POS),
      txt('ket', 'Ketone', 'Nil', NIL),
      txt('urobil', 'Urobilinogen', 'Normal', ['Normal', 'Increased']),
      txt('bili', 'Bilirubin', 'Nil', NIL),
      txt('blood', 'Blood', 'Nil', NIL),
      txt('leuco', 'Leucocytes', 'Nil', NIL),
      head('Microscopic Examination'),
      txt('pus', 'Pus Cells', undefined, undefined, { unit: '/HPF', label: '0 – 5' }),
      txt('rbc', 'Red Blood Cells', undefined, undefined, { unit: '/HPF', label: '0 – 3' }),
      txt('epi', 'Epithelial Cells', undefined, undefined, { unit: '/HPF', label: '0 – 3' }),
      txt('org', 'Organisms', 'Nil', NIL, { unit: '/HPF' }),
      txt('crys', 'Crystal', 'Nil', ['Nil', 'Calcium Oxalate', 'Uric Acid', 'Amorphous Phosphates', 'Triple Phosphates'], { unit: '/HPF' }),
      txt('cast', 'Cast', 'Nil', ['Nil', 'Hyaline', 'Granular'], { unit: '/HPF' }),
      txt('amorph', 'Amorphous', 'Nil', NIL, { unit: '/HPF' }),
      txt('bact', 'Bacteria', 'Nil', NIL, { unit: '/HPF' }),
    ],
  },
  {
    key: 'stool-re',
    name: 'Stool R/E',
    section: 'Urine & stool',
    specimen: 'Stool',
    method: 'Microscopy',
    price: 800,
    tat: 1,
    params: [
      head('Physical Examination'),
      txt('colour', 'Colour', 'Brown', ['Brown', 'Yellow', 'Green', 'Black', 'Reddish']),
      txt('appear', 'Appearance', 'Formed', ['Formed', 'Semi-formed', 'Loose', 'Watery']),
      txt('blood', 'Blood', 'Negative', NEG_POS),
      txt('occult', 'Occult Blood', 'Negative', NEG_POS),
      head('Microscopic Examination'),
      txt('cyst', 'Cyst', 'Nil', ['Nil', 'E. Histolytica', 'Giardia Lamblia']),
      txt('pus', 'Pus Cells', 'Nil', NIL),
      txt('ova', 'Ova', 'Nil', ['Nil', 'Ascaris', 'Hookworm', 'H. Nana', 'T. Trichiura']),
      txt('troph', 'Trophozoites', 'Nil', ['Nil', 'E. Histolytica', 'Giardia Lamblia']),
      txt('yeast', 'Yeast Cells', 'Nil', NIL),
    ],
  },
  { key: 'stool-occult', name: 'Stool Occult Blood', section: 'Urine & stool', specimen: 'Stool', price: 1000, tat: 24, params: [txt('occult', 'Occult Blood', 'Negative', NEG_POS)] },
  {
    key: 'semen',
    name: 'Semen Analysis',
    section: 'Urine & stool',
    specimen: 'Fresh semen sample',
    method: 'Microscopy',
    price: 1000,
    tat: 1,
    params: [
      head('Physical Examination'),
      txt('colour', 'Colour', 'Creamy White'),
      txt('consist', 'Consistency', 'Semi Gelatinous'),
      num('vol', 'Volume', 'mL', [2, 5]),
      txt('liq', 'Liquefaction', undefined, undefined, { unit: 'min', label: '20 min' }),
      txt('abst', 'Abstinence', undefined, undefined, { unit: 'days', label: '3 – 5 days' }),
      head('Microscopic Examination'),
      num('count', 'Total Sperm Count', 'million/mL', [50, 150]),
      txt('pus', 'Pus Cells', undefined, undefined, { unit: '/HPF', label: '0 – 2' }),
      txt('rbc', 'RBCs', 'Nil', NIL, { unit: '/HPF' }),
      txt('epi', 'Epithelial Cells', 'Nil', NIL, { unit: '/HPF' }),
      txt('crys', 'Crystals', 'Nil', NIL, { unit: '/HPF' }),
      head('Motility'),
      num('mot-a', '(a) Rapid progressive', '%', [null, null]),
      num('mot-b', '(b) Slow progressive', '%', [null, null], { label: 'a + b > 40' }),
      num('mot-c', '(c) Non progressive', '%', [null, null]),
      num('mot-d', '(d) Non motile', '%', [null, null], { label: 'c + d < 30' }),
      head('Morphology'),
      num('morph-n', 'Normal', '%', [null, null]),
      num('morph-a', 'Abnormal', '%', [null, null]),
      head('Differential Abnormality'),
      num('head-def', 'Head Defect', '%', [null, null]),
      num('tail-def', 'Tail Defect', '%', [null, null]),
    ],
  },

  /* Microbiology & PCR (sent out) */
  ...(
    [
      ['urine-cs', 'Urine Culture & Sensitivity', 'Urine (sterile container)', 2200],
      ['pus-cs', 'Pus Culture & Sensitivity', 'Pus swab', 2500],
      ['blood-cs', 'Blood Culture & Sensitivity', 'Blood culture vial', 3500],
      ['stool-cs', 'Stool Culture & Sensitivity', 'Stool', 3000],
    ] as const
  ).map(
    ([key, name, specimen, price]): CatTest => ({
      key,
      name,
      section: 'Microbiology & PCR',
      specimen,
      price,
      tat: 192,
      outsourced: true,
      params: [
        txt('growth', 'Culture Result', 'No Growth', ['No Growth', 'Growth']),
        txt('org', 'Organism Isolated'),
        txt('count', 'Colony Count'),
        txt('sens', 'Sensitive To'),
        txt('res', 'Resistant To'),
      ],
    }),
  ),
  ...(
    [
      ['pcr-hcv', 'HCV RNA by PCR (Quantitative)', 5500],
      ['pcr-hbv', 'HBV DNA by PCR (Quantitative)', 5500],
      ['pcr-hiv', 'HIV RNA by PCR (Quantitative)', 6500],
    ] as const
  ).map(
    ([key, name, price]): CatTest => ({
      key,
      name,
      section: 'Microbiology & PCR',
      specimen: 'EDTA blood',
      method: 'Real-time PCR',
      price,
      tat: 96,
      outsourced: true,
      params: [txt('pcr', 'Result', 'Not Detected', NOT_DET), txt('load', 'Viral Load', undefined, undefined, { unit: 'IU/mL' })],
    }),
  ),
  { key: 'pap-smear', name: 'Pap Smear', section: 'Microbiology & PCR', specimen: 'Cervical smear', price: 2500, tat: 24, outsourced: true, params: [txt('adequacy', 'Specimen Adequacy'), txt('finding', 'Findings'), txt('imp', 'Impression')] },
  {
    key: 'urine-drug',
    name: 'Urine for Drugs of Abuse',
    section: 'Urine & stool',
    specimen: 'Urine',
    price: 3000,
    tat: 24,
    outsourced: true,
    params: ['Morphine / Opiates', 'Cannabis (THC)', 'Amphetamine', 'Benzodiazepines', 'Cocaine'].map((n, i) => txt(`d${i + 1}`, n, 'Negative', NEG_POS)),
  },
];
