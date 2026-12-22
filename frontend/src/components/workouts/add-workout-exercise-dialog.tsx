import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { ExerciseForm } from '@/components/exercises/exercise-form'
import { Dialog } from '@/components/ui/dialog'
import { ApiError } from '@/lib/api'
import { fetchExercises } from '@/lib/exercises'
import type { Exercise } from '@/lib/exercises'
import { addWorkoutExercise, fetchWorkout, workoutDetailKey } from '@/lib/workouts'
import type { WorkoutExercise } from '@/lib/workouts'

type Props = { workoutId: number; included: number[]; onClose: () => void; onAdded: (entry: WorkoutExercise) => Promise<void> }

export function AddWorkoutExerciseDialog({ workoutId, included, onClose, onAdded }: Props) {
  const [search, setSearch] = useState('')
  const [creating, setCreating] = useState(false)
  const [savedExercise, setSavedExercise] = useState<Exercise>()
  const createButton = useRef<HTMLButtonElement>(null)
  const submitting = useRef(false)
  const queryClient = useQueryClient()
  const filters = { search: search.trim(), muscleGroup: '' } as const
  const library = useQuery({
    queryKey: ['exercises', filters], queryFn: ({ signal }) => fetchExercises(filters, signal), retry: false, placeholderData: keepPreviousData,
  })
  const add = useMutation({
    mutationFn: async (id: number) => {
      try {
        return await addWorkoutExercise(workoutId, id)
      } catch (error) {
        if (error instanceof ApiError && error.status === 409) {
          // A request that timed out may have already added this exercise.
          const workout = await queryClient.fetchQuery({
            queryKey: workoutDetailKey(workoutId),
            queryFn: ({ signal }) => fetchWorkout(workoutId, signal),
            retry: false,
          }).catch(() => undefined)
          const entry = workout?.exercises.find((exercise) => exercise.exercise_id === id)
          if (entry) return entry
        }
        throw error
      }
    },
    onSuccess: onAdded,
    onSettled: () => { submitting.current = false },
  })
  const addingSaved = savedExercise?.id === add.variables ? savedExercise : undefined
  const results = library.data?.filter(({ id }) => id !== addingSaved?.id)

  function addToWorkout(id: number) {
    if (submitting.current) return
    submitting.current = true
    add.mutate(id)
  }

  function handleCreated(exercise: Exercise) {
    setCreating(false)
    setSavedExercise(exercise)
    void queryClient.invalidateQueries({ queryKey: ['exercises'] })
    addToWorkout(exercise.id)
  }

  if (creating) {
    return <ExerciseForm initialName={filters.search} submitLabel="Save and Add to Workout" onSaved={handleCreated}
      onClose={() => {
        setCreating(false)
        requestAnimationFrame(() => createButton.current?.focus())
      }} />
  }

  return (
    <Dialog title="Add Exercise" className="workout-search-dialog" busy={add.isPending} onClose={onClose}>
      <div className="workout-search-bar exercise-form">
        <input type="search" aria-label="Search Exercise Library" placeholder="Search exercises"
          value={search} readOnly={add.isPending} onChange={(event) => setSearch(event.target.value)} />
        <button type="button" className="button secondary" disabled={add.isPending} onClick={onClose}>Cancel</button>
        <button ref={createButton} type="button" className="button secondary workout-create-exercise" disabled={add.isPending}
          onClick={() => setCreating(true)}>Add to Exercise Library</button>
      </div>
      <div className="workout-search-results" aria-busy={library.isFetching}>
        {library.isPending && <p role="status">Loading exercises…</p>}
        {library.isError && <p role="alert">{library.error.message} <button className="button secondary" onClick={() => void library.refetch()}>Retry</button></p>}
        {addingSaved && add.isPending && <p role="status">Adding {addingSaved.name} to the workout…</p>}
        {add.error && (addingSaved ? (
          <div className="workout-stack">
            <p className="exercise-error" role="alert">
              Saved {addingSaved.name} to the Exercise Library. The workout add failed. {add.error.message}
            </p>
            <button type="button" className="button secondary" onClick={() => addToWorkout(addingSaved.id)}>Retry Adding to Workout</button>
          </div>
        ) : <p className="exercise-error" role="alert">{add.error.message}</p>)}
        {results?.length ? (
          <ul className="workout-picker">
            {results.map((exercise) => {
              const alreadyAdded = included.includes(exercise.id)
              return (
                <li key={exercise.id}>
                  <button type="button" className="workout-picker-row" disabled={alreadyAdded || add.isPending || library.isPlaceholderData}
                    onClick={() => addToWorkout(exercise.id)}>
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
        ) : library.isSuccess && !addingSaved && <p>{filters.search ? 'No exercises match your search.' : 'The Exercise Library is empty.'}</p>}
      </div>
    </Dialog>
  )
}
