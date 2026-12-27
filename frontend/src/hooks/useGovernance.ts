import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_POLICY } from '../data/simulatorData';
import type { PolicyParameters } from '../types/simulator';
import { append, createIdentity, firstBroken, problemWith, type ApprovedChange, type Identity, type LogEntry } from '../lib/governance';

const LOG_KEY = 'eds_change_log_v1';
const ID_KEY = 'eds_signing_key_v1';

function load<T>(key: string, fallback: T): T {
  try { return JSON.parse(localStorage.getItem(key) ?? 'null') ?? fallback; } catch { return fallback; }
}
function save(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage unavailable: lasts until reload */ }
}

/** The rules in force are whatever the last approved change in an intact log says. */
export function useGovernance() {
  const [log, setLog] = useState<LogEntry[]>(() => load<LogEntry[]>(LOG_KEY, []));
  const [identity, setIdentity] = useState<Identity | null>(() => load<Identity | null>(ID_KEY, null));
  const [brokenAt, setBrokenAt] = useState<number | null>(null);
  const [checked, setChecked] = useState(false);
  const latest = useRef(log);
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  const recheck = useCallback(async () => {
    const stored = load<LogEntry[]>(LOG_KEY, latest.current);
    const bad = await firstBroken(stored).catch(() => 1);
    latest.current = stored;
    setLog(stored);
    setBrokenAt(bad);
    setChecked(true);
    return bad;
  }, []);
  useEffect(() => { void recheck(); }, [recheck]);

  const changes = useMemo(() => log.filter((e) => e.kind === 'rules').map((e) => e.data as ApprovedChange), [log]);
  const policy: PolicyParameters = useMemo(
    () => (checked && brokenAt === null && changes.length ? changes[changes.length - 1].proposal.to : DEFAULT_POLICY),
    [checked, brokenAt, changes],
  );

  /** One write at a time, so two quick clicks cannot fork the chain. */
  const record = useCallback((kind: string, data: unknown) => {
    const run = queue.current.then(async () => {
      if ((await recheck()) !== null) throw new Error('The change log was altered, so nothing can be added to it.');
      const next = await append(latest.current, kind, data);
      latest.current = next;
      save(LOG_KEY, next);
      setLog(next);
    });
    queue.current = run.catch(() => undefined);
    return run;
  }, [recheck]);

  const applyChange = useCallback(async (change: ApprovedChange) => {
    const problem = await problemWith(change, policy, changes.map((c) => c.proposal.id));
    if (problem) throw new Error(problem);
    await record('rules', change);
  }, [policy, changes, record]);

  const createKey = useCallback(async (name: string) => {
    const id = await createIdentity(name);
    save(ID_KEY, id);
    setIdentity(id);
  }, []);

  const startOver = useCallback(() => {
    latest.current = [];
    save(LOG_KEY, []);
    setLog([]);
    setBrokenAt(null);
  }, []);

  return { log, identity, brokenAt, policy, record, recheck, applyChange, createKey, startOver };
}
export type Governance = ReturnType<typeof useGovernance>;
