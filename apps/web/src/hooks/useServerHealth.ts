import type { HealthResponse } from '@gram-bangla/shared';
import { useEffect, useState } from 'react';

type HealthState =
  | { kind: 'loading' }
  | { kind: 'online'; data: HealthResponse }
  | { kind: 'offline' };

export function useServerHealth(): HealthState {
  const [state, setState] = useState<HealthState>({ kind: 'loading' });

  useEffect(() => {
    const controller = new AbortController();

    async function checkHealth() {
      try {
        const baseUrl = import.meta.env.VITE_API_URL?.replace(/\/$/, '') ?? '';
        const response = await fetch(`${baseUrl}/api/health`, {
          signal: controller.signal,
        });

        if (!response.ok) {
          setState({ kind: 'offline' });
          return;
        }

        const data = (await response.json()) as HealthResponse;
        setState({ kind: 'online', data });
      } catch (error) {
        if ((error as Error).name !== 'AbortError') {
          setState({ kind: 'offline' });
        }
      }
    }

    void checkHealth();

    return () => controller.abort();
  }, []);

  return state;
}
