import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { Dialog } from '@/components/ui/dialog'
import { removeWorkoutSet, updateWorkoutSet, workoutDetailKey } from '@/lib/workouts'
import type { WorkoutDetail, WorkoutSet } from '@/lib/workouts'

type Props = {
  workoutId: number
  exerciseId: number
  set: WorkoutSet
  bodyweight: boolean
  onDirty: (id: number, dirty: boolean) => void
  onClose: () => void
}

export function weightLabel(weight: string | null) {
  return weight === null ? '' : String(Number(weight))
}

export function EditWorkoutSetDialog({ workoutId, exerciseId, set, bodyweight, onDirty, onClose }: Props) {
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
      onClose()
      void queryClient.invalidateQueries({ queryKey: detailKey })
    },
    onError: (failure) => setError(failure.message),
  })

  const removal = useMutation({
    mutationKey: detailKey,
    mutationFn: () => removeWorkoutSet(workoutId, exerciseId, set.id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: detailKey })
      onClose()
    },
  })
  const busy = mutation.isPending || removal.isPending

  function edit(field: 'weight' | 'reps', value: string) {
    setDraft({ ...fields, [field]: value })
    onDirty(set.id, true)
    setError('')
    removal.reset()
  }

  function save(complete?: boolean) {
    if (busy || (!draft && complete === undefined)) return
    const completing = complete ?? set.is_completed
    const weight = fields.weight || null
    const reps = fields.reps === '' ? null : Number(fields.reps)
    if (!bodyweight && (weightInput.current?.validity.badInput || (weight !== null &&
      (!/^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(weight) || Number(weight) > 9_999_999.99)))) {
      setError('Enter a nonnegative weight with up to two decimal places.')
      return
    }
    if (repsInput.current?.validity.badInput || (reps !== null &&
      (!Number.isInteger(reps) || reps < 1 || reps > 2_147_483_647))) {
      setError('Enter a positive whole number of reps.')
      return
    }
    if (completing && (reps === null || (!bodyweight && weight === null))) {
      setError(bodyweight ? 'Enter reps to complete the set.' : 'Enter weight and reps to complete the set.')
      return
    }

    setError('')
    removal.reset()
    mutation.mutate({
      ...(draft && { reps }),
      ...(!bodyweight && draft && { weight }),
      ...(bodyweight && completing && set.weight === null && { weight: '0' }),
      ...(complete !== undefined && { is_completed: complete }),
    })
  }

  const message = error || removal.error?.message
  return (
    <Dialog title={`Edit Set ${set.set_number}`} busy={busy} onClose={onClose}>
      <form className="exercise-form" noValidate onSubmit={(event) => {
        event.preventDefault()
        save()
      }}>
        {!bodyweight && <label>
          Weight (lbs)
          <input ref={weightInput} type="number" inputMode="decimal" min="0" step="0.01"
            value={fields.weight} disabled={busy} onChange={(event) => edit('weight', event.target.value)} />
        </label>}
        <label>
          Reps
          <input ref={repsInput} type="number" inputMode="numeric" min="1" step="1"
            value={fields.reps} disabled={busy} onChange={(event) => edit('reps', event.target.value)} />
        </label>
        {message && <p className="exercise-error" role="alert">{message}</p>}
        <div className="exercise-actions">
          <button type="button" className="button secondary" disabled={busy} onClick={() => {
            setError('')
            removal.mutate()
          }}>{removal.isPending ? 'Removing…' : 'Remove Set'}</button>
          <button type="button" className="button secondary" disabled={busy} onClick={onClose}>Cancel</button>
          {!set.is_completed && <button type="button" className="button secondary" disabled={busy}
            onClick={() => save(true)}>Complete Set</button>}
          <button type="submit" className="button" disabled={busy || !draft}>
            {mutation.isPending ? 'Saving…' : 'Save Set'}
          </button>
        </div>
      </form>
    </Dialog>
  )
}
