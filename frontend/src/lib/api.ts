const apiUrl = (import.meta.env.DEV ? import.meta.env.VITE_API_URL || 'http://localhost:8000' : '').replace(/\/+$/, '')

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

  const response = await fetch(`${apiUrl}${path}`, {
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
    throw new Error(errorMessage(payload?.detail) ?? `API request failed (${response.status}).`)
  }
  if (response.status === 204) return undefined as T
  return response.json() as Promise<T>
}

export function apiGet(path: string, signal: AbortSignal): Promise<unknown> {
  return apiRequest(path, { signal })
}
