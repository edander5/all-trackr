import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { Dialog } from '@/components/ui/dialog'
import { fetchExercises } from '@/lib/exercises'
import { addWorkoutExercise } from '@/lib/workouts'
import type { WorkoutExercise } from '@/lib/workouts'

type Props = { workoutId: number; included: number[]; onClose: () => void; onAdded: (entry: WorkoutExercise) => Promise<void> }

export function AddWorkoutExerciseDialog({ workoutId, included, onClose, onAdded }: Props) {
  const [search, setSearch] = useState('')
  const submitting = useRef(false)
  const filters = { search: search.trim(), muscleGroup: '' } as const
  const library = useQuery({
    queryKey: ['exercises', filters], queryFn: ({ signal }) => fetchExercises(filters, signal), retry: false, placeholderData: keepPreviousData,
  })
  const add = useMutation({
    mutationFn: (id: number) => addWorkoutExercise(workoutId, id), onSuccess: onAdded, onSettled: () => { submitting.current = false },
  })

  return (
    <Dialog title="Add Exercise" className="workout-search-dialog" busy={add.isPending} onClose={onClose}>
      <div className="workout-search-bar exercise-form">
        <input type="search" aria-label="Search Exercise Library" placeholder="Search exercises"
          value={search} readOnly={add.isPending} onChange={(event) => setSearch(event.target.value)} />
        <button type="button" className="button secondary" disabled={add.isPending} onClick={onClose}>Cancel</button>
      </div>
      <div className="workout-search-results" aria-busy={library.isFetching}>
        {library.isPending && <p role="status">Loading exercises…</p>}
        {library.isError && <p role="alert">{library.error.message} <button className="button secondary" onClick={() => void library.refetch()}>Retry</button></p>}
        {add.error && <p className="exercise-error" role="alert">{add.error.message}</p>}
        {library.data?.length ? (
          <ul className="workout-picker">
            {library.data.map((exercise) => {
              const alreadyAdded = included.includes(exercise.id)
              return (
                <li key={exercise.id}>
                  <button type="button" className="workout-picker-row" disabled={alreadyAdded || add.isPending || library.isPlaceholderData}
                    onClick={() => {
                      if (submitting.current) return
                      submitting.current = true
                      add.mutate(exercise.id)
                    }}>
                    <span>
                      <strong>{exercise.name}</strong>
                      <span className="workout-meta block">{exercise.muscle_group}{exercise.equipment && ` · ${exercise.equipment}`}</span>
                    </span>
                    {alreadyAdded && <span className="workout-meta">Added</span>}
                    {add.isPending && add.variables === exercise.id && <span role="status">Adding…</span>}
                  </button>
                </li>
              )
            })}
          </ul>
        ) : library.isSuccess && <p>{search.trim() ? 'No exercises match your search.' : 'The Exercise Library is empty. Add an exercise there first.'}</p>}
      </div>
    </Dialog>
  )
}
