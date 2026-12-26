import type { EngineBootInfo, EngineRequest, WorkerMessage } from './protocol';

export type EngineState =
  | { status: 'loading'; stage: string }
  | { status: 'ready'; info: EngineBootInfo }
  | { status: 'error'; error: string };

export class EngineError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

type Distribute<T> = T extends unknown ? Omit<T, 'id'> : never;

let worker: Worker | null = null;
let nextId = 1;
let state: EngineState = { status: 'loading', stage: 'Starting' };
const listeners = new Set<(s: EngineState) => void>();
const pending = new Map<number, { resolve: (v: any) => void; reject: (e: Error) => void }>();

function setState(next: EngineState) {
  state = next;
  listeners.forEach((l) => l(state));
}

function ensureWorker(): Worker {
  if (worker) return worker;
  worker = new Worker(new URL('./engine.worker.ts', import.meta.url), { type: 'module' });
  worker.onmessage = (e: MessageEvent<WorkerMessage>) => {
    const msg = e.data;
    if (msg.type === 'progress') setState({ status: 'loading', stage: msg.stage });
    else if (msg.type === 'ready') setState({ status: 'ready', info: msg.info });
    else if (msg.type === 'boot-error') {
      setState({ status: 'error', error: msg.error });
      pending.forEach((p) => p.reject(new EngineError(msg.error, 503)));
      pending.clear();
    } else if (msg.type === 'response') {
      const p = pending.get(msg.id);
      if (!p) return;
      pending.delete(msg.id);
      if (!msg.ok) p.reject(new EngineError(msg.error, 500));
      else if (msg.status >= 400) p.reject(new EngineError(msg.body?.error ?? `Engine returned ${msg.status}`, msg.status));
      else p.resolve(msg.body);
    }
  };
  worker.onerror = (e) => setState({ status: 'error', error: e.message || 'Engine worker failed to start' });
  return worker;
}

function send<T>(req: Distribute<EngineRequest>): Promise<T> {
  const w = ensureWorker();
  if (state.status === 'error') return Promise.reject(new EngineError(state.error, 503));
  const id = nextId++;
  return new Promise<T>((resolve, reject) => {
    pending.set(id, { resolve, reject });
    w.postMessage({ ...req, id } as EngineRequest);
  });
}

export const engine = {
  start: () => void ensureWorker(),
  get: <T>(path: string, query?: Record<string, string>) => send<T>({ kind: 'call', method: 'GET', path, query }),
  post: <T>(path: string, body?: unknown) => send<T>({ kind: 'call', method: 'POST', path, body }),
  reset: () => send<{ reset: boolean }>({ kind: 'reset' }),
  state: () => state,
  subscribe(fn: (s: EngineState) => void) {
    listeners.add(fn);
    fn(state);
    return () => listeners.delete(fn);
  },
};
