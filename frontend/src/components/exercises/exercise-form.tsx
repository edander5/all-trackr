import { useMutation } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Dialog } from '@/components/ui/dialog'
import { createExercise, equipmentTypes, maxExerciseNameLength, muscleGroups, updateExercise } from '@/lib/exercises'
import type { Equipment, Exercise, ExerciseInput, MuscleGroup } from '@/lib/exercises'

type Props = {
  exercise?: Exercise
  initialName?: string
  submitLabel?: string
  onClose: () => void
  onSaved: (exercise: Exercise) => void
}

export function ExerciseForm({ exercise, initialName = '', submitLabel = 'Save Exercise', onClose, onSaved }: Props) {
  const [name, setName] = useState(exercise?.name ?? initialName)
  const [muscleGroup, setMuscleGroup] = useState<MuscleGroup | ''>(exercise?.muscle_group ?? '')
  const [equipment, setEquipment] = useState<Equipment | ''>(exercise?.equipment ?? '')
  const [formError, setFormError] = useState('')
  const submitting = useRef(false)
  const save = useMutation({
    mutationFn: (input: ExerciseInput) => exercise ? updateExercise(exercise.id, input) : createExercise(input),
    onSuccess: onSaved,
    onSettled: () => { submitting.current = false },
  })

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting.current || save.isPending) return
    const trimmedName = name.trim()
    if (!trimmedName || !muscleGroup) {
      setFormError('Enter an exercise name and choose a muscle group.')
      return
    }
    setFormError('')
    submitting.current = true
    save.mutate({ name: trimmedName, muscle_group: muscleGroup, equipment: equipment || null })
  }

  const error = formError || save.error?.message
  return (
    <Dialog title={exercise ? 'Edit Exercise' : 'Add Exercise'} busy={save.isPending} onClose={onClose}>
      <form className="exercise-form" onSubmit={submit}>
        <label>
          Exercise Name
          <input required autoFocus maxLength={maxExerciseNameLength} disabled={save.isPending}
            placeholder="e.g. Incline Dumbbell Press" value={name} onChange={(event) => setName(event.target.value)} />
        </label>
        <label>
          Muscle Group
          <select required disabled={save.isPending} value={muscleGroup}
            onChange={(event) => setMuscleGroup(event.target.value as MuscleGroup | '')}>
            <option value="" disabled>Choose a muscle group</option>
            {muscleGroups.map((group) => <option key={group}>{group}</option>)}
          </select>
        </label>
        <label>
          Equipment <span className="text-muted-foreground">(optional)</span>
          <select disabled={save.isPending} value={equipment}
            onChange={(event) => setEquipment(event.target.value as Equipment | '')}>
            <option value="">None</option>
            {equipmentTypes.map((type) => <option key={type}>{type}</option>)}
          </select>
        </label>
        {error && <p className="exercise-error" role="alert">{error}</p>}
        <div className="exercise-actions">
          <button type="button" className="button secondary" disabled={save.isPending} onClick={onClose}>Cancel</button>
          <button type="submit" className="button" disabled={save.isPending}>
            {save.isPending ? 'Saving…' : submitLabel}
          </button>
        </div>
      </form>
    </Dialog>
  )
}
