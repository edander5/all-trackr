import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { Icon } from '@/components/icons'
import { updateWorkoutSet, workoutDetailKey } from '@/lib/workouts'
import type { WorkoutDetail, WorkoutSet } from '@/lib/workouts'

type Props = {
  workoutId: number
  exerciseId: number
  set: WorkoutSet
  busy: boolean
  onDirty: (id: number, dirty: boolean) => void
  onRemove: () => void
}

export function weightLabel(weight: string | null) {
  return weight === null ? '' : String(Number(weight))
}

export function WorkoutSetRow({ workoutId, exerciseId, set, busy, onDirty, onRemove }: Props) {
  const [draft, setDraft] = useState<{ weight: string; reps: string }>()
  const [error, setError] = useState('')
  const weightInput = useRef<HTMLInputElement>(null)
  const repsInput = useRef<HTMLInputElement>(null)
  const queryClient = useQueryClient()
  const detailKey = workoutDetailKey(workoutId)
  const fields = draft ?? { weight: weightLabel(set.weight), reps: String(set.reps ?? '') }
  const mutation = useMutation({
    mutationKey: detailKey,
    mutationFn: (payload: Parameters<typeof updateWorkoutSet>[3]) =>
      updateWorkoutSet(workoutId, exerciseId, set.id, payload),
    onSuccess: (saved) => {
      queryClient.setQueryData<WorkoutDetail>(detailKey, (current) => current && ({
        ...current,
        exercises: current.exercises.map((exercise) => exercise.id === exerciseId
          ? { ...exercise, sets: exercise.sets.map((row) => row.id === saved.id ? saved : row) }
          : exercise),
      }))
      setDraft(undefined)
      onDirty(set.id, false)
      void queryClient.invalidateQueries({ queryKey: detailKey })
    },
    onError: (failure) => setError(failure.message),
  })

  function edit(field: 'weight' | 'reps', value: string) {
    setDraft({ ...fields, [field]: value })
    onDirty(set.id, true)
    setError('')
  }

  function save(complete?: boolean) {
    if (mutation.isPending || (!draft && complete === undefined)) return
    const weight = fields.weight || null
    const reps = fields.reps === '' ? null : Number(fields.reps)
    if (weightInput.current?.validity.badInput || (weight !== null &&
      (!/^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(weight) || Number(weight) > 9_999_999.99))) {
      setError('Enter a nonnegative weight with up to two decimal places.')
      return
    }
    if (repsInput.current?.validity.badInput || (reps !== null &&
      (!Number.isInteger(reps) || reps < 1 || reps > 2_147_483_647))) {
      setError('Enter a positive whole number of reps.')
      return
    }
    if ((complete ?? set.is_completed) && (weight === null || reps === null)) {
      setError('Enter weight and reps to complete the set. Use 0 lbs for bodyweight.')
      return
    }

    setError('')
    mutation.mutate({
      ...(draft && { weight, reps }),
      ...(complete !== undefined && { is_completed: complete }),
    })
  }

  return (
    <tbody onBlur={(event) => {
      if (event.target instanceof HTMLInputElement && !event.currentTarget.contains(event.relatedTarget)) save()
    }}>
      <tr className={set.is_completed ? 'workout-set-completed' : undefined}>
        <th scope="row">{set.set_number}</th>
        <td>
          <input ref={weightInput} type="number" inputMode="decimal" min="0" step="0.01"
            aria-label={`Weight (lbs), set ${set.set_number}`} value={fields.weight}
            disabled={mutation.isPending} onChange={(event) => edit('weight', event.target.value)}
            onKeyDown={(event) => { if (event.key === 'Enter') save() }} />
        </td>
        <td>
          <input ref={repsInput} type="number" inputMode="numeric" min="1" step="1"
            aria-label={`Reps, set ${set.set_number}`} value={fields.reps}
            disabled={mutation.isPending} onChange={(event) => edit('reps', event.target.value)}
            onKeyDown={(event) => { if (event.key === 'Enter') save() }} />
        </td>
        <td className="workout-set-remove">
          <button type="button" className="button secondary workout-remove" onClick={onRemove} disabled={busy || mutation.isPending}
            aria-label={`Remove Set ${set.set_number}`} title={`Remove Set ${set.set_number}`}>
            <Icon name="x" className="size-4" />
          </button>
        </td>
      </tr>
      {(draft || error || mutation.isPending || !set.is_completed) && (
        <tr><td colSpan={4}>
          <div className="workout-set-feedback">
            {error && <p className="exercise-error" role="alert">{error}</p>}
            {mutation.isPending ? <p role="status">Saving set…</p> : (draft || !set.is_completed) && (
              <>
                {!set.is_completed && <button className="button secondary" disabled={busy} onClick={() => save(true)}>Complete Set</button>}
                {draft && <button className="button secondary" onClick={() => save()}>Save Set</button>}
                {draft && <button className="button secondary" onClick={() => {
                  setDraft(undefined)
                  setError('')
                  onDirty(set.id, false)
                }}>Discard Changes</button>}
              </>
            )}
          </div>
        </td></tr>
      )}
    </tbody>
  )
}
