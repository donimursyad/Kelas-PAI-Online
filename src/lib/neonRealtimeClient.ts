import {
  createRealtimeClient,
  type RawLiveQuerySubscription,
  type RealtimeClient,
  type SealedLiveQuery,
} from '@neon/realtime/client';
import { drizzleParsers } from '@neon/realtime-drizzle/client';

const NEON_REALTIME_URL = (import.meta.env.VITE_NEON_REALTIME_URL || '').trim();

export const isNeonRealtimeClientConfigured =
  NEON_REALTIME_URL.startsWith('wss://') || NEON_REALTIME_URL.startsWith('ws://');

export const neonRealtimeClient: RealtimeClient | null = isNeonRealtimeClientConfigured
  ? createRealtimeClient({
      url: NEON_REALTIME_URL,
      parsers: { ...drizzleParsers },
      logLevel: import.meta.env.DEV ? 'warn' : 'error',
    })
  : null;

const RENEW_EARLY_MS = 10_000;
const RETRY_MS = 1_500;

function renewBeforeExpiry<Row>(
  subscription: RawLiveQuerySubscription<Row>,
  sealedQuery: SealedLiveQuery<Row>,
  fetchSealedQuery: () => Promise<SealedLiveQuery<Row>>,
  onFatalError?: (err: Error) => void
): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;

  const schedule = (delay: number) => {
    if (timer) clearTimeout(timer);
    if (!stopped) {
      timer = setTimeout(() => {
        void renew();
      }, delay);
    }
  };

  const scheduleBeforeExpiry = (expiresAt: number) => {
    schedule(Math.max(500, expiresAt - Date.now() - RENEW_EARLY_MS));
  };

  const renew = async () => {
    if (stopped) return;
    let next: SealedLiveQuery<Row>;
    try {
      next = await fetchSealedQuery();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('401') || msg.includes('403') || msg.includes('UNAVAILABLE')) {
        stop();
        onFatalError?.(err instanceof Error ? err : new Error(msg));
        return;
      }
      schedule(RETRY_MS);
      return;
    }

    if (stopped) return;
    scheduleBeforeExpiry(next.expiresAt);
    subscription.renew(next).catch((err) => {
      stop();
      onFatalError?.(err instanceof Error ? err : new Error(String(err)));
    });
  };

  const stop = () => {
    stopped = true;
    if (timer) {
      clearTimeout(timer);
      timer = undefined;
    }
  };

  scheduleBeforeExpiry(sealedQuery.expiresAt);
  return stop;
}

export function subscribeSealedLiveQuery<Row>(params: {
  fetchSealedQuery: () => Promise<SealedLiveQuery<Row>>;
  onRows: (rows: Row[]) => void;
  onFallbackError?: (err: Error) => void;
}): () => void {
  if (!neonRealtimeClient) {
    params.onFallbackError?.(new Error('Neon Realtime URL is not configured'));
    return () => {};
  }

  let disposed = false;
  let stopRenewal: (() => void) | null = null;
  let activeSub: ReturnType<RealtimeClient['subscribe']> | null = null;
  let unsubChange: (() => void) | null = null;
  let unsubState: (() => void) | null = null;

  const cleanup = () => {
    disposed = true;
    stopRenewal?.();
    stopRenewal = null;
    unsubChange?.();
    unsubChange = null;
    unsubState?.();
    unsubState = null;
    activeSub?.unsubscribe();
    activeSub = null;
  };

  void (async () => {
    try {
      const sealed = await params.fetchSealedQuery();
      if (disposed || !neonRealtimeClient) return;

      const sub = neonRealtimeClient.subscribe<Row>(sealed);
      activeSub = sub as unknown as ReturnType<RealtimeClient['subscribe']>;

      unsubChange = sub.onChange((snapshot) => {
        if (disposed) return;
        if (snapshot.data !== undefined) {
          params.onRows([...snapshot.data]);
        }
      });

      unsubState = sub.onStateChange((state) => {
        if (disposed) return;
        if (state.status === 'error') {
          const err = new Error(state.error?.message || 'Neon Realtime subscription failed');
          cleanup();
          params.onFallbackError?.(err);
        }
      });

      stopRenewal = renewBeforeExpiry(sub, sealed, params.fetchSealedQuery, (err) => {
        if (disposed) return;
        cleanup();
        params.onFallbackError?.(err);
      });
    } catch (err) {
      if (!disposed) {
        cleanup();
        params.onFallbackError?.(
          err instanceof Error ? err : new Error('Failed to start Neon Realtime query')
        );
      }
    }
  })();

  return cleanup;
}
