import { NavLink, Outlet } from 'react-router'
import { ApiStatus } from '@/components/api-status'
import { Icon } from '@/components/icons'
import { modules } from '@/lib/modules'

const navigation = [{ path: '/', title: 'Dashboard', icon: 'dashboard' as const }, ...modules]

export function AppLayout() {
  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">Skip to content</a>
      <header className="brand">
        <span className="brand-mark" aria-hidden="true"><Icon name="dashboard" className="size-5" /></span>
        <span>All-in-One Tracker</span>
      </header>
      <nav className="navigation" aria-label="Main navigation">
        {navigation.map(({ path, title, icon }) => (
          <NavLink key={path} to={path} end className="nav-link">
            <Icon name={icon} className="size-5 shrink-0" />
            {title}
          </NavLink>
        ))}
      </nav>
      <div className="connection"><ApiStatus /></div>
      <main id="main-content" tabIndex={-1} className="main-content">
        <Outlet />
      </main>
    </div>
  )
}
