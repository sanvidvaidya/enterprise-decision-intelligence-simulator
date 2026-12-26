import { useEffect, useState, DependencyList } from 'react';
import { engine, EngineState } from '../engine/client';

export function useEngineState(): EngineState {
  const [state, setState] = useState<EngineState>(engine.state());
  useEffect(() => {
    engine.start();
    const unsubscribe = engine.subscribe(setState);
    return () => {
      unsubscribe();
    };
  }, []);
  return state;
}

export interface QueryResult<T> {
  data: T | null;
  error: string | null;
  loading: boolean;
  reload: () => void;
}

/** Runs an engine call and tracks loading / error state. */
export function useEngineQuery<T>(fn: () => Promise<T>, deps: DependencyList): QueryResult<T> {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError(null);
    fn()
      .then((d) => alive && setData(d))
      .catch((e) => alive && setError(e instanceof Error ? e.message : String(e)))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);

  return { data, error, loading, reload: () => setTick((t) => t + 1) };
}
