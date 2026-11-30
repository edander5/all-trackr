import { Icon } from '@/components/icons'
import { Card } from '@/components/ui/card'
import type { TrackerModule } from '@/lib/modules'

export function ModulePage({ module }: { module: TrackerModule }) {
  return (
    <>
      <header className="page-header">
        <h1>{module.title}</h1>
        <p>{module.description}</p>
      </header>
      <Card className="p-6 sm:p-8">
        <div className="module-icon" data-module={module.icon}><Icon name={module.icon} /></div>
        <p className="mt-5 text-muted-foreground">Tracking will be added in a future update.</p>
      </Card>
    </>
  )
}
