/// <reference lib="webworker" />
// Runs the repository's Python package (src/decision_intelligence) inside
// Pyodide. Every number the advanced screens show comes from
// decision_intelligence.api.handle_json, the same router the local HTTP
// server and the pytest suite use.
import type { EngineRequest, WorkerMessage, EngineManifest } from './protocol';

declare const self: DedicatedWorkerGlobalScope;
declare const __ENGINE_VERSION__: string;

const ROOT = '/home/pyodide/eds';
const DB_PATH = `${ROOT}/data/decision_intelligence.db`;

let pyodide: any = null;
let handleJson: ((m: string, p: string, q: string, b: string) => string) | null = null;
let pristineDb: Uint8Array | null = null;
let queue: EngineRequest[] = [];

const post = (msg: WorkerMessage) => self.postMessage(msg);

async function boot() {
  const t0 = performance.now();
  const base = new URL('/', self.location.href).href;
  post({ type: 'progress', stage: 'Downloading Python runtime' });
  const pyodideUrl = `${base}pyodide/pyodide.mjs`;
  const mod = await import(/* @vite-ignore */ pyodideUrl);
  pyodide = await mod.loadPyodide({ indexURL: `${base}pyodide/` });

  post({ type: 'progress', stage: 'Loading engine package' });
  const [zipRes, manifestRes] = await Promise.all([
    fetch(`${base}engine/engine.zip?v=${__ENGINE_VERSION__}`),
    fetch(`${base}engine/manifest.json?v=${__ENGINE_VERSION__}`),
  ]);
  if (!zipRes.ok || !manifestRes.ok) throw new Error('Engine bundle not found on this deployment');
  const zip = new Uint8Array(await zipRes.arrayBuffer());
  const manifest: EngineManifest = await manifestRes.json();
  pyodide.unpackArchive(zip, 'zip', { extractDir: ROOT });
  pristineDb = pyodide.FS.readFile(DB_PATH) as Uint8Array;

  post({ type: 'progress', stage: 'Importing decision_intelligence' });
  pyodide.runPython(`
import sys
sys.path.insert(0, "${ROOT}/src")
import decision_intelligence.api as _eds_api
`);
  const api = pyodide.globals.get('_eds_api');
  handleJson = (m, p, q, b) => api.handle_json(m, p, q, b);

  const pythonVersion = pyodide.runPython('import sys; sys.version.split()[0]');
  const sqliteVersion = pyodide.runPython('import sqlite3; sqlite3.sqlite_version');
  post({
    type: 'ready',
    info: {
      pyodideVersion: pyodide.version,
      pythonVersion,
      sqliteVersion,
      bootMs: Math.round(performance.now() - t0),
      manifest,
    },
  });
  const pending = queue;
  queue = [];
  pending.forEach(handle);
}

function handle(req: EngineRequest) {
  if (!handleJson) {
    queue.push(req);
    return;
  }
  try {
    if (req.kind === 'reset') {
      pyodide.FS.writeFile(DB_PATH, pristineDb);
      post({ type: 'response', id: req.id, ok: true, status: 200, body: { reset: true } });
      return;
    }
    const raw = handleJson(req.method, req.path, JSON.stringify(req.query ?? {}), JSON.stringify(req.body ?? {}));
    const parsed = JSON.parse(raw);
    post({ type: 'response', id: req.id, ok: true, status: parsed.status, body: parsed.body });
  } catch (err) {
    post({ type: 'response', id: req.id, ok: false, error: String(err) });
  }
}

self.onmessage = (e: MessageEvent<EngineRequest>) => handle(e.data);

boot().catch((err) => post({ type: 'boot-error', error: String(err?.message ?? err) }));
