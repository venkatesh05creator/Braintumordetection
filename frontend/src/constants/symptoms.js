// Shared symptom definitions - the same 7 tracked symptoms with display labels,
// colors, and clinical weights used by the patient tracker form, radar chart,
// trend charts, and doctor dashboard breakdown card. One source so UI & backend stay in sync.

export const SYMPTOMS = [
  { key: 'headache', label: 'Headache', color: '#ef4444', weight: 1.0 },
  { key: 'seizures', label: 'Seizures', color: '#f59e0b', weight: 2.0 },
  { key: 'vision_changes', label: 'Vision Changes', color: '#0284c7', weight: 1.5 },
  { key: 'nausea', label: 'Nausea', color: '#0d9488', weight: 0.8 },
  { key: 'motor_weakness', label: 'Motor Weakness', color: '#e11d48', weight: 2.0 },
  { key: 'cognitive_changes', label: 'Cognitive Changes', color: '#3b82f6', weight: 1.5 },
  { key: 'fatigue', label: 'Fatigue', color: '#f97316', weight: 0.8 },
];

export const TOTAL_SYMPTOM_WEIGHT = Number(
  SYMPTOMS.reduce((sum, s) => sum + s.weight, 0).toFixed(4)
); // 9.6

const DENOMINATOR = TOTAL_SYMPTOM_WEIGHT * 10; // 96

// Exact parity with backend SymptomLog.computed_severity
export const computeWeightedSeverity = (values = {}) => {
  const raw = SYMPTOMS.reduce((sum, s) => sum + Number(values[s.key] ?? 0) * s.weight, 0);
  return Math.round((raw / DENOMINATOR) * 10000) / 100;
};

// Exact percentage-point contribution of each symptom to the 0-100 composite score
export const computeSymptomContributions = (values = {}) => {
  const map = {};
  for (const s of SYMPTOMS) {
    const val = Number(values[s.key] ?? 0);
    map[s.key] = Math.round(((val * s.weight) / DENOMINATOR) * 10000) / 100;
  }
  return map;
};

// Safety flag: highlights any single high-weight symptom >= 7/10 even if composite % looks mild
export const getAcuteSymptoms = (values = {}) => {
  const flagged = [];
  if (Number(values.seizures ?? 0) >= 7) {
    flagged.push({ key: 'seizures', label: 'Seizures', value: Number(values.seizures) });
  }
  if (Number(values.motor_weakness ?? 0) >= 7) {
    flagged.push({ key: 'motor_weakness', label: 'Motor Weakness', value: Number(values.motor_weakness) });
  }
  return flagged;
};

// Per-symptom 0-10 severity band labels
export const getSymptomLevelText = (value) => {
  if (value === 0) return 'None';
  if (value <= 3) return 'Mild';
  if (value <= 6) return 'Moderate';
  if (value <= 9) return 'Severe';
  return 'Extreme';
};
