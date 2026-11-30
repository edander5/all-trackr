import { useQuery } from '@tanstack/react-query'
import { apiGet } from '@/lib/api'

export function useApiHealth() {
  return useQuery({
    queryKey: ['api', 'health'],
    queryFn: async ({ signal }) => {
      const health = await apiGet('/api/health', signal)
      if (!health || typeof health !== 'object' || !('status' in health) || health.status !== 'ok') {
        throw new Error('Unexpected API health response')
      }
      return health.status
    },
    staleTime: 15_000,
    refetchInterval: 30_000,
    retry: false,
  })
}
