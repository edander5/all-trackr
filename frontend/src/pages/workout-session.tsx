import { Intervals } from "@/components/workouts/interval"
import { CompletedExerciseStats, CompletedWorkoutStats } from "@/components/workouts/completed-workout-stats"
import { statsKey } from "@/lib/workout-stats"
import { useIsMutating, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { Icon } from '@/components/icons'
import { Card } from '@/components/ui/card'
import { Dialog } from '@/components/ui/dialog'
import { AddWorkoutExerciseDialog } from '@/components/workouts/add-workout-exercise-dialog'
import { NextWorkoutSet } from '@/components/workouts/next-workout-set'
import { WorkoutDuration } from '@/components/workouts/workout-duration'
import { WorkoutNameDialog } from '@/components/workouts/workout-name-dialog'
import { RestPresets, WorkoutRestTimer } from '@/components/workouts/workout-rest-timer'
import { useRestTimer } from '@/hooks/use-rest-timer'
import { EditWorkoutSetDialog, weightLabel } from '@/components/workouts/edit-workout-set-dialog'
import {
  fetchWorkout, finishWorkout, removeWorkoutExercise,
  renameWorkout, setWorkoutExerciseFinished, workoutDetailKey, workoutListKey,
} from '@/lib/workouts'
import type { WorkoutDetail, WorkoutExercise } from '@/lib/workouts'

type SessionDialog = 'add' | 'rename' | 'finish' | { remove: WorkoutExercise } | { editSet: number; exerciseId: number }

export function WorkoutSessionPage() {
  const id = Number(useParams().workoutId)
  const valid = Number.isSafeInteger(id) && id > 0
  const query = useQuery({
    queryKey: workoutDetailKey(id), queryFn: ({ signal }) => fetchWorkout(id, signal), enabled: valid, retry: false,
  })

  return (
    <>
      {query.data?.status !== 'in_progress' && <Link className="workout-back" to="/workouts">← Back to Workouts</Link>}
      {!valid && <p role="alert">Workout not found.</p>}
      {valid && query.isPending && <p role="status">Loading workout…</p>}
      {query.isError && <Card className="workout-panel workout-empty">
        <p role="alert">{query.error.message}</p>
        <button className="button secondary" onClick={() => void query.refetch()}>Retry</button>
      </Card>}
      {query.data && <WorkoutSession key={id} workout={query.data} />}
    </>
  )
}

function WorkoutSession({ workout }: { workout: WorkoutDetail }) {
  const [dialog, setDialog] = useState<SessionDialog>()
  const [addedExercise, setAddedExercise] = useState('')
  const [dirtySets, setDirtySets] = useState<Set<number>>(() => new Set())
  const queryClient = useQueryClient()
  const detailKey = workoutDetailKey(workout.id)
  const pendingSets = useIsMutating({ mutationKey: detailKey })
  const active = workout.status === 'in_progress'
  const rest = useRestTimer(workout.id, active)
  const rounds = workout.exercises.reduce((n, e) => n + e.intervals.reduce((sum, i) => sum + i.completed_rounds, 0), 0)
  const completedSets = workout.exercises.reduce((count, exercise) =>
    count + exercise.sets.filter((set) => set.is_completed).length, 0)

  function setDirty(id: number, dirty: boolean) {
    setDirtySets((previous) => {
      const next = new Set(previous)
      if (dirty) next.add(id)
      else next.delete(id)
      return next
    })
  }

  // Ignore drafts for rows removed from another tab.
  const hasDrafts = workout.exercises.some((exercise) => exercise.sets.some((set) => dirtySets.has(set.id)))

  useEffect(() => {
    if (!active || !hasDrafts) return
    function warn(event: BeforeUnloadEvent) {
      event.preventDefault()
      event.returnValue = true
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [active, hasDrafts])

  function refresh() {
    return Promise.all([
      queryClient.invalidateQueries({ queryKey: detailKey }),
      queryClient.invalidateQueries({ queryKey: workoutListKey }),
    ])
  }

  const finish = useMutation({
    mutationFn: () => finishWorkout(workout.id),
    onSuccess: async (saved) => {
      void queryClient.invalidateQueries({ queryKey: statsKey })
      rest.dismiss()
      queryClient.setQueryData<WorkoutDetail>(detailKey, (current) => current && ({ ...current, ...saved }))
      setDialog(undefined)
      await refresh()
    },
  })

  const removeExercise = useMutation({
    mutationFn: (exercise: WorkoutExercise) => removeWorkoutExercise(workout.id, exercise.id),
    onSuccess: async (_, exercise) => {
      for (const set of exercise.sets) setDirty(set.id, false)
      setDialog(undefined)
      await refresh()
    },
  })
  const exerciseState = useMutation({
    mutationFn: ({ id, finished }: { id: number; finished: boolean }) =>
      setWorkoutExerciseFinished(workout.id, id, finished),
    onSuccess: async (saved) => {
      await queryClient.cancelQueries({ queryKey: detailKey })
      queryClient.setQueryData<WorkoutDetail>(detailKey, (current) => current && ({
        ...current,
        exercises: current.exercises.map((entry) => entry.id === saved.id ? saved : entry),
      }))
      await refresh()
    },
  })
  const busy = pendingSets > 0 || exerciseState.isPending
  const exercises = active ? [...workout.exercises].sort((a, b) => {
    if (a.is_finished !== b.is_finished) return a.is_finished ? 1 : -1
    if (a.finished_at && b.finished_at) {
      // UTC ISO values can omit the fractional part when it is zero.
      const timeOrder = b.finished_at.replace('Z', '').localeCompare(a.finished_at.replace('Z', ''))
      if (timeOrder) return timeOrder
    }
    return b.position - a.position
  }) : workout.exercises

  return (
    <>
      {active ? (
        <header className="page-header active-workout-header">
          <Link className="workout-back" to="/workouts">← Back to Workouts</Link>
          <div className="workout-between">
            <div className="active-workout-summary">
              <div className="workout-title-line">
                <h1>{workout.name}</h1><span className="workout-indicator">Active</span>
              </div>
              <p className="workout-time">Elapsed <WorkoutDuration startedAt={workout.started_at} /></p>
            </div>
            <div className="exercise-actions">
              <button className="button secondary" onClick={() => setDialog('rename')}>Rename</button>
              <button className="button" disabled={busy || hasDrafts} onClick={() => {
                finish.reset()
                setDialog('finish')
              }}>Finish Workout</button>
            </div>
          </div>
        </header>
      ) : (
        <header className="page-header">
          <h1>{workout.name}</h1>
          <p>Completed · {new Date(workout.started_at).toLocaleString()}</p>
          <p className="workout-time">Duration <WorkoutDuration
            startedAt={workout.started_at} completedAt={workout.completed_at} /></p>
        </header>
      )}
      {!active && <CompletedWorkoutStats workoutId={workout.id} />}
      {active && <RestPresets duration={rest.duration} onSelect={rest.chooseDuration} />}
      {rest.timer && <WorkoutRestTimer timer={rest.timer} onComplete={rest.complete}
        onAdjust={rest.adjust} onDismiss={rest.dismiss} />}
      {active && hasDrafts && <p className="workout-meta">Save or discard pending set changes before finishing.</p>}
      <section className="workout-stack" aria-labelledby="session-exercises-heading">
        <header className="workout-between">
          <h2 id="session-exercises-heading" className="workout-heading">Exercises</h2>
          {active && <button className="button secondary" disabled={busy} onClick={() => { setAddedExercise(''); setDialog('add') }}>Add Exercise</button>}
        </header>
        <div className="workout-announcement" role="status">{addedExercise}</div>
        {!workout.exercises.length && <Card className="workout-panel">
          <p className="workout-meta">Add an exercise from your library to log sets or start intervals.</p>
        </Card>}
        {exercises.map((entry) => {
          const editable = active && !entry.is_finished
          const repExercise = /^(push|pull)[\s\p{Dash_Punctuation}]*ups?$/iu.exec(entry.exercise.name.trim())?.[1].toLowerCase()
          const repLabel = repExercise === 'push' ? 'Total Push-Ups' : 'Total:'
          const totalReps = repExercise && (entry.sets.length || !entry.intervals.length)
            ? entry.sets.reduce((total, set) => total + (set.is_completed ? set.reps ?? 0 : 0), 0)
            : null
          const metadata = <p className="workout-meta">{entry.exercise.muscle_group}{entry.exercise.equipment && ` · ${entry.exercise.equipment}`}</p>
          const bodyweight = entry.exercise.equipment === 'Bodyweight'
          const showWeight = !bodyweight || entry.sets.some((set) => Number(set.weight) !== 0)
          const sets = [...entry.sets].sort((a, b) => b.set_number - a.set_number)
          const hasSetDrafts = entry.sets.some((set) => dirtySets.has(set.id))
          const stateError = exerciseState.variables?.id === entry.id ? exerciseState.error : null
          const details = (
            <div className="workout-stack">
              {!editable && totalReps === null && metadata}
              {totalReps !== null && (
                <div>
                  <p className="workout-rep-total"><span>{repLabel}</span><strong>{totalReps}</strong></p>
                  {metadata}
                </div>
              )}
              <Intervals workout={workout.id} entry={entry} editable={editable} blocked={busy || hasDrafts} dismissRest={rest.dismiss} refresh={refresh} />
              {editable && <NextWorkoutSet workoutId={workout.id} entry={entry} blocked={busy || hasSetDrafts} onRecorded={rest.start} />}
              {!active && entry.sets.length > 0 && <CompletedExerciseStats workoutId={workout.id} entryId={entry.id} />}
              {entry.sets.length > 0 ? (
                <table className="workout-set-table" aria-label={`Sets for ${entry.exercise.name}`}>
                  <thead><tr>
                    <th scope="col">Set</th>{showWeight && <th scope="col">Weight (lbs)</th>}<th scope="col">Reps</th>
                  </tr></thead>
                  <tbody>{sets.map((set) => {
                    const editSet = () => {
                      if (!busy) setDialog({ editSet: set.id, exerciseId: entry.id })
                    }
                    return (
                      <tr key={set.id} className={editable ? 'workout-set-editable' : undefined}
                        onClick={editable ? (event) => {
                          if (busy) return
                          event.currentTarget.querySelector('button')?.focus()
                          editSet()
                        } : undefined}>
                        <th scope="row">{editable ? (
                          <button type="button" className="workout-set-edit" disabled={busy} onClick={(event) => {
                            event.stopPropagation()
                            editSet()
                          }} aria-label={`Edit set ${set.set_number} for ${entry.exercise.name}`}>{set.set_number}</button>
                        ) : set.set_number}</th>
                        {showWeight && <td>{weightLabel(set.weight) || '—'}</td>}
                        <td>{set.reps ?? '—'}</td>
                      </tr>
                    )
                  })}</tbody>
                </table>
              ) : entry.intervals.length ? null : <p className="workout-meta">No sets recorded.</p>}
              {editable && (
                <button className="button workout-finish-exercise" disabled={busy || hasSetDrafts}
                  onClick={() => exerciseState.mutate({ id: entry.id, finished: true })}>
                  <Icon name="check" className="size-4" /> Finish Exercise
                </button>
              )}
              {active && !editable && (
                <button className="button secondary workout-finish-exercise" disabled={busy}
                  onClick={() => exerciseState.mutate({ id: entry.id, finished: false })}>Reopen</button>
              )}
            </div>
          )
          const editedSet = editable && typeof dialog === 'object' && 'editSet' in dialog && dialog.exerciseId === entry.id
            ? sets.find((set) => set.id === dialog.editSet)
            : undefined
          return (
            <Card key={entry.id} className={`workout-panel workout-stack${editable ? '' : ' finished-exercise'}`}>
              {editable ? (
                <>
                  <header>
                    <div className="workout-title-line">
                      <h3 className="workout-exercise-title">{entry.exercise.name}</h3>
                      <button className="workout-exercise-remove" disabled={busy}
                        aria-label={`Remove Exercise: ${entry.exercise.name}`} title="Remove Exercise"
                        onClick={() => { removeExercise.reset(); setDialog({ remove: entry }) }}>
                        <Icon name="x" className="size-3" />
                      </button>
                    </div>
                    {totalReps === null && metadata}
                  </header>
                  {details}
                </>
              ) : (
                <details key={workout.status} className="workout-disclosure">
                  <summary>
                    <h3 className="workout-exercise-title">
                      {entry.exercise.name}
                      {entry.intervals.length > 0 && (
                        <span className="workout-meta"> ({entry.intervals.map(interval =>
                          `${interval.work_seconds}s on / ${interval.rest_seconds}s off × ${interval.completed_rounds}`
                        ).join(', ')})</span>
                      )}
                    </h3>
                    <Icon name="chevron" className="size-4" />
                  </summary>
                  {details}
                </details>
              )}
              {editedSet && <EditWorkoutSetDialog key={editedSet.id} workoutId={workout.id} exerciseId={entry.id}
                set={editedSet} bodyweight={bodyweight} onDirty={setDirty}
                onClose={() => { setDirty(editedSet.id, false); setDialog(undefined) }} />}
              {stateError && <p className="exercise-error" role="alert">{stateError.message}</p>}
            </Card>
          )
        })}
      </section>
      {active && dialog === 'add' && (
        <AddWorkoutExerciseDialog workoutId={workout.id} included={workout.exercises.map((entry) => entry.exercise_id)}
          onClose={() => setDialog(undefined)} onAdded={async (entry) => {
            await queryClient.cancelQueries({ queryKey: detailKey })
            queryClient.setQueryData<WorkoutDetail>(detailKey, (current) => current && ({
              ...current, exercises: [...current.exercises.filter((exercise) => exercise.id !== entry.id), entry]
                .sort((a, b) => a.position - b.position),
            }))
            setAddedExercise(`Added ${entry.exercise.name}.`)
            setDialog(undefined)
            await refresh()
          }} />
      )}
      {active && dialog === 'rename' && (
        <WorkoutNameDialog initialName={workout.name} save={(name) => renameWorkout(workout.id, name)}
          onClose={() => setDialog(undefined)} onSaved={(saved) => {
            queryClient.setQueryData<WorkoutDetail>(detailKey, (current) => current && ({ ...current, ...saved }))
            setDialog(undefined)
            void refresh()
          }} />
      )}
      {active && dialog === 'finish' && (
        <Dialog title="Finish Workout" busy={finish.isPending} onClose={() => setDialog(undefined)}>
          <div className="workout-stack">
            <p><strong>{workout.name}</strong></p>
            <p className="workout-meta">{workout.exercises.length} exercises · {completedSets} completed sets · {rounds} timed rounds · <WorkoutDuration startedAt={workout.started_at} /></p>
            {(!completedSets && !rounds) && <p className="exercise-error">Complete at least one set or interval before finishing the workout.</p>}
            {finish.error && <p className="exercise-error" role="alert">{finish.error.message}</p>}
          </div>
          <div className="exercise-actions">
            <button className="button secondary" disabled={finish.isPending} onClick={() => setDialog(undefined)}>Cancel</button>
            <button className="button" disabled={(!completedSets && !rounds) || finish.isPending || busy || hasDrafts}
              onClick={() => finish.mutate()}>{finish.isPending ? 'Finishing…' : 'Finish Workout'}</button>
          </div>
        </Dialog>
      )}
      {active && typeof dialog === 'object' && 'remove' in dialog && (
        <Dialog title="Remove Exercise" busy={removeExercise.isPending} onClose={() => setDialog(undefined)}>
          <p>Remove “{dialog.remove.exercise.name}” and its sets and intervals from this workout?</p>
          {removeExercise.error && <p className="exercise-error" role="alert">{removeExercise.error.message}</p>}
          <div className="exercise-actions">
            <button className="button secondary" autoFocus disabled={removeExercise.isPending} onClick={() => setDialog(undefined)}>Cancel</button>
            <button className="button exercise-danger" disabled={removeExercise.isPending}
              onClick={() => removeExercise.mutate(dialog.remove)}>Remove Exercise</button>
          </div>
        </Dialog>
      )}
    </>
  )
}
