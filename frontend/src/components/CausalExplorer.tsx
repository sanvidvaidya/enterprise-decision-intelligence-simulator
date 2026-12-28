import React, { useEffect, useMemo, useState } from 'react';
import { Network, GitCommit, Sliders, ArrowRight, Activity, Zap, RotateCcw } from 'lucide-react';
import type { Customer, CounterfactualResult } from '../types/simulator';
import { fetchCustomerCausal, runCausalCounterfactual } from '../services/api';
import { useEngineQuery } from '../hooks/useEngine';
import { EngineNotice } from './engine/EngineNotice';
import { formatCausalValue, signed } from '../lib/format';

interface CausalExplorerProps {
  customers: Customer[];
  selectedCustomerId?: string;
  onSelectCustomer: (id: string) => void;
  onOpenProof?: () => void;
}

/** Interventions a user can apply. Values are what do() sets the node to. */
const LEVERS: Array<{ node: string; label: string; options: Array<{ value: number; label: string }> }> = [
  { node: 'critical_tickets', label: 'Resolve critical tickets', options: [{ value: 0, label: 'Set to 0' }] },
  { node: 'feature_adoption', label: 'Feature adoption', options: [{ value: 60, label: '60%' }, { value: 85, label: '85%' }] },
  { node: 'executive_sponsor_engaged', label: 'Executive sponsor', options: [{ value: 1, label: 'Engaged' }] },
  { node: 'seat_utilization', label: 'Seat utilization', options: [{ value: 0.75, label: '75%' }, { value: 0.9, label: '90%' }] },
];

