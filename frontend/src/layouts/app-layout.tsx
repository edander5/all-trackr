import { useEffect, useRef, useState } from 'react'
import { Link, matchPath, NavLink, Outlet, useLocation, useMatch } from 'react-router'
import { ApiStatus } from '@/components/api-status'
import { Icon } from '@/components/icons'
import { visibleModules } from '@/lib/modules'

const navigation = [{ path: '/', title: 'Dashboard', icon: 'dashboard' as const, end: true }, ...visibleModules.map(module => ({ ...module, end: module.placeholder }))]
const sidebarPreference = 'all-in-one-tracker-sidebar-collapsed'

function readSidebarPreference() {
  try {
    return localStorage.getItem(sidebarPreference) === 'true'
  } catch {
    return false
  }
}

export function AppLayout() {
  const workoutMatch = useMatch('/workouts/:workoutId')
  const workoutDetail = workoutMatch && !['library', 'stats'].includes(workoutMatch.params.workoutId?.toLowerCase() ?? '')
  const { pathname } = useLocation()
  const [collapsed, setCollapsed] = useState(readSidebarPreference)
  const [mobileOpen, setMobileOpen] = useState(false)
  const menuButton = useRef<HTMLButtonElement>(null)
  const accountPage = pathname.startsWith('/account')
  const page = navigation.find(({ path, end }) => matchPath({ path, end }, pathname))

  useEffect(() => {
    setMobileOpen(false)
  }, [pathname])

  useEffect(() => {
    const media = window.matchMedia('(max-width: 760px)')
    const close = () => setMobileOpen(false)
    media.addEventListener('change', close)
    return () => media.removeEventListener('change', close)
  }, [])

  function toggleSidebar() {
    const next = !collapsed
    setCollapsed(next)
    try {
      localStorage.setItem(sidebarPreference, String(next))
    } catch {
      // The sidebar still works when storage is unavailable.
    }
  }

  function closeMobileMenu() {
    if (!mobileOpen) return
    setMobileOpen(false)
    menuButton.current?.focus()
  }

  return (
    <div className="app-shell" data-collapsed={collapsed} data-workout-detail={Boolean(workoutDetail)}>
      <a className="skip-link" href="#main-content">Skip to content</a>
      {!workoutDetail && <aside
        className="sidebar"
        data-menu-open={mobileOpen}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && mobileOpen) {
            event.preventDefault()
            closeMobileMenu()
          }
        }}
      >
        <Link to="/" className="brand" aria-label="All-in-One Tracker home" onClick={closeMobileMenu}>
          <span className="brand-icon"><Icon name="dashboard" className="size-5" /></span>
          <span className="brand-text">All-in-One Tracker</span>
        </Link>
        <button
          type="button"
          className="sidebar-toggle desktop-toggle"
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          onClick={toggleSidebar}
        >
          <span aria-hidden="true">{collapsed ? '»' : '«'}</span>
        </button>
        <button
          type="button"
          ref={menuButton}
          className="sidebar-toggle mobile-toggle"
          aria-expanded={mobileOpen}
          aria-controls="workspace-navigation"
          onClick={() => setMobileOpen(!mobileOpen)}
        >
          <span aria-hidden="true">{mobileOpen ? '×' : '☰'}</span> Menu
        </button>
        <p className="nav-label" aria-hidden="true">Workspace</p>
        <nav id="workspace-navigation" className="workspace-nav" aria-label="Main navigation">
          {navigation.map(({ path, title, icon, end }) => (
            <NavLink key={path} to={path} end={end} className="sidebar-link" aria-label={title}
              title={title} onClick={closeMobileMenu}>
              <Icon name={icon} className="size-4 shrink-0" />
              <span className="nav-text">{title}</span>
            </NavLink>
          ))}
          <NavLink to="/account" className="sidebar-link" aria-label="Account" title="Account" onClick={closeMobileMenu}>
            <span aria-hidden="true" className="size-4 shrink-0">⚙</span>
            <span className="nav-text">Account</span>
          </NavLink>
        </nav>
      </aside>}
      <div className="main-shell">
        {!workoutDetail && <header className="topbar">
          <div>Tracker <span className="breadcrumb">/ {page?.title ?? (accountPage ? 'Account' : 'Page not found')}</span></div>
          <ApiStatus />
        </header>}
        <main id="main-content" tabIndex={-1} className="main-content">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
