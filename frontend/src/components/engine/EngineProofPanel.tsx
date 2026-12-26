import React, { useState } from 'react';
import { X, ShieldCheck, Cpu, FileCode2, Loader2, CheckCircle2, XCircle } from 'lucide-react';
import { useEngineState } from '../../hooks/useEngine';
import { runParityCheck, ParityReport } from '../../lib/parity';

const REPO = 'https://github.com/sanvidvaidya/enterprise-decision-intelligence-simulator';

export const EngineProofPanel: React.FC<{ open: boolean; onClose: () => void }> = ({ open, onClose }) => {
  const state = useEngineState();
  const [report, setReport] = useState<ParityReport | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const run = async () => {
    setRunning(true);
    setError(null);
    try {
      setReport(await runParityCheck());
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setRunning(false);
    }
  };

  const info = state.status === 'ready' ? state.info : null;

  return (
    <div className="fixed inset-0 z-[60] bg-stone-950/50 backdrop-blur-sm flex items-start justify-center p-4 overflow-y-auto" role="dialog" aria-modal="true" aria-labelledby="proof-title" onClick={onClose}>
      <div className="bg-white rounded-2xl shadow-2xl max-w-3xl w-full mt-16 p-6 space-y-5" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="proof-title" className="text-xl font-bold text-stone-900 flex items-center gap-2"><ShieldCheck className="w-5 h-5 text-emerald-600" /> Check what is actually running</h2>
            <p className="text-sm text-stone-600 mt-1">
              The Causal, Replay, Game Theory and Dispatch screens call the repository's Python package directly, compiled to
              WebAssembly with Pyodide. Here is how to confirm that yourself.
            </p>
          </div>
          <button onClick={onClose} aria-label="Close" className="p-1.5 rounded-lg hover:bg-stone-100"><X className="w-5 h-5" /></button>
        </div>

        <section className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
          {[
            ['Runtime', info ? `Pyodide ${info.pyodideVersion}` : state.status],
            ['Python', info?.pythonVersion ?? '…'],
            ['Start-up', info ? `${(info.bootMs / 1000).toFixed(1)} s` : '…'],
            ['Sample rows', info ? String(Object.values(info.manifest.row_counts).reduce((a, b) => a + b, 0)) : '…'],
          ].map(([k, v]) => (
            <div key={k} className="p-3 rounded-xl bg-stone-50 border border-stone-200">
              <div className="text-[10px] uppercase tracking-wider text-stone-500">{k}</div>
              <div className="font-mono font-semibold text-stone-900 text-sm">{v}</div>
            </div>
          ))}
        </section>

        <section>
          <h3 className="text-sm font-bold text-stone-900 flex items-center gap-2 mb-2"><Cpu className="w-4 h-4" /> 1. Two engines, one answer</h3>
          <p className="text-xs text-stone-600 mb-3">
            The Cockpit and Portfolio screens score accounts instantly in TypeScript. This button scores all sample accounts again
            in Python and compares score, level and every factor's points.
          </p>
          <button onClick={run} disabled={running || state.status !== 'ready'} className="px-4 py-2 rounded-xl bg-stone-900 text-white text-sm font-semibold disabled:opacity-40 flex items-center gap-2">
            {running && <Loader2 className="w-4 h-4 animate-spin" />} Run parity check
          </button>
          {error && <p className="text-xs text-rose-700 font-mono mt-2">{error}</p>}
          {report && (
            <div className="mt-3">
              <div className={`text-sm font-semibold flex items-center gap-2 ${report.matched === report.total ? 'text-emerald-700' : 'text-rose-700'}`}>
                {report.matched === report.total ? <CheckCircle2 className="w-4 h-4" /> : <XCircle className="w-4 h-4" />}
                {report.matched} of {report.total} accounts match exactly ({report.ms} ms)
              </div>
              <div className="mt-2 max-h-48 overflow-y-auto border border-stone-200 rounded-lg">
                <table className="w-full text-[11px] font-mono">
                  <thead className="bg-stone-50 text-stone-500 sticky top-0"><tr><th className="p-1.5 text-left">Account</th><th className="p-1.5 text-right">TypeScript</th><th className="p-1.5 text-right">Python</th><th className="p-1.5 text-center">Factors</th></tr></thead>
                  <tbody>
                    {report.rows.map((r) => (
                      <tr key={r.customer_id} className={`border-t border-stone-100 ${r.match ? '' : 'bg-rose-50'}`}>
                        <td className="p-1.5">{r.customer_id}</td>
                        <td className="p-1.5 text-right">{r.ts_score} {r.ts_level}</td>
                        <td className="p-1.5 text-right">{r.py_score} {r.py_level}</td>
                        <td className="p-1.5 text-center">{r.factors_match ? '✓' : '✗'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>

        <section>
          <h3 className="text-sm font-bold text-stone-900 flex items-center gap-2 mb-2"><FileCode2 className="w-4 h-4" /> 2. The code you are running</h3>
          <p className="text-xs text-stone-600 mb-2">
            A SHA-256 fingerprint of the Python source files served to this tab. Run <span className="font-mono">python scripts/build_web_engine.py</span> on
            the repository and compare with <span className="font-mono">frontend/public/engine/manifest.json</span>.
          </p>
          <div className="font-mono text-[11px] bg-stone-950 text-emerald-300 p-3 rounded-xl break-all">{info?.manifest.source_bundle_sha256 ?? '…'}</div>
          {info && (
            <details className="mt-2 text-xs">
              <summary className="cursor-pointer text-stone-600">Per-file hashes ({Object.keys(info.manifest.source_sha256).length} files)</summary>
              <ul className="mt-2 space-y-0.5 font-mono text-[10px] text-stone-600 max-h-40 overflow-y-auto">
                {Object.entries(info.manifest.source_sha256).map(([f, h]) => (
                  <li key={f}>
                    <a className="underline hover:text-stone-900" href={`${REPO}/blob/main/${f}`} target="_blank" rel="noreferrer">{f}</a> {h.slice(0, 16)}…
                  </li>
                ))}
              </ul>
            </details>
          )}
        </section>

        <section className="text-xs text-stone-600 space-y-1 border-t border-stone-100 pt-4">
          <h3 className="text-sm font-bold text-stone-900 mb-1">3. What this does not prove</h3>
          <p>The 30 accounts are synthetic, generated from a fixed seed. Weights, thresholds and competitor parameters are written by hand, not learned. Nothing here has been validated on a real customer base.</p>
          <p>
            Tests and CI: <a className="underline" href={`${REPO}/actions`} target="_blank" rel="noreferrer">GitHub Actions</a> ·
            Source: <a className="underline" href={REPO} target="_blank" rel="noreferrer">repository</a>
          </p>
        </section>
      </div>
    </div>
  );
};
