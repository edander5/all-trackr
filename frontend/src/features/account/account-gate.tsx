import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useEffect, useState, type ReactNode } from 'react'
import { useLocation } from 'react-router'
import { announceSessionChange, ApiError, apiRequest, bindSession, sessionChanged, sessionInvalid } from '@/lib/api'
import { AccountContext, type Account } from './account-context'
import { AccountForm } from './account-form'
import './account.css'

const sessionPath = '/api/auth/session'

export function AccountGate({ children }: { children: ReactNode }) {
  const [account, setAccount] = useState<Account | null>()
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  const [queryClient] = useState(() => new QueryClient())
  const { pathname } = useLocation()

  useEffect(() => {
    const controller = new AbortController()
    let generation = 0
    let expiration: number | undefined
    let current: Account | undefined
    let reloading = false

    function lock() {
      setAccount(undefined)
      void queryClient.cancelQueries()
      queryClient.clear()
    }

    function reload() {
      if (reloading) return
      reloading = true
      lock()
      window.location.reload()
    }

    async function check() {
      const attempt = ++generation
      try {
        const session = await apiRequest<Account>(sessionPath, { signal: controller.signal })
        if (controller.signal.aborted || attempt !== generation || reloading) return
        if (!bindSession(session.context)) {
          reload()
          return
        }
        current = session
        setError('')
        setAccount(session)
        window.clearTimeout(expiration)
        expiration = window.setTimeout(() => void check(), Math.max(0, Math.min(
          2_147_000_000, (session.expires_at - session.server_time) * 1000 + 100,
        )))
      } catch (cause) {
        if (controller.signal.aborted || attempt !== generation || reloading) return
        if (cause instanceof ApiError && cause.status === 401) {
          if (current) reload()
          else { setAccount(null); setError('') }
        } else {
          lock()
          setError(cause instanceof Error ? cause.message : 'Unable to check your session.')
        }
      }
    }

    const focus = () => { if (!document.hidden) void check() }
    const storage = (event: StorageEvent) => { if (event.key === sessionChanged) reload() }
    const pagehide = (event: PageTransitionEvent) => {
      if (event.persisted && current) document.documentElement.dataset.sessionRecheck = 'true'
    }
    const pageshow = (event: PageTransitionEvent) => { if (event.persisted) reload() }
    void check()
    window.addEventListener(sessionInvalid, reload)
    window.addEventListener('storage', storage)
    window.addEventListener('focus', focus)
    window.addEventListener('pagehide', pagehide)
    window.addEventListener('pageshow', pageshow)
    document.addEventListener('visibilitychange', focus)
    return () => {
      controller.abort()
      window.clearTimeout(expiration)
      window.removeEventListener(sessionInvalid, reload)
      window.removeEventListener('storage', storage)
      window.removeEventListener('focus', focus)
      window.removeEventListener('pagehide', pagehide)
      window.removeEventListener('pageshow', pageshow)
      document.removeEventListener('visibilitychange', focus)
    }
  }, [queryClient, retry])

  if (error) return <main className="account-shell">
    <p role="alert">{error}</p>
    <button className="button" onClick={() => { setError(''); setRetry(value => value + 1) }}>Retry</button>
  </main>
  if (account === undefined) return <main className="account-shell"><p role="status">Checking your session…</p></main>
  if (account === null) return <AccountForm returnTo={pathname} signedIn={() => {
    announceSessionChange()
    if (pathname.startsWith('/account')) window.location.replace('/')
    else window.location.reload()
  }} />
  return <AccountContext.Provider value={account}>
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  </AccountContext.Provider>
}
