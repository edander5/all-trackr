import { Link, Route, Routes } from 'react-router'
import { AppLayout } from '@/layouts/app-layout'
import { modules } from '@/lib/modules'
import { Dashboard } from '@/pages/dashboard'
import { ModulePage } from '@/pages/module-page'

export default function App() {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route index element={<Dashboard />} />
        {modules.map((module) => (
          <Route key={module.path} path={module.path} element={<ModulePage module={module} />} />
        ))}
        <Route path="*" element={
          <header className="page-header">
            <h1>Page not found</h1>
            <Link to="/" className="mt-4 inline-block rounded text-primary underline">Back to dashboard</Link>
          </header>
        } />
      </Route>
    </Routes>
  )
}
