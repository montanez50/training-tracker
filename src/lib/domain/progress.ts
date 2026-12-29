import type { RecordedSet } from './types.ts';

function rank(first: RecordedSet, second: RecordedSet) {
  return first.weightMilli - second.weightMilli || first.reps - second.reps;
}

export function topSet(sets: RecordedSet[]) {
  return sets.reduce<RecordedSet | null>((best, set) => !best || rank(set, best) > 0 ? set : best, null);
}

export function compareTopSets(current: RecordedSet | null, previous: RecordedSet | null) {
  if (!previous) return 'first';
  if (!current) return 'pending';
  if (current.unit !== previous.unit) return 'incomparable';
  const comparison = rank(current, previous);
  return comparison > 0 ? 'up' : comparison < 0 ? 'down' : 'same';
}
