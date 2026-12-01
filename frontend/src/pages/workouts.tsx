import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { Card } from '@/components/ui/card'
import { WorkoutDuration } from '@/components/workouts/workout-duration'
import { WorkoutNameDialog } from '@/components/workouts/workout-name-dialog'
import { WorkoutNavigation } from '@/components/workouts/workout-navigation'
import { clearRestTimer, loadRestTimer } from '@/lib/rest-timer'
import { fetchWorkouts, startWorkout, workoutListKey } from '@/lib/workouts'
import './workout-sessions.css'

export function Workouts() {
  const [starting, setStarting] = useState(false)
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const workouts = useQuery({ queryKey: workoutListKey, queryFn: ({ signal }) => fetchWorkouts(signal), retry: false })
  const active = workouts.data?.find((workout) => workout.status === 'in_progress')
  const history = workouts.data?.filter((workout) => workout.status === 'completed') ?? []

  useEffect(() => {
    if (!workouts.isSuccess || workouts.isFetching) return
    const timer = loadRestTimer()
    if (timer && timer.workoutId !== active?.id) clearRestTimer(timer.workoutId)
  }, [active?.id, workouts.isSuccess, workouts.isFetching])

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
            <h2 id="workout-history-heading" className="workout-heading">Workout History</h2>
            {history.length ? (
              <ul className="workout-stack">
                {history.map((workout) => (
                  <li key={workout.id}>
                    <Link className="workout-history-link" to={`/workouts/${workout.id}`}>
                      <Card className="workout-panel workout-between">
                        <div><h3>{workout.name}</h3><p className="workout-meta">{new Date(workout.started_at).toLocaleString()}</p></div>
                        <p className="workout-meta">
                          <WorkoutDuration startedAt={workout.started_at} completedAt={workout.completed_at} />
                          {' · '}{workout.exercise_count} exercises
                        </p>
                      </Card>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : <Card className="workout-panel"><p className="workout-meta">Finished workouts will appear here.</p></Card>}
          </section>
        </div>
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
