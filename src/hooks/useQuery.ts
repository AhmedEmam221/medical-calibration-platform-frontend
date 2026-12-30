import { useCallback, useEffect, useRef, useState } from 'react';

interface QueryState<T> {
  key: string | null;
  data: T | null;
  error: unknown;
  loading: boolean;
}

/**
 * Small data-loading hook.
 * `key` identifies the request (filters + page). Pass null to skip loading.
 * Stale responses are ignored when the key changes or the component unmounts.
 */
export function useQuery<T>(key: string | null, fetcher: () => Promise<T>) {
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;
  const [nonce, setNonce] = useState(0);
  const [state, setState] = useState<QueryState<T>>({
    key, data: null,
    error: null,
    loading: key !== null,
  });

  useEffect(() => {
    if (key === null) {
      setState({ key, data: null, error: null, loading: false });
      return;
    }
    let alive = true;
    setState((previous) => ({ key, data: previous.key === key ? previous.data : null, error: null, loading: true }));
    fetcherRef
      .current()
      .then((data) => {
        if (alive) setState({ key, data, error: null, loading: false });
      })
      .catch((error: unknown) => {
        if (alive) setState((previous) => ({ key, data: previous.data, error, loading: false }));
      });
    return () => {
      alive = false;
    };
  }, [key, nonce]);

  const reload = useCallback(() => setNonce((value) => value + 1), []);

  const setData = useCallback((updater: T | ((previous: T | null) => T | null)) => {
    setState((previous) => ({
      ...previous,
      data: typeof updater === 'function' ? (updater as (prev: T | null) => T | null)(previous.data) : updater,
    }));
  }, []);

  if (key !== state.key) return { data: null, error: null, loading: key !== null, reload, setData };
  return { ...state, reload, setData };
}

/** Tracks a pending mutation and exposes a stable runner. */
export function usePending() {
  const [pending, setPending] = useState<string | null>(null);
  const run = useCallback(async <T,>(label: string, action: () => Promise<T>): Promise<T> => {
    setPending(label);
    try {
      return await action();
    } finally {
      setPending(null);
    }
  }, []);

  return { pending, isPending: pending !== null, run };
}
