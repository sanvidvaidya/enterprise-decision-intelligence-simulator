export type EngineRequest =
  | { id: number; kind: 'call'; method: 'GET' | 'POST'; path: string; query?: Record<string, string>; body?: unknown }
  | { id: number; kind: 'reset' };

export type EngineResponse =
  | { id: number; ok: true; status: number; body: any }
  | { id: number; ok: false; error: string };

export interface EngineBootInfo {
  pyodideVersion: string;
  pythonVersion: string;
  sqliteVersion: string;
  bootMs: number;
  manifest: EngineManifest;
}

export interface EngineManifest {
  package: string;
  entrypoint: string;
  source_sha256: Record<string, string>;
  source_bundle_sha256: string;
  row_counts: Record<string, number>;
  zip_bytes: number;
}

export type WorkerMessage =
  | { type: 'ready'; info: EngineBootInfo }
  | { type: 'boot-error'; error: string }
  | { type: 'progress'; stage: string }
  | ({ type: 'response' } & EngineResponse);
