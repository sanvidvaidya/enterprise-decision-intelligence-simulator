import React from 'react';
import { Cpu, AlertTriangle, Loader2 } from 'lucide-react';
import { useEngineState } from '../../hooks/useEngine';

/** Shown above every screen that runs the Python engine. */
export const EngineNotice: React.FC<{ error?: string | null; loading?: boolean; onOpenProof?: () => void }> = ({
  error,
  loading,
  onOpenProof,
}) => {
  const state = useEngineState();

  if (state.status === 'error' || error) {
    return (
      <div role="alert" className="flex items-start gap-3 p-4 rounded-xl border border-rose-200 bg-rose-50 text-rose-900 text-sm">
        <AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0" />
        <div>
          <div className="font-semibold">The Python engine could not answer this request.</div>
          <div className="text-rose-800/80 font-mono text-xs mt-1 break-all">
            {state.status === 'error' ? state.error : error}
          </div>
          <div className="text-xs mt-1 text-rose-800/80">Nothing on this screen is a placeholder, so it stays empty rather than showing made-up numbers.</div>
        </div>
      </div>
    );
  }

  if (state.status === 'loading') {
    return (
      <div aria-live="polite" className="flex items-center gap-3 p-4 rounded-xl border border-amber-200 bg-amber-50 text-amber-950 text-sm">
        <Loader2 className="w-4 h-4 animate-spin" />
        <div>
          <span className="font-semibold">Starting the Python engine in your browser.</span>{' '}
          <span className="text-amber-900/80">{state.stage}. This takes a few seconds on the first visit (about 13 MB, then cached).</span>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-xl border border-emerald-200 bg-emerald-50/70 text-emerald-950 text-xs">
      <div className="flex items-center gap-2">
        <Cpu className="w-4 h-4 text-emerald-700" />
        <span>
          Computed live by <span className="font-mono font-semibold">src/decision_intelligence</span> (Python {state.info.pythonVersion} on
          Pyodide {state.info.pyodideVersion}, SQLite {state.info.sqliteVersion}) in this tab. No server, no canned results.
        </span>
        {loading && <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-700" />}
      </div>
      {onOpenProof && (
        <button onClick={onOpenProof} className="font-semibold underline underline-offset-2 hover:text-emerald-700">
          Verify it
        </button>
      )}
    </div>
  );
};
