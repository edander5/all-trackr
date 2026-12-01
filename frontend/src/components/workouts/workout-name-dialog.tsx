import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router'
import { Dialog } from '@/components/ui/dialog'
import type { Workout } from '@/lib/workouts'

type Props = {
  starting?: boolean
  initialName?: string
  continueTo?: string
  save: (name: string) => Promise<Workout>
  onSaved: (workout: Workout) => void
  onClose: () => void
  onError?: () => void
}

export function WorkoutNameDialog({ starting, initialName = '', continueTo, save, onSaved, onClose, onError }: Props) {
  const [name, setName] = useState(initialName)
  const [invalid, setInvalid] = useState(false)
  const mutation = useMutation({ mutationFn: save, onSuccess: onSaved, onError })
  const error = (invalid && 'Enter a workout name.') || mutation.error?.message

  return (
    <Dialog title={starting ? 'Start Workout' : 'Rename Workout'} busy={mutation.isPending} onClose={onClose}>
      <form className="exercise-form" onSubmit={(event) => {
        event.preventDefault()
        if (mutation.isPending || continueTo) return
        setInvalid(!name.trim())
        if (name.trim()) mutation.mutate(name.trim())
      }}>
        <label>
          Workout Name
          <input required autoFocus maxLength={120} placeholder="e.g. Push Day" value={name} disabled={mutation.isPending}
            onChange={(event) => { setName(event.target.value); setInvalid(false) }} />
        </label>
        {error && <p className="exercise-error" role="alert">{error}</p>}
        <div className="exercise-actions">
          <button type="button" className="button secondary" disabled={mutation.isPending} onClick={onClose}>Cancel</button>
          {continueTo ? <Link className="button" to={continueTo}>Continue Workout</Link> : (
            <button type="submit" className="button" disabled={mutation.isPending}>
              {mutation.isPending ? 'Saving…' : starting ? 'Start Workout' : 'Save Name'}
            </button>
          )}
        </div>
      </form>
    </Dialog>
  )
}
