import { lazy, Suspense } from 'react'
import { Link, Route, Routes } from 'react-router'
import { AppLayout } from '@/layouts/app-layout'
import { modules } from '@/lib/modules'
import { Dashboard } from '@/pages/dashboard'
import { ModulePage } from '@/pages/module-page'
import { Workouts } from '@/pages/workouts'
import { ExerciseLibrary } from '@/pages/exercise-library'
import { AccountSettings } from '@/features/account/account-settings'
import { WorkoutSessionPage } from '@/pages/workout-session'

const GolfPage = lazy(() => import('@/features/golf/golf-page'))
const WorkoutStatsPage = lazy(() => import('@/pages/workout-stats'))

export default function App() {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route index element={<Dashboard />} />
        <Route path="/account/*" element={<AccountSettings />} />
        <Route path="/workouts" element={<Workouts />} />
        <Route path="/workouts/library" element={<ExerciseLibrary />} />
        <Route path="/workouts/stats" element={<Suspense fallback={<p role="status">Loading statistics…</p>}><WorkoutStatsPage /></Suspense>} />
        <Route path="/workouts/:workoutId" element={<WorkoutSessionPage />} />
        <Route path="/golf" element={<Suspense fallback={<p role="status">Loading Golf…</p>}><GolfPage /></Suspense>} />
        {modules.filter(({ placeholder }) => placeholder).map((module) => (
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
