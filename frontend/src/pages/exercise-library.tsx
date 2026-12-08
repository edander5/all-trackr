import { statsKey } from "@/lib/workout-stats"
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { Card } from '@/components/ui/card'
import { WorkoutNavigation } from '@/components/workouts/workout-navigation'
import { DeleteExerciseDialog } from '@/components/exercises/delete-exercise-dialog'
import { ExerciseForm } from '@/components/exercises/exercise-form'
import { fetchExercises, muscleGroups } from '@/lib/exercises'
import type { Exercise, MuscleGroup } from '@/lib/exercises'
import './workouts.css'

type Dialog = { action: 'add' } | { action: 'edit' | 'delete'; exercise: Exercise }

export function ExerciseLibrary() {
  const [search, setSearch] = useState('')
  const [muscleGroup, setMuscleGroup] = useState<MuscleGroup | ''>('')
  const [dialog, setDialog] = useState<Dialog>()
  const [notice, setNotice] = useState('')
  const addButton = useRef<HTMLButtonElement>(null)
  const filters = { search: search.trim(), muscleGroup }
  const filtered = Boolean(filters.search || muscleGroup)
  const queryClient = useQueryClient()
  const exercises = useQuery({
    queryKey: ['exercises', filters],
    queryFn: ({ signal }) => fetchExercises(filters, signal),
    retry: false,
  })

  function finish(message: string) {
    setNotice(message)
    setDialog(undefined)
    void queryClient.invalidateQueries({ queryKey: ['exercises'] })
    void queryClient.invalidateQueries({ queryKey: statsKey })
    // A changed or deleted exercise can disappear from the current filter.
    requestAnimationFrame(() => addButton.current?.focus())
  }

  function openDialog(next: Dialog) {
    setNotice('')
    setDialog(next)
  }

  return (
    <>
      <header className="page-header">
        <h1>Workouts<span aria-hidden="true">.</span></h1>
      </header>
      <WorkoutNavigation />
      <section className="exercise-library" aria-labelledby="exercise-library-heading">
        <header className="exercise-library-heading">
          <div>
            <h2 id="exercise-library-heading">Exercise Library</h2>
            <p>Build and manage your personal exercise library.</p>
          </div>
          <button ref={addButton} className="button" type="button" onClick={() => openDialog({ action: 'add' })}>
            Add Exercise
          </button>
        </header>
        <div className="exercise-filters">
          <label>
            Search by name
            <input type="search" placeholder="Search exercises…" value={search} onChange={(event) => setSearch(event.target.value)} />
          </label>
          <label>
            Muscle group
            <select value={muscleGroup} onChange={(event) => setMuscleGroup(event.target.value as MuscleGroup | '')}>
              <option value="">All exercises</option>
              {muscleGroups.map((group) => <option key={group}>{group}</option>)}
            </select>
          </label>
        </div>
        <p role="status" className="exercise-notice">{notice}</p>
        {exercises.isPending && <p role="status" className="text-muted-foreground">Loading exercises…</p>}
        {exercises.isError && (
          <Card className="exercise-state">
            <p role="alert">{exercises.error.message}</p>
            <button className="button secondary" type="button" disabled={exercises.isFetching} onClick={() => void exercises.refetch()}>
              Retry
            </button>
          </Card>
        )}
        {exercises.isSuccess && (exercises.data.length ? (
          <ul className="exercise-list">
            {exercises.data.map((exercise) => (
              <li key={exercise.id}>
                <Card className="exercise-row">
                  <div>
                    <h3>{exercise.name}</h3>
                    <p>{exercise.muscle_group}{exercise.equipment && ` · ${exercise.equipment}`}</p>
                  </div>
                  <div className="exercise-actions">
                    <button className="button secondary" type="button" aria-label={`Edit ${exercise.name}`}
                      onClick={() => openDialog({ action: 'edit', exercise })}>Edit</button>
                    <button className="button secondary exercise-danger" type="button" aria-label={`Delete ${exercise.name}`}
                      onClick={() => openDialog({ action: 'delete', exercise })}>Delete</button>
                  </div>
                </Card>
              </li>
            ))}
          </ul>
        ) : (
          <Card className="exercise-state">
            <p>{filtered ? 'No exercises match the current filters.' : 'No exercises yet. Add your first exercise to start building your workout library.'}</p>
            {filtered ? (
              <button className="button secondary" type="button" onClick={() => { setSearch(''); setMuscleGroup('') }}>
                Clear filters
              </button>
            ) : (
              <button className="button" type="button" onClick={() => openDialog({ action: 'add' })}>Add Exercise</button>
            )}
          </Card>
        ))}
      </section>
      {dialog?.action === 'delete' ? (
        <DeleteExerciseDialog exercise={dialog.exercise} onClose={() => setDialog(undefined)}
          onDeleted={() => finish(`Deleted ${dialog.exercise.name}.`)} />
      ) : dialog && (
        <ExerciseForm exercise={dialog.action === 'edit' ? dialog.exercise : undefined}
          onClose={() => setDialog(undefined)}
          onSaved={(exercise) => finish(dialog.action === 'edit' ? `Updated ${exercise.name}.` : `Added ${exercise.name}.`)} />
      )}
    </>
  )
}
