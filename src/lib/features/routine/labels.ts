import type { Exercise } from '../../domain/types.ts';

export function exerciseLabel(exercise: Exercise) {
  return exercise.nickname ?? `Ejercicio ${exercise.id.slice(0, 5).toUpperCase()}`;
}
