import { useMutation } from '@tanstack/react-query'
import { deleteExercise } from '@/lib/exercises'
import type { Exercise } from '@/lib/exercises'
import { Dialog } from '@/components/ui/dialog'

type Props = { exercise: Exercise; onClose: () => void; onDeleted: () => void }

export function DeleteExerciseDialog({ exercise, onClose, onDeleted }: Props) {
  const remove = useMutation({
    mutationFn: () => deleteExercise(exercise.id),
    onSuccess: onDeleted,
  })

  return (
    <Dialog title="Delete Exercise" busy={remove.isPending} onClose={onClose}>
      <p>Delete “{exercise.name}” from your exercise library?</p>
      {remove.error && <p className="exercise-error" role="alert">{remove.error.message}</p>}
      <div className="exercise-actions">
        <button className="button secondary" type="button" autoFocus disabled={remove.isPending} onClick={onClose}>Cancel</button>
        <button className="button exercise-danger" type="button" disabled={remove.isPending} onClick={() => remove.mutate()}>
          {remove.isPending ? 'Deleting…' : 'Delete Exercise'}
        </button>
      </div>
    </Dialog>
  )
}
