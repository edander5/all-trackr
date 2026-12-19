import { statsKey } from "@/lib/workout-stats"
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { Icon } from '@/components/icons'
import { Dialog } from '@/components/ui/dialog'
import { Card } from '@/components/ui/card'
import { WorkoutDuration } from '@/components/workouts/workout-duration'
import { WorkoutNameDialog } from '@/components/workouts/workout-name-dialog'
import { WorkoutNavigation } from '@/components/workouts/workout-navigation'
import { clearRestTimer, loadRestTimer } from '@/lib/rest-timer'
import { deleteWorkout, fetchWorkouts, startWorkout, workoutDetailKey, workoutListKey } from '@/lib/workouts'
import type { WorkoutSummary } from '@/lib/workouts'
import { useAccount } from '@/features/account/account-context'
import './workout-sessions.css'

export function Workouts() {
  const { user_id: userId } = useAccount()
  const [starting, setStarting] = useState(false)
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const workouts = useQuery({ queryKey: workoutListKey, queryFn: ({ signal }) => fetchWorkouts(signal), retry: false })
  const active = workouts.data?.find((workout) => workout.status === 'in_progress')
  const history = workouts.data?.filter((workout) => workout.status === 'completed') ?? []

  const [deleting, setDeleting] = useState<WorkoutSummary>()
  const historyHeading = useRef<HTMLHeadingElement>(null)
  const focusHistory = useRef(false)
  const removal = useMutation({
    mutationFn: deleteWorkout,
    onSuccess: async (_, id) => {
      void queryClient.invalidateQueries({ queryKey: statsKey })
      await queryClient.cancelQueries({ queryKey: workoutListKey })
      queryClient.removeQueries({ queryKey: workoutDetailKey(id), exact: true })
      queryClient.setQueryData<WorkoutSummary[]>(workoutListKey, (rows) => rows?.filter((row) => row.id !== id))
      focusHistory.current = true
      setDeleting(undefined)
      void queryClient.invalidateQueries({ queryKey: workoutListKey })
    },
  })

  useEffect(() => {
    if (deleting || !focusHistory.current) return
    focusHistory.current = false
    historyHeading.current?.focus()
  }, [deleting])

  useEffect(() => {
    if (!workouts.isSuccess || workouts.isFetching) return
    const timer = loadRestTimer(undefined, userId)
    if (timer && timer.workoutId !== active?.id) clearRestTimer(timer.workoutId, userId)
  }, [active?.id, workouts.isSuccess, workouts.isFetching, userId])

  return (
    <>
      <header className="page-header"><h1>Workouts<span aria-hidden="true">.</span></h1></header>
      <WorkoutNavigation />
      {workouts.isPending && <p role="status">Loading workouts…</p>}
      {workouts.isError && (
        <Card className="workout-panel workout-empty">
          <p role="alert">{workouts.error.message}</p>
          <button className="button secondary" onClick={() => void workouts.refetch()}>Retry</button>
        </Card>
      )}
      {workouts.data && (
        <div className="workout-stack">
          <section aria-labelledby="active-workout-heading">
            <h2 id="active-workout-heading" className="workout-heading">Active Workout</h2>
            <Card className="workout-panel workout-between">
              {active ? (
                <>
                  <div><h3>{active.name}</h3><p className="workout-meta">Elapsed <WorkoutDuration startedAt={active.started_at} /></p></div>
                  <Link className="button" to={`/workouts/${active.id}`}>Continue Workout</Link>
                </>
              ) : (
                <><p className="workout-meta">No workout in progress.</p>
                  <button className="button" onClick={() => setStarting(true)}>Start Workout</button></>
              )}
            </Card>
          </section>
          <section aria-labelledby="workout-history-heading">
            <h2 id="workout-history-heading" ref={historyHeading} tabIndex={-1} className="workout-heading">Workout History</h2>
            {history.length ? (
              <ul className="workout-stack">
                {history.map((workout) => (
                  <li key={workout.id}>
                    <Card className="workout-panel workout-between">
                      <Link className="workout-history-link workout-between" to={`/workouts/${workout.id}`}>
                        <div><h3>{workout.name}</h3><p className="workout-meta">{new Date(workout.started_at).toLocaleString()}</p></div>
                        <p className="workout-meta">
                          <WorkoutDuration startedAt={workout.started_at} completedAt={workout.completed_at} />
                          {' · '}{workout.exercise_count} exercises
                        </p>
                      </Link>
                      <button type="button" className="button secondary workout-remove"
                        aria-label={`Delete Workout: ${workout.name}`} title="Delete Workout"
                        onClick={() => { removal.reset(); setDeleting(workout) }}>
                        <Icon name="x" className="size-4" />
                      </button>
                    </Card>
                  </li>
                ))}
              </ul>
            ) : <Card className="workout-panel"><p className="workout-meta">Finished workouts will appear here.</p></Card>}
          </section>
        </div>
      )}
      {deleting && (
        <Dialog title="Delete Workout" busy={removal.isPending} onClose={() => setDeleting(undefined)}>
          <p>Delete “{deleting.name}” from {new Date(deleting.started_at).toLocaleString()}?</p>
          <p>This permanently removes the workout and its recorded exercises and sets.</p>
          {removal.error && <p className="exercise-error" role="alert">{removal.error.message}</p>}
          <div className="exercise-actions">
            <button className="button secondary" autoFocus disabled={removal.isPending}
              onClick={() => setDeleting(undefined)}>Cancel</button>
            <button className="button exercise-danger" disabled={removal.isPending}
              onClick={() => removal.mutate(deleting.id)}>{removal.isPending ? 'Deleting…' : 'Delete Workout'}</button>
          </div>
        </Dialog>
      )}
      {starting && (
        <WorkoutNameDialog starting save={startWorkout} onClose={() => setStarting(false)}
          continueTo={active ? `/workouts/${active.id}` : undefined}
          onError={() => { void workouts.refetch() }}
          onSaved={(workout) => {
            void queryClient.invalidateQueries({ queryKey: workoutListKey })
            void navigate(`/workouts/${workout.id}`)
          }} />
      )}
    </>
  )
}
