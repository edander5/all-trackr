import { Link } from 'react-router'
import { Icon } from '@/components/icons'
import { Card } from '@/components/ui/card'
import { visibleModules } from '@/lib/modules'

export function Dashboard() {
  return (
    <>
      <header className="page-header">
        <h1>Dashboard<span aria-hidden="true">.</span></h1>
      </header>
      <ul className="module-grid">
        {visibleModules.map(({ path, title, description, icon }) => (
          <li key={path}>
            <Link to={path} className="module-link">
              <Card className="module-card">
                <div className="module-card-heading">
                  <span className="module-icon"><Icon name={icon} className="size-5" /></span>
                  <h2>{title}</h2>
                  <Icon name="arrow" className="module-arrow size-4" />
                </div>
                <p>{description}</p>
              </Card>
            </Link>
          </li>
        ))}
      </ul>
    </>
  )
}
