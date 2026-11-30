import { useApiHealth } from '@/hooks/use-api-health'

export function ApiStatus() {
  const health = useApiHealth()
  const checking = health.isPending || (health.isError && health.isFetching)
  const label = checking ? 'Checking API…' : health.isError ? 'API unavailable' : 'API connected'

  return (
    <div className="api-status">
      <span role="status" className="status-label">
        <span aria-hidden="true" className={`size-2 rounded-full ${checking ? 'bg-muted-foreground' : health.isError ? 'bg-warning' : 'bg-positive'}`} />
        {label}
      </span>
      {health.isError && !checking && (
        <button type="button" className="button secondary"
          onClick={() => void health.refetch()}>
          Retry
        </button>
      )}
    </div>
  )
}
