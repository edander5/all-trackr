import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { addWorkoutSet, workoutDetailKey } from '@/lib/workouts'
import type { WorkoutDetail, WorkoutExercise, WorkoutSet } from '@/lib/workouts'
import { weightLabel } from './workout-set-row'

type Props = { workoutId: number; entry: WorkoutExercise; blocked: boolean; onRecorded: () => void }

export function NextWorkoutSet({ workoutId, entry, blocked, onRecorded }: Props) {
  const [draft, setDraft] = useState<{ weight?: string; reps?: string }>({})
  const submitting = useRef(false)
  const previous = entry.sets.reduce<WorkoutSet | undefined>((latest, set) => {
    if (!set.is_completed || !set.completed_at) return latest
    return !latest?.completed_at || Date.parse(set.completed_at) >= Date.parse(latest.completed_at) ? set : latest
  }, undefined)
  const weight = draft.weight ?? weightLabel(previous?.weight ?? null)
  const reps = draft.reps ?? String(previous?.reps ?? '')
  const queryClient = useQueryClient()
  const detailKey = workoutDetailKey(workoutId)
  const record = useMutation({
    mutationKey: detailKey,
    mutationFn: (values: { weight: string; reps: number }) => addWorkoutSet(workoutId, entry.id, values),
    onSuccess: async (saved) => {
      if (saved.is_completed) onRecorded()
      await queryClient.cancelQueries({ queryKey: detailKey })
      queryClient.setQueryData<WorkoutDetail>(detailKey, (current) => current && ({
        ...current,
        exercises: current.exercises.map((exercise) => exercise.id === entry.id
          ? { ...exercise, sets: [...exercise.sets.filter((set) => set.id !== saved.id), saved]
            .sort((a, b) => a.set_number - b.set_number) }
          : exercise),
      }))
      setDraft({})
      await queryClient.invalidateQueries({ queryKey: detailKey })
    },
    onSettled: () => { submitting.current = false },
  })

  return (
    <form className="workout-next-set" aria-label={`Next set for ${entry.exercise.name}`} onSubmit={(event) => {
      event.preventDefault()
      if (blocked || submitting.current || !event.currentTarget.reportValidity()) return
      submitting.current = true
      record.mutate({ weight, reps: Number(reps) })
    }}>
      <h4>Next Set</h4>
      <div className="workout-next-set-fields">
        <label>Weight (lbs)
          <input type="number" inputMode="decimal" required min="0" max="9999999.99" step="0.01"
            value={weight} disabled={record.isPending}
            onChange={(event) => setDraft({ ...draft, weight: event.target.value })} />
        </label>
        <label>Reps
          <input type="number" inputMode="numeric" required min="1" max="2147483647" step="1"
            value={reps} disabled={record.isPending}
            onChange={(event) => setDraft({ ...draft, reps: event.target.value })} />
        </label>
        <button type="submit" className="button" disabled={blocked || record.isPending}>
          {record.isPending ? 'Recording…' : 'Add Set'}
        </button>
      </div>
      {record.isError && <p className="exercise-error" role="alert">{record.error.message}</p>}
    </form>
  )
}
