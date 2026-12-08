import { NavLink } from 'react-router'

export function WorkoutNavigation() {
  return (
    <nav className="workout-navigation" aria-label="Workout sections">
      <NavLink to="/workouts" end>Workouts</NavLink>
      <NavLink to="/workouts/library">Exercise Library</NavLink>
      <NavLink to="/workouts/stats">Stats</NavLink>
    </nav>
  )
}
