import { Link, Route, Routes } from 'react-router'
import { AppLayout } from '@/layouts/app-layout'
import { modules } from '@/lib/modules'
import { Dashboard } from '@/pages/dashboard'
import { ModulePage } from '@/pages/module-page'
import { Workouts } from '@/pages/workouts'
import { ExerciseLibrary } from '@/pages/exercise-library'
import { WorkoutSessionPage } from '@/pages/workout-session'

export default function App() {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route index element={<Dashboard />} />
        <Route path="/workouts" element={<Workouts />} />
        <Route path="/workouts/library" element={<ExerciseLibrary />} />
        <Route path="/workouts/:workoutId" element={<WorkoutSessionPage />} />
        {modules.filter(({ path }) => path !== '/workouts').map((module) => (
          <Route key={module.path} path={module.path} element={<ModulePage module={module} />} />
        ))}
        <Route path="*" element={
          <header className="page-header">
            <h1>Page not found</h1>
            <Link to="/" className="button mt-4">Back to dashboard</Link>
          </header>
        } />
      </Route>
    </Routes>
  )
}
