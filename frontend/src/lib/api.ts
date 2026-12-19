let sessionContext: string | undefined

export class ApiError extends Error {
  constructor(message: string, readonly status: number) { super(message) }
}

export function bindSession(context: string) {
  // The document is replaced on account changes. Late callbacks keep their original context.
  sessionContext ??= context
  return sessionContext === context
}

export const sessionInvalid = 'tracker-session-invalid'
export const sessionChanged = 'tracker-session-changed'

export function announceSessionChange() {
  try { localStorage.setItem(sessionChanged, String(Date.now())) } catch { /* Other tabs recheck on focus. */ }
}

type ApiOptions = { method?: string; body?: object; signal?: AbortSignal }

function errorMessage(detail: unknown): string | undefined {
  if (typeof detail === 'string') return detail
  if (!Array.isArray(detail)) return
  const messages = detail.flatMap((issue) => {
    if (typeof issue?.msg !== 'string') return []
    const field = Array.isArray(issue.loc) ? issue.loc.at(-1) : undefined
    return [typeof field === 'string' && field !== 'body' ? `${field.replaceAll('_', ' ')}: ${issue.msg}` : issue.msg]
  })
  return messages.length ? messages.join('. ') : undefined
}

export async function apiRequest<T>(path: string, { method = 'GET', body, signal }: ApiOptions = {}): Promise<T> {
  const timeout = AbortSignal.timeout(5000)
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (body !== undefined) headers['Content-Type'] = 'application/json'

  const context = sessionContext
  if (context) headers['X-Tracker-Session'] = context

  const response = await fetch(path, {
    credentials: 'same-origin',
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
    headers,
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  }).catch((error: unknown) => {
    if (signal?.aborted) throw error
    throw new Error(timeout.aborted ? 'The API request timed out. Try again.' : 'Could not reach the API. Check your connection and try again.')
  })

  if (!response.ok) {
    const payload = await response.json().catch(() => undefined)
    if (context && path !== '/api/auth/session' &&
        (response.status === 401 || response.headers.has('X-Tracker-Session-Changed'))) {
      window.dispatchEvent(new Event(sessionInvalid))
    }
    throw new ApiError(errorMessage(payload?.detail) ?? `API request failed (${response.status}).`, response.status)
  }
  if (response.status === 204) return undefined as T
  return response.json() as Promise<T>
}

export function apiGet(path: string, signal: AbortSignal): Promise<unknown> {
  return apiRequest(path, { signal })
}