export const CausalExplorer: React.FC<CausalExplorerProps> = ({
  customers,
  selectedCustomerId = 'CUS-020',
  onSelectCustomer,
  onOpenProof,
}) => {
  const [activeCustomer, setActiveCustomer] = useState(selectedCustomerId);
  const analysis = useEngineQuery(() => fetchCustomerCausal(activeCustomer), [activeCustomer]);
  const [interventions, setInterventions] = useState<Record<string, number>>({});
  const [result, setResult] = useState<CounterfactualResult | null>(null);
  const [running, setRunning] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);

  useEffect(() => {
    setInterventions({});
    setResult(null);
    setRunError(null);
  }, [activeCustomer]);

  const customerName = customers.find((c) => c.customer_id === activeCustomer)?.customer_name ?? activeCustomer;
  const a = analysis.data;
  const causePoints = a?.root_cause_attributions.reduce((sum, rc) => sum + rc.causal_points, 0) ?? 0;
  const nodeNames = useMemo(
    () => Object.fromEntries((a?.causal_graph.nodes ?? []).map((n) => [n.node_id, n.name])),
    [a],
  );

  const run = async () => {
    setRunning(true);
    setRunError(null);
    try {
      setResult(await runCausalCounterfactual(activeCustomer, interventions));
    } catch (e) {
      setRunError(e instanceof Error ? e.message : String(e));
    } finally {
      setRunning(false);
    }
  };

  const toggle = (node: string, value: number) =>
    setInterventions((prev) => {
      const next = { ...prev };
      if (next[node] === value) delete next[node];
      else next[node] = value;
      return next;
    });

  return (
    <div className="space-y-6">
      <div className="p-6 bg-stone-900 text-stone-100 rounded-2xl shadow-lg border border-stone-800 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <Network className="w-5 h-5 text-amber-400" />
            <span className="text-xs font-mono uppercase tracking-widest text-amber-400 font-semibold">Structural causal model</span>
          </div>
          <h2 className="text-2xl font-bold font-['Outfit'] !text-stone-50">Why is this account at risk, and what would change it?</h2>
          <p className="text-stone-400 text-sm mt-1 max-w-2xl">
            A hand-specified 9-node graph of how support, adoption and sponsorship feed renewal risk. The weights are modelling
            assumptions written in <span className="font-mono">causal.py</span>, not learned from data. What the screen proves is
            that every number follows from those assumptions and this account's records.
          </p>
        </div>
        <div className="bg-stone-800/80 p-2.5 rounded-xl border border-stone-700/80 flex items-center gap-3">
          <label htmlFor="causal-account" className="text-xs text-stone-400 font-medium">Account</label>
          <select
            id="causal-account"
            value={activeCustomer}
            onChange={(e) => {
              setActiveCustomer(e.target.value);
              onSelectCustomer(e.target.value);
            }}
            className="bg-stone-900 border border-stone-700 text-stone-200 text-sm rounded-lg px-3 py-1.5 focus:ring-2 focus:ring-amber-500 outline-none"
          >
            {customers.map((c) => (
              <option key={c.customer_id} value={c.customer_id}>
                {c.customer_id} · {c.customer_name}
              </option>
            ))}
          </select>
        </div>
      </div>

      <EngineNotice error={analysis.error} loading={analysis.loading} onOpenProof={onOpenProof} />

      {a && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-6">
            <section className="bg-white/90 rounded-2xl p-6 border border-stone-200/80 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <h3 className="text-lg font-bold text-stone-900 flex items-center gap-2">
                  <GitCommit className="w-5 h-5 text-amber-700" />
                  Observed state for {customerName} on {a.as_of}
                </h3>
                <span className="text-xs font-mono bg-stone-100 text-stone-700 px-2.5 py-1 rounded-full border border-stone-200">
                  {a.causal_graph.nodes.length} nodes · {a.causal_graph.edges.length} edges · acyclic (checked in code)
                </span>
              </div>
              <div className="grid grid-cols-2 md:grid-cols-3 gap-3 mb-6">
                {a.causal_graph.topological_order.map((id) => {
                  const node = a.causal_graph.nodes.find((n) => n.node_id === id)!;
                  const isOutcome = id === 'renewal_risk_score';
                  return (
                    <div
                      key={id}
                      title={node.description}
                      className={`p-3 rounded-xl border ${isOutcome ? 'bg-amber-50 border-amber-300' : 'bg-stone-50/80 border-stone-200/80'}`}
                    >
                      <div className="flex items-center justify-between text-[10px] text-stone-500 mb-1 font-mono uppercase tracking-wider">
                        <span>{node.category}</span>
                        {node.is_intervention_target && <span className="text-amber-700">lever</span>}
                      </div>
                      <div className="font-semibold text-sm text-stone-800">{node.name}</div>
                      <div className="text-sm font-bold mt-1 text-amber-900 font-mono">{formatCausalValue(id, a.baseline_state[id])}</div>
                    </div>
                  );
                })}
              </div>
              <h4 className="text-xs font-semibold text-stone-500 uppercase tracking-wider mb-2">Links and the weights I assumed</h4>
              <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                {a.causal_graph.edges.map((e) => (
                  <div key={`${e.source}-${e.target}`} className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs p-2 rounded-lg bg-stone-50/70 border border-stone-200/50">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-medium text-stone-700">{nodeNames[e.source]}</span>
                      <ArrowRight className="w-3.5 h-3.5 text-stone-400 flex-shrink-0" />
                      <span className="font-semibold text-stone-900">{nodeNames[e.target]}</span>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-stone-500 sm:max-w-xs sm:truncate" title={e.mechanism}>{e.mechanism}</span>
                      <span className={`font-mono font-bold px-2 py-0.5 rounded text-[11px] border ${e.direct_weight > 0 ? 'bg-rose-50 text-rose-700 border-rose-200' : 'bg-emerald-50 text-emerald-700 border-emerald-200'}`}>
                        {e.form === 'threshold' ? `up to ${e.direct_weight} pts` : signed(e.direct_weight, e.direct_weight !== 0 && Math.abs(e.direct_weight) < 0.01 ? 4 : 2)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            <section className="bg-white/90 rounded-2xl p-6 border border-stone-200/80 shadow-sm">
              <h3 className="text-lg font-bold text-stone-900 flex items-center gap-2 mb-1">
                <Activity className="w-5 h-5 text-amber-700" />
                Where the {a.baseline_state.renewal_risk_score.toFixed(0)} risk points come from
              </h3>
              <p className="text-xs text-stone-500 mb-4">These are the scoring engine's own factors, largest first. {causePoints > 100 ? `They add up to ${causePoints} points; the score stops at 100.` : 'Their points add up to the score.'}</p>
              {a.root_cause_attributions.length === 0 ? (
                <p className="text-sm text-stone-600">No driver crosses a policy threshold for this account. Its risk score is 0.</p>
              ) : (
                <div className="space-y-4">
                  {a.root_cause_attributions.map((rc) => (
                    <div key={rc.node_name} className="space-y-1.5">
                      <div className="flex flex-wrap justify-between items-center gap-2 text-xs">
                        <span className="font-semibold text-stone-800">{rc.node_name}</span>
                        <span className="font-mono text-stone-600">
                          {rc.causal_points.toFixed(0)} pts ·{' '}
                          <span className="font-bold text-amber-900 bg-amber-100/70 px-1.5 py-0.5 rounded">{rc.percentage_of_risk.toFixed(1)}%</span>
                        </span>
                      </div>
                      <div className="w-full bg-stone-100 rounded-full h-2.5 overflow-hidden">
                        <div className="bg-gradient-to-r from-amber-600 to-rose-600 h-2.5 rounded-full" style={{ width: `${Math.min(100, rc.percentage_of_risk)}%` }} />
                      </div>
                      <p className="text-[11px] text-stone-500">{rc.explanation}</p>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="bg-white/90 rounded-2xl p-6 border border-stone-200/80 shadow-sm">
              <h3 className="text-lg font-bold text-stone-900 mb-1">Standard playbooks, ranked by the model</h3>
              <p className="text-xs text-stone-500 mb-4">
                Direct effect is the change from the lever alone. Indirect effect is what flows through the nodes in between.
              </p>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="text-stone-500 text-left">
                    <tr>
                      <th className="py-2 pr-3 font-medium">Playbook</th>
                      <th className="py-2 pr-3 font-medium text-right">Risk after</th>
                      <th className="py-2 pr-3 font-medium text-right">Direct</th>
                      <th className="py-2 pr-3 font-medium text-right">Indirect</th>
                      <th className="py-2 font-medium">Through</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...a.intervention_evaluations]
                      .sort((x, y) => y.score_reduction - x.score_reduction)
                      .map((ev) => (
                        <tr key={ev.action} className="border-t border-stone-100 align-top">
                          <td className="py-2 pr-3">
                            <div className="font-semibold text-stone-800">{ev.playbook_name}</div>
                            <div className="text-stone-500">{ev.description}</div>
                          </td>
                          <td className="py-2 pr-3 text-right font-mono whitespace-nowrap">
                            {ev.baseline_score.toFixed(0)} → <span className="font-bold text-emerald-700">{ev.simulated_score.toFixed(0)}</span>
                          </td>
                          <td className="py-2 pr-3 text-right font-mono">{signed(ev.direct_effect)}</td>
                          <td className="py-2 pr-3 text-right font-mono">{signed(ev.indirect_effect)}</td>
                          <td className="py-2 text-stone-600">{ev.mediators.map((m) => nodeNames[m] ?? m).join(', ') || '–'}</td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>

          <aside className="space-y-6">
            <div className="bg-stone-900 text-stone-100 rounded-2xl p-6 border border-stone-800 shadow-md lg:sticky lg:top-24">
              <div className="flex items-center gap-2 mb-2">
                <Sliders className="w-5 h-5 text-amber-400" />
                <h3 className="!text-stone-50 font-bold text-lg font-['Outfit']">Try your own intervention</h3>
              </div>
              <p className="text-xs text-stone-400 mb-5">
                Pick one or more levers. The engine runs Pearl's three steps: infer this account's unexplained variation
                (abduction), set the levers (action), then recompute everything downstream (prediction).
              </p>
              <div className="space-y-3">
                {LEVERS.map((lever) => (
                  <div key={lever.node} className="bg-stone-800/80 p-3 rounded-xl border border-stone-700/60">
                    <div className="flex justify-between text-xs mb-2 gap-2">
                      <span className="text-stone-200 font-medium">{lever.label}</span>
                      <span className="text-stone-400 font-mono">now {formatCausalValue(lever.node, a.baseline_state[lever.node])}</span>
                    </div>
                    <div className="flex gap-2">
                      {lever.options.map((o) => {
                        const on = interventions[lever.node] === o.value;
                        return (
                          <button
                            key={o.label}
                            aria-pressed={on}
                            onClick={() => toggle(lever.node, o.value)}
                            className={`flex-1 text-xs py-2 rounded-lg border transition-colors ${on ? 'bg-amber-500 text-stone-900 border-amber-400 font-bold' : 'bg-stone-900 text-stone-300 border-stone-700 hover:bg-stone-800'}`}
                          >
                            {o.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
              <div className="flex gap-2 mt-4">
                <button
                  onClick={run}
                  disabled={running || Object.keys(interventions).length === 0}
                  className="flex-1 py-3 bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-stone-950 font-bold rounded-xl text-sm flex items-center justify-center gap-2"
                >
                  <Zap className="w-4 h-4" />
                  {running ? 'Computing…' : 'Compute counterfactual'}
                </button>
                <button
                  onClick={() => {
                    setInterventions({});
                    setResult(null);
                  }}
                  aria-label="Clear interventions"
                  className="px-3 rounded-xl bg-stone-800 border border-stone-700 text-stone-300 hover:text-white"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
              </div>
              {runError && <p className="mt-3 text-xs text-rose-300 font-mono">{runError}</p>}
              {result && (
                <div className="mt-4 p-4 rounded-xl bg-stone-800/90 border border-amber-500/50 space-y-3">
                  <div className="grid grid-cols-2 gap-2 text-center">
                    <div className="p-2.5 bg-stone-900/80 rounded-lg">
                      <div className="text-[10px] text-stone-400 uppercase font-mono">Actual risk</div>
                      <div className="text-xl font-bold text-rose-400 font-mono">{result.observed.renewal_risk_score.toFixed(0)}</div>
                    </div>
                    <div className="p-2.5 bg-stone-900/80 rounded-lg">
                      <div className="text-[10px] text-stone-400 uppercase font-mono">Counterfactual</div>
                      <div className="text-xl font-bold text-emerald-400 font-mono">{result.counterfactual.renewal_risk_score.toFixed(0)}</div>
                    </div>
                  </div>
                  <div className="text-xs text-stone-300 text-center">
                    {result.score_reduction > 0
                      ? `${result.score_reduction.toFixed(0)} points lower (${result.relative_reduction_pct.toFixed(1)}%).`
                      : 'No change: these levers do not cross any policy threshold for this account.'}
                  </div>
                  <div className="border-t border-stone-700 pt-2 space-y-1">
                    {Object.entries(result.deltas)
                      .filter(([k, d]) => k !== 'renewal_risk_score' && Math.abs(d) > 1e-9)
                      .map(([k]) => (
                        <div key={k} className="flex justify-between text-[11px] font-mono gap-2">
                          <span className="text-stone-400">{nodeNames[k] ?? k}</span>
                          <span className="text-stone-200 whitespace-nowrap">
                            {formatCausalValue(k, result.observed[k])} → {formatCausalValue(k, result.counterfactual[k])}
                          </span>
                        </div>
                      ))}
                  </div>
                </div>
              )}
            </div>
          </aside>
        </div>
      )}
    </div>
  );
};
