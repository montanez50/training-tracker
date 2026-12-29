import type { Draft, ExerciseLog, RecordedSet, WeightUnit } from './types.ts';

type Row = Draft['rows'][number];
export const emptySetRow = (): Row => ({ weightText: '', repsText: '' });

export function matchesSavedSettings(draft: Draft, log: ExerciseLog) {
  return draft.plannedSets === log.plannedSets && draft.unit === log.sets[0]?.unit;
}

export function parseWeight(text: string) {
  if (!/^\d+(?:[.,]\d{1,3})?$/.test(text.trim())) return null;
  const [whole, decimals = ''] = text.trim().split(/[.,]/);
  const value = Number(whole) * 1000 + Number(decimals.padEnd(3, '0'));
  return Number.isSafeInteger(value) ? value : null;
}

export function parseReps(text: string) {
  const value = /^\d+$/.test(text.trim()) ? Number(text) : 0;
  return Number.isSafeInteger(value) && value > 0 ? value : null;
}

export function weightText(weightMilli: number) {
  return `${Math.floor(weightMilli / 1000)}.${String(weightMilli % 1000).padStart(3, '0')}`
    .replace(/\.?0+$/, '');
}

export function stepWeight(text: string, stepMilli: number) {
  if (!text.trim() && stepMilli < 0) return null;
  const parsed = text.trim() ? parseWeight(text) : 0;
  if (parsed === null) return null;
  const value = Math.max(0, parsed + stepMilli);
  return Number.isSafeInteger(value) ? weightText(value) : null;
}

export function collectSets(rows: Row[], unit: WeightUnit) {
  const sets: RecordedSet[] = [];
  const invalidRows: number[] = [];
  rows.forEach((row, index) => {
    if (!row.weightText.trim() && !row.repsText.trim()) return;
    const weightMilli = parseWeight(row.weightText);
    const reps = parseReps(row.repsText);
    if (weightMilli === null || reps === null) invalidRows.push(index);
    else sets.push({ weightMilli, reps, unit });
  });
  return { sets, invalidRows };
}

export function applyToAll(rows: Row[], source: number) {
  const row = rows[source];
  if (!row || parseWeight(row.weightText) === null || parseReps(row.repsText) === null) return null;
  return rows.map(() => ({ ...row }));
}
