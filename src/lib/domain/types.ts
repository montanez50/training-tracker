export type Weekday = 1 | 2 | 3 | 4 | 5 | 6 | 7;
export type WeightUnit = 'kg' | 'lb';
export type Crop = { x: number; y: number; width: number; height: number };
export type Targets = { targetSets: number; targetReps: number };
export type ExerciseDetails = { nickname: string | null; setupNotes: string; unit: WeightUnit; stepMilli: number };
export type Exercise = ExerciseDetails & {
  id: string; photoId: string | null; crop: Crop | null; thumbnail: Blob | null;
  createdAt: number; updatedAt: number;
};
export type Photo = { id: string; blob: Blob; mime: string; width: number; height: number };
export type RoutineEntry = Targets & { weekday: Weekday; exerciseId: string; sortOrder: number };
export type Workout = {
  id: string; localDate: string; routineWeekday: Weekday; startedAt: number; updatedAt: number;
};
export type RecordedSet = { weightMilli: number; reps: number; unit: WeightUnit };
export type DatedSet = { localDate: string; set: RecordedSet };
export type ExerciseLog = {
  workoutId: string; exerciseId: string; completedAt: number; updatedAt: number; plannedSets: number;
  sets: RecordedSet[];
  comparisonBaseline: { workoutId: string; completedAt: number; topSet: RecordedSet } | null;
};
export type Draft = {
  localDate: string; routineWeekday: Weekday; exerciseId: string; plannedSets: number; unit: WeightUnit;
  rows: { weightText: string; repsText: string }[]; baseLogUpdatedAt: number | null; updatedAt: number; revision?: string;
};
export type AppState = {
  key: 'main'; keepAwake: boolean; dataGeneration: string;
  timer: { id: string; durationSeconds: 60 | 90 | 120; deadlineAt: number; finishedAt: number | null } | null;
};
