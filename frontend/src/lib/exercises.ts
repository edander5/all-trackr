import { apiRequest } from '@/lib/api'

export const muscleGroups = ['Chest', 'Back', 'Shoulders', 'Biceps', 'Triceps', 'Legs', 'Core', 'Other'] as const
export const equipmentTypes = ['Barbell', 'Dumbbell', 'Machine', 'Cable', 'Bodyweight', 'Kettlebell', 'Other'] as const
export const maxExerciseNameLength = 120

export type MuscleGroup = typeof muscleGroups[number]
export type Equipment = typeof equipmentTypes[number]

export type ExerciseInput = {
  name: string
  muscle_group: MuscleGroup
  equipment?: Equipment | null
}

export type Exercise = ExerciseInput & {
  id: number
  equipment: Equipment | null
  created_at: string
  updated_at: string
}

export type ExerciseFilters = { search: string; muscleGroup: MuscleGroup | '' }

const path = '/api/exercises'

export function fetchExercises({ search, muscleGroup }: ExerciseFilters, signal?: AbortSignal) {
  const params = new URLSearchParams()
  if (search) params.set('search', search)
  if (muscleGroup) params.set('muscle_group', muscleGroup)
  return apiRequest<Exercise[]>(params.size ? `${path}?${params}` : path, { signal })
}

export function fetchExercise(id: number, signal?: AbortSignal) {
  return apiRequest<Exercise>(`${path}/${id}`, { signal })
}

export function createExercise(body: ExerciseInput) {
  return apiRequest<Exercise>(path, { method: 'POST', body })
}

export function updateExercise(id: number, body: Partial<ExerciseInput>) {
  return apiRequest<Exercise>(`${path}/${id}`, { method: 'PATCH', body })
}

export function deleteExercise(id: number) {
  return apiRequest<void>(`${path}/${id}`, { method: 'DELETE' })
}
