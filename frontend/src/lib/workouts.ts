import { apiRequest } from '@/lib/api'
import type { Exercise } from '@/lib/exercises'

export type WorkoutStatus = 'in_progress' | 'completed'

export type Workout = {
  id: number
  name: string
  status: WorkoutStatus
  started_at: string
  completed_at: string | null
  created_at: string
  updated_at: string
}

export type WorkoutSummary = Workout & { exercise_count: number; completed_set_count: number }

export type WorkoutSet = {
  id: number
  set_number: number
  weight: string | null
  reps: number | null
  is_completed: boolean
  completed_at: string | null
}

export type WorkoutExercise = {
  id: number
  exercise_id: number
  position: number
  is_finished: boolean
  finished_at: string | null
  exercise: Pick<Exercise, 'id' | 'name' | 'muscle_group' | 'equipment'>
  intervals: { id: number; work_seconds: number; rest_seconds: number; completed_rounds: number; weight: string | null }[]
  sets: WorkoutSet[]
}

export type WorkoutDetail = Workout & { exercises: WorkoutExercise[] }

type SetUpdate = Partial<Pick<WorkoutSet, 'weight' | 'reps' | 'is_completed'>>
const workoutsPath = '/api/workouts'
const exercisesPath = (workout: number) => `${workoutsPath}/${workout}/exercises`
const setsPath = (workout: number, exercise: number) => `${exercisesPath(workout)}/${exercise}/sets`

export const workoutListKey = ['workout-list'] as const
export const workoutDetailKey = (id: number) => ['workout-detail', id] as const

export function fetchWorkouts(signal: AbortSignal) {
  return apiRequest<WorkoutSummary[]>(workoutsPath, { signal })
}

export function fetchWorkout(id: number, signal: AbortSignal) {
  return apiRequest<WorkoutDetail>(`${workoutsPath}/${id}`, { signal })
}

export function startWorkout(name: string) {
  return apiRequest<Workout>(workoutsPath, { method: 'POST', body: { name } })
}

export function deleteWorkout(id: number) {
  return apiRequest<void>(`${workoutsPath}/${id}`, { method: 'DELETE' })
}

export function renameWorkout(id: number, name: string) {
  return apiRequest<Workout>(`${workoutsPath}/${id}`, { method: 'PATCH', body: { name } })
}

export function addWorkoutExercise(workout: number, exercise: number) {
  return apiRequest<WorkoutExercise>(exercisesPath(workout), { method: 'POST', body: { exercise_id: exercise } })
}

export function setWorkoutExerciseFinished(workout: number, exercise: number, finished: boolean) {
  return apiRequest<WorkoutExercise>(`${exercisesPath(workout)}/${exercise}`, {
    method: 'PATCH', body: { is_finished: finished },
  })
}

export function removeWorkoutExercise(workout: number, exercise: number) {
  return apiRequest<void>(`${exercisesPath(workout)}/${exercise}`, { method: 'DELETE' })
}

export function addWorkoutSet(workout: number, exercise: number, values: { weight: string; reps: number }) {
  return apiRequest<WorkoutSet>(setsPath(workout, exercise), {
    method: 'POST', body: { ...values, is_completed: true },
  })
}

export function updateWorkoutSet(workout: number, exercise: number, set: number, body: SetUpdate) {
  return apiRequest<WorkoutSet>(`${setsPath(workout, exercise)}/${set}`, { method: 'PATCH', body })
}

export function removeWorkoutSet(workout: number, exercise: number, set: number) {
  return apiRequest<void>(`${setsPath(workout, exercise)}/${set}`, { method: 'DELETE' })
}

export function finishWorkout(id: number) {
  return apiRequest<Workout>(`${workoutsPath}/${id}/finish`, { method: 'POST' })
}
