import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { useRef, useState } from 'react'
import { addWorkoutSet, workoutDetailKey } from '@/lib/workouts'
import type { WorkoutDetail, WorkoutExercise, WorkoutSet } from '@/lib/workouts'
import { BarbellPlateDialog } from './barbell-plate-dialog'
import { weightLabel } from './edit-workout-set-dialog'

type Props = { workoutId: number; entry: WorkoutExercise; blocked: boolean; onRecorded: () => void }

const maxWeight = 9_999_999.99
const maxReps = 2_147_483_647

type SetFieldProps = {
  label: string
  action?: ReactNode
  value: string
  min: number
  max: number
  increment: number
  disabled: boolean
  onChange: (value: string) => void
}

function SetField({ label, action, value, min, max, increment, disabled, onChange }: SetFieldProps) {
  const isWeight = min === 0
  const current = Number(value) || 0
  function adjust(delta: number) {
    const next = Math.min(max, Math.max(min, current + delta))
    onChange(String(Number(next.toFixed(isWeight ? 2 : 0))))
  }

  return (
    <div className="workout-set-field">
      <div className="workout-set-field-heading"><span>{label}</span>{action}</div>
      <div className="workout-stepper">
        <button type="button" className="button secondary" aria-label={`Decrease ${label}`}
          disabled={disabled || current <= min} onClick={() => adjust(-increment)}>−</button>
        <input type="number" aria-label={label} inputMode={isWeight ? 'decimal' : 'numeric'}
          required min={min} max={max} step={isWeight ? '0.01' : '1'} value={value} disabled={disabled}
          onChange={(event) => onChange(event.target.value)} />
        <button type="button" className="button secondary" aria-label={`Increase ${label}`}
          disabled={disabled || current >= max} onClick={() => adjust(increment)}>+</button>
      </div>
    </div>
  )
}

export function NextWorkoutSet({ workoutId, entry, blocked, onRecorded }: Props) {
  const [draft, setDraft] = useState<{ weight?: string; reps?: string }>({})
  const [showPlates, setShowPlates] = useState(false)
  const submitting = useRef(false)
  const previous = entry.sets.reduce<WorkoutSet | undefined>((latest, set) => {
    if (!set.is_completed || !set.completed_at) return latest
    return !latest?.completed_at || Date.parse(set.completed_at) >= Date.parse(latest.completed_at) ? set : latest
  }, undefined)
  const bodyweight = entry.exercise.equipment === 'Bodyweight'
  const weight = bodyweight ? '0' : draft.weight ?? weightLabel(previous?.weight ?? null)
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

  return (<>
    <form className="workout-next-set" aria-label={`Next set for ${entry.exercise.name}`} onSubmit={(event) => {
      event.preventDefault()
      if (blocked || submitting.current || !event.currentTarget.reportValidity()) return
      submitting.current = true
      record.mutate({ weight, reps: Number(reps) })
    }}>
      <h4>Next Set</h4>
      <div className="workout-next-set-fields" data-bodyweight={bodyweight}>
        {!bodyweight && <SetField label="Weight (lbs)" value={weight} min={0} max={maxWeight} increment={5}
          action={entry.exercise.equipment === 'Barbell' && (
            <button type="button" className="button secondary workout-plate-trigger" disabled={record.isPending}
              onClick={() => setShowPlates(true)}>Plate Calculator</button>
          )} disabled={record.isPending} onChange={(weight) => setDraft({ ...draft, weight })} />}
        <SetField label="Reps" value={reps} min={1} max={maxReps} increment={1}
          disabled={record.isPending} onChange={(reps) => setDraft({ ...draft, reps })} />
        <button type="submit" className="button" disabled={blocked || record.isPending}>
          {record.isPending ? 'Recording…' : 'Add Set'}
        </button>
      </div>
      {record.isError && <p className="exercise-error" role="alert">{record.error.message}</p>}
    </form>
    {showPlates && <BarbellPlateDialog maxWeight={maxWeight} onClose={() => setShowPlates(false)}
      onApply={(total) => { setDraft({ ...draft, weight: String(total) }); setShowPlates(false) }} />}
  </>)
}
