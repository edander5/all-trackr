import { useState, type FormEvent } from 'react'
import { Card } from '@/components/ui/card'
import { announceSessionChange, apiRequest } from '@/lib/api'
import { useAccount } from './account-context'
import { hasLegacyTimers, importLegacyTimers } from './legacy-timers'

export function AccountSettings() {
  const account = useAccount()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  async function run(action: () => Promise<void>) {
    if (busy) return
    setBusy(true)
    setError('')
    setNotice('')
    try { await action() }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to update your account.') }
    finally { setBusy(false) }
  }

  function signedOut() {
    announceSessionChange()
    window.location.replace('/')
  }

  function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const body = Object.fromEntries(new FormData(event.currentTarget))
    void run(async () => {
      await apiRequest('/api/auth/password/change', { method: 'POST', body })
      signedOut()
    })
  }

  return <>
    <header className="page-header"><h1>Account</h1></header>
    <Card className="account-card">
      <p>{account.email}</p>
      <h2>Change password</h2>
      <form className="account-form" onSubmit={changePassword}>
        <label>Current password
          <input name="current_password" type="password" autoComplete="current-password" maxLength={128} required />
        </label>
        <label>New password
          <input name="password" type="password" autoComplete="new-password" minLength={15} maxLength={128} required />
        </label>
        <button className="button" disabled={busy}>Change password and sign out</button>
      </form>
      <div className="account-actions">
        <button className="button secondary" disabled={busy} onClick={() => void run(async () => {
          await apiRequest('/api/auth/logout', { method: 'POST' })
          signedOut()
        })}>Sign out</button>
        {account.is_owner && hasLegacyTimers(account.user_id) && <button className="button secondary" disabled={busy}
          onClick={() => void run(async () => {
            const count = await importLegacyTimers(account.user_id)
            setNotice(count ? 'Timer preferences and eligible drafts imported.' : 'No eligible timers or preferences to import.')
          })}>Import timers from this browser</button>}
      </div>
      {error && <p className="exercise-error" role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
    </Card>
  </>
}
