import type { RecordedSet } from '../../domain/types.ts';

const weight = new Intl.NumberFormat('es', { maximumFractionDigits: 3 });
const date = new Intl.DateTimeFormat('es', { dateStyle: 'medium' });

export const describeSet = (set: RecordedSet) => `${weight.format(set.weightMilli / 1000)} ${set.unit} × ${set.reps}`;
export const describeDate = (day: string) => date.format(new Date(`${day}T12:00:00`));
