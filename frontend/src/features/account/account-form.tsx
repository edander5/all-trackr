import { useState, type FormEvent } from 'react'
import { Card } from '@/components/ui/card'
import { apiRequest } from '@/lib/api'

const labels = {
  login: 'Sign in',
  register: 'Accept invitation',
  reset: 'Reset password',
} as const
type Mode = keyof typeof labels

export function AccountForm({ returnTo, signedIn }: { returnTo: string; signedIn: () => void }) {
  const [mode, setMode] = useState<Mode>(returnTo === '/account/register' ? 'register' : returnTo === '/account/reset' ? 'reset' : 'login')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    setNotice('')
    const body = Object.fromEntries(new FormData(event.currentTarget))
    try {
      const endpoint = mode === 'reset' ? 'password/reset' : mode
      await apiRequest(`/api/auth/${endpoint}`, { method: 'POST', body })
      if (mode === 'login') signedIn()
      else {
        setNotice(mode === 'register' ? 'Account created. Sign in to continue.' : 'Password reset. Sign in with your new password.')
        setMode('login')
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to continue.')
    } finally {
      setBusy(false)
    }
  }

  return <main className="account-shell">
    <Card className="account-card">
      <h1>All-in-One Tracker</h1>
      <h2>{labels[mode]}</h2>
      {notice && <p role="status">{notice}</p>}
      {error && <p className="exercise-error" role="alert">{error}</p>}
      <form key={mode} className="account-form" onSubmit={event => void submit(event)}>
        <label>Email<input name="email" type="email" autoComplete="username" maxLength={254} required /></label>
        {mode !== 'login' && <label>{mode === 'register' ? 'Invitation code' : 'Reset code'}
          <input name="code" type="text" autoCapitalize="none" autoComplete="off" spellCheck={false} required />
        </label>}
        <label>{mode === 'login' ? 'Password' : 'New password'}
          <input name="password" type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
            minLength={mode === 'login' ? undefined : 15} maxLength={128} required />
        </label>
        <button className="button" disabled={busy}>{busy ? 'Please wait…' : labels[mode]}</button>
      </form>
      <div className="account-actions">
        {(Object.keys(labels) as Mode[]).filter(next => next !== mode).map(next =>
          <button key={next} className="button secondary" disabled={busy}
            onClick={() => { setMode(next); setError(''); setNotice('') }}>{labels[next]}</button>)}
      </div>
    </Card>
  </main>
}
