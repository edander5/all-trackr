import { useApiHealth } from '@/hooks/use-api-health'

export function ApiStatus() {
  const health = useApiHealth()
  const checking = health.isPending || (health.isError && health.isFetching)
  const label = checking ? 'Checking API…' : health.isError ? 'API unavailable' : 'API connected'

  return (
    <div className="flex items-center gap-2 text-xs text-muted-foreground">
      <span role="status" className="flex items-center gap-2 whitespace-nowrap">
        <span aria-hidden="true" className={`size-2 rounded-full ${checking ? 'bg-muted-foreground' : health.isError ? 'bg-amber-300' : 'bg-primary'}`} />
        {label}
      </span>
      {health.isError && !checking && (
        <button type="button" className="min-h-11 rounded px-2 text-primary hover:underline"
          onClick={() => void health.refetch()}>
          Retry
        </button>
      )}
    </div>
  )
}
