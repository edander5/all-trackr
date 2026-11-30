import { Link } from 'react-router'
import { Icon } from '@/components/icons'
import { Card } from '@/components/ui/card'
import { modules } from '@/lib/modules'

export function Dashboard() {
  return (
    <>
      <header className="page-header">
        <h1>Dashboard</h1>
        <p>Choose a module to get started.</p>
      </header>
      <ul className="grid gap-4 sm:grid-cols-2">
        {modules.map(({ path, title, description, icon }) => (
          <li key={path}>
            <Link to={path} className="module-link group block h-full rounded-xl">
              <Card className="relative h-full p-5 sm:p-6">
                <div className="module-icon" data-module={icon}><Icon name={icon} /></div>
                <Icon name="arrow" className="absolute top-6 right-6 size-5 text-muted-foreground group-hover:text-primary" />
                <h2 className="mt-5 text-lg font-semibold">{title}</h2>
                <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{description}</p>
              </Card>
            </Link>
          </li>
        ))}
      </ul>
    </>
  )
}
