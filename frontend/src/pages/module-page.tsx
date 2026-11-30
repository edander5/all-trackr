import { Icon } from '@/components/icons'
import { Card } from '@/components/ui/card'
import type { TrackerModule } from '@/lib/modules'

export function ModulePage({ module }: { module: TrackerModule }) {
  return (
    <>
      <header className="page-header">
        <h1>{module.title}<span aria-hidden="true">.</span></h1>
        <p>{module.description}</p>
      </header>
      <Card className="module-card module-placeholder">
        <span className="module-icon"><Icon name={module.icon} className="size-5" /></span>
        <p>Tracking will be added in a future update.</p>
      </Card>
    </>
  )
}
