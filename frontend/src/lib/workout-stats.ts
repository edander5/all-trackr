import { useQuery } from '@tanstack/react-query'
import { apiRequest } from '@/lib/api'

export const statsKey = ['workout-stats'] as const
export const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
export type Window = { start_date: string | null; end_date: string; timezone: string }
export type Muscle = { muscle_group: string; workout_count: number; workouts_per_week: number | null; last_trained: string; days_since: number }
export type RecordMark = {
  exercise_id: number; exercise_name: string; record_type: string; workout_id: number
  date: string; value: number; unit: string; baseline: boolean; weight: number | null
  reps: number; set_count: number | null
  avg_reps_at_weight: number | null
}
export type Performance = {
  workout_id: number; workout_name: string; workout_exercise_id: number; exercise_id: number
  date: string; set_count: number; total_reps: number; max_reps: number; avg_reps: number
  max_weight: number; avg_weight: number; volume: number; estimated_1rm: number | null
}
export type Overview = {
  window: Window; workout_count: number; workouts_per_week: number | null; avg_duration_seconds: number | null
  avg_exercises_per_workout: number | null; avg_sets_per_workout: number | null
  avg_reps_per_set: number | null; avg_reps_per_workout: number | null; avg_sets_per_exercise: number | null
  pr_count: number; muscle_groups: Muscle[]
}
export type ExerciseStats = {
  exercise_name: string; equipment: string | null; performances: Performance[]
  latest: Performance | null; previous: Performance | null; change: Partial<Record<Metric, number>>
  summary: {
    workout_count: number; max_weight: number | null; avg_weight: number | null; avg_reps: number | null
    avg_sets_per_workout: number | null; avg_reps_per_workout: number | null; avg_volume_per_workout: number | null
    estimated_1rm: number | null; last_performed: string | null
  }
}
export type Metric = 'max_weight' | 'avg_weight' | 'max_reps' | 'avg_reps' | 'total_reps' | 'volume' | 'estimated_1rm'
export type Bucket = { start_date: string; workout_count: number; avg_duration_seconds: number | null }
export type Activity = {
  window: Window; workouts_per_week: number | null; weeks: Bucket[]; months: Bucket[]
  active_days: Record<string, number>; current_streak: number; longest_streak: number; muscle_groups: Muscle[]
}
export type WorkoutStats = {
  duration_seconds: number | null; exercise_count: number; set_count: number; rep_count: number
  avg_reps: number | null; muscle_groups: string[]; exercises: Performance[]; records: RecordMark[]
}
export function useWorkoutStats<T>(path: string, params = '', enabled = true) {
  const query = new URLSearchParams(params)
  query.set('timezone', timezone)
  const search = query.toString()
  return useQuery({
    queryKey: [...statsKey, path, search], enabled, retry: false,
    queryFn: ({ signal }) => apiRequest<T>(`/api/workout-stats/${path}?${search}`, { signal }),
  })
}
