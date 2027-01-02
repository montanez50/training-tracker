import { topSet } from './progress.ts';
import type { ExerciseLog, WeightUnit } from './types.ts';

export type ReportSession = { date: string; log: ExerciseLog };
const dayMs = 86_400_000;
const dayNumber = (date: string) => Date.parse(`${date}T00:00:00Z`) / dayMs;
const dateKey = (day: number) => new Date(day * dayMs).toISOString().slice(0, 10);
const monday = (day: number) => day - ((day + 3) % 7 + 7) % 7;

export function calendarDays(month: string) {
  const first = dayNumber(`${month}-01`);
  const days: (string | null)[] = Array(first - monday(first)).fill(null);
  for (let day = first; dateKey(day).startsWith(`${month}-`); day++) days.push(dateKey(day));
  return days;
}

export function attendance(sessions: ReportSession[]) {
  const days = new Map<string, ReportSession[]>();
  for (const session of sessions) {
    if (!session.log.sets.length) continue;
    const existing = days.get(session.date);
    if (existing) existing.push(session);
    else days.set(session.date, [session]);
  }
  return days;
}

export function streak(dates: Iterable<string>, today: string, goal: number) {
  const thisMonday = monday(dayNumber(today));
  const counts = new Map<number, number>();
  for (const date of new Set(dates)) {
    if (date > today) continue;
    const week = monday(dayNumber(date));
    counts.set(week, (counts.get(week) ?? 0) + 1);
  }
  const qualified = [...counts].filter(([, count]) => count >= goal).map(([week]) => week).sort((a, b) => a - b);
  let previous = -Infinity;
  let run = 0;
  let best = 0;
  for (const week of qualified) {
    run = previous === week - 7 ? run + 1 : 1;
    best = Math.max(best, run);
    previous = week;
  }
  return { thisWeek: counts.get(thisMonday) ?? 0, current: previous >= thisMonday - 7 ? run : 0, best };
}

export function bestSeries(sessions: ReportSession[], exerciseId: string, unit: WeightUnit, today: string, weeks: 4 | 12) {
  const first = dateKey(dayNumber(today) - weeks * 7 + 1);
  return sessions.filter(({ date, log }) => date >= first && date <= today && log.exerciseId === exerciseId)
    .flatMap(({ date, log }) => {
      const set = topSet(log.sets.filter((entry) => entry.unit === unit));
      return set ? [{ date, set, id: log.workoutId, timestamp: log.completedAt }] : [];
    }).sort((a, b) => a.date.localeCompare(b.date) || a.timestamp - b.timestamp || a.id.localeCompare(b.id));
}
