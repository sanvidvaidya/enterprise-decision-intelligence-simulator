import React, { useEffect, useState } from 'react';
import { Clock, GitBranch, History, Play } from 'lucide-react';
import type { Customer, CounterfactualBranch, ReplayInterventionType, ReplayCheckpoint } from '../types/simulator';
import { fetchCustomerReplay, runReplayBranch } from '../services/api';
import { useEngineQuery } from '../hooks/useEngine';
import { EngineNotice } from './engine/EngineNotice';
import { usd } from '../lib/format';

interface TimeTravelReplayProps {
  customers: Customer[];
  selectedCustomerId?: string;
  onSelectCustomer: (id: string) => void;
  onOpenProof?: () => void;
}

const INTERVENTIONS: Array<{ id: ReplayInterventionType; label: string; detail: string; params?: Record<string, number> }> = [
  { id: 'resolve_critical_tickets', label: 'Resolve critical tickets', detail: 'No critical ticket counts from the branch date on, including ones opened later.' },
  { id: 'seat_enablement_sprint', label: 'Seat enablement sprint', detail: '30% of the unused seats become active each month from the branch date.', params: { lift_pct: 30 } },
  { id: 'contract_extension', label: 'Renewal moved 90 days later', detail: 'From the branch date, the renewal date is 90 days later.', params: { extension_days: 90 } },
  { id: 'comprehensive_playbook', label: 'All three together', detail: 'No critical tickets, 30% of unused seats active and renewal 90 days later.', params: { lift_pct: 30, extension_days: 90 } },
];

const levelColor = (l: string) => (l === 'High' ? 'text-rose-700 bg-rose-50 border-rose-200' : l === 'Medium' ? 'text-amber-800 bg-amber-50 border-amber-200' : 'text-emerald-700 bg-emerald-50 border-emerald-200');

function TrajectoryChart({ branch }: { branch: CounterfactualBranch }) {
  const pts = branch.trajectory_comparison;
  const W = 640, H = 220, P = 32;
  const x = (i: number) => P + (i * (W - 2 * P)) / Math.max(1, pts.length - 1);
  const y = (v: number) => H - P - (v / 100) * (H - 2 * P);
  const line = (key: 'factual_score' | 'counterfactual_score') => pts.map((p, i) => `${i ? 'L' : 'M'}${x(i)},${y(p[key])}`).join(' ');
  const bi = pts.findIndex((p) => p.checkpoint_date >= branch.branch_date);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img" aria-label="Risk score over time, actual versus counterfactual">
      {[0, 30, 55, 100].map((v) => (
        <g key={v}>
          <line x1={P} x2={W - P} y1={y(v)} y2={y(v)} stroke="#e7e5e4" strokeDasharray={v === 55 || v === 30 ? '4 4' : undefined} />
          <text x={4} y={y(v) + 4} fontSize="10" fill="#78716c">{v}</text>
        </g>
      ))}
      {bi >= 0 && <line x1={x(bi)} x2={x(bi)} y1={P / 2} y2={H - P} stroke="#d97706" strokeDasharray="3 3" />}
      <path d={line('factual_score')} fill="none" stroke="#e11d48" strokeWidth={2.5} />
      <path d={line('counterfactual_score')} fill="none" stroke="#059669" strokeWidth={2.5} strokeDasharray="6 4" />
      {pts.map((p, i) => (
        <g key={p.checkpoint_date}>
          <circle cx={x(i)} cy={y(p.factual_score)} r={3.5} fill="#e11d48" />
          <circle cx={x(i)} cy={y(p.counterfactual_score)} r={3.5} fill="#059669" />
          <text x={x(i)} y={H - 10} fontSize="10" textAnchor="middle" fill="#57534e">{p.checkpoint_date.slice(5)}</text>
        </g>
      ))}
    </svg>
  );
}

export const TimeTravelReplay: React.FC<TimeTravelReplayProps> = ({ customers, selectedCustomerId = 'CUS-020', onSelectCustomer, onOpenProof }) => {
  const [activeCustomer, setActiveCustomer] = useState(selectedCustomerId);
  const replay = useEngineQuery(() => fetchCustomerReplay(activeCustomer), [activeCustomer]);
  const [branchDate, setBranchDate] = useState<string>('');
  const [intervention, setIntervention] = useState<ReplayInterventionType>('comprehensive_playbook');
  const [branch, setBranch] = useState<CounterfactualBranch | null>(null);
  const [running, setRunning] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);

  const checkpoints: ReplayCheckpoint[] = replay.data?.checkpoints ?? [];

  useEffect(() => {
    setBranch(null);
    setRunError(null);
    if (checkpoints.length > 1) setBranchDate(checkpoints[Math.max(0, checkpoints.length - 4)].checkpoint_date);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [replay.data]);

  const run = async () => {
    setRunning(true);
    setRunError(null);
    try {
      const chosen = INTERVENTIONS.find((i) => i.id === intervention)!;
      setBranch(await runReplayBranch({ customer_id: activeCustomer, branch_date: branchDate, intervention_type: intervention, intervention_params: chosen.params }));
    } catch (e) {
      setRunError(e instanceof Error ? e.message : String(e));
    } finally {
      setRunning(false);
    }
  };

  const events = branch?.event_stream ?? replay.data?.events ?? [];

  return (
    <div className="space-y-6">
      <div className="p-6 bg-stone-900 text-stone-100 rounded-2xl shadow-lg border border-stone-800 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <Clock className="w-5 h-5 text-amber-400" />
            <span className="text-xs font-mono uppercase tracking-widest text-amber-400 font-semibold">Point-in-time replay</span>
          </div>
          <h2 className="text-2xl font-bold font-['Outfit'] !text-stone-50">What did we know each month, and what if we had acted?</h2>
          <p className="text-stone-400 text-sm mt-1 max-w-2xl">
            Each checkpoint reads only the usage and tickets dated on or before it. The data holds no history of contract
            changes, so today's renewal date and contract value are used for every month. Branching replays the same months
            with one intervention applied.
          </p>
        </div>
        <div className="bg-stone-800/80 p-2.5 rounded-xl border border-stone-700/80 flex items-center gap-3">
          <label htmlFor="replay-account" className="text-xs text-stone-400 font-medium">Account</label>
          <select
            id="replay-account"
            value={activeCustomer}
            onChange={(e) => {
              setActiveCustomer(e.target.value);
              onSelectCustomer(e.target.value);
            }}
            className="bg-stone-900 border border-stone-700 text-stone-200 text-sm rounded-lg px-3 py-1.5 focus:ring-2 focus:ring-amber-500 outline-none"
          >
            {customers.map((c) => (
              <option key={c.customer_id} value={c.customer_id}>{c.customer_id} · {c.customer_name}</option>
            ))}
          </select>
        </div>
      </div>

      <EngineNotice error={replay.error} loading={replay.loading} onOpenProof={onOpenProof} />

      {replay.data && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-6">
            <section className="bg-white/90 rounded-2xl p-6 border border-stone-200/80 shadow-sm">
              <h3 className="text-lg font-bold text-stone-900 flex items-center gap-2 mb-4">
                <History className="w-5 h-5 text-amber-700" /> Monthly checkpoints, as they looked at the time
              </h3>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="text-left text-stone-500">
                    <tr>
                      <th className="py-2 pr-3 font-medium">As of</th>
                      <th className="py-2 pr-3 font-medium text-right">Risk</th>
                      <th className="py-2 pr-3 font-medium text-right">Active users</th>
                      <th className="py-2 pr-3 font-medium text-right">Critical tickets</th>
                      <th className="py-2 pr-3 font-medium text-right">Days to renewal</th>
                      <th className="py-2 font-medium">Drivers firing</th>
                    </tr>
                  </thead>
                  <tbody>
                    {checkpoints.map((c) => (
                      <tr key={c.checkpoint_date} className="border-t border-stone-100 align-top">
                        <td className="py-2 pr-3 font-mono whitespace-nowrap">{c.checkpoint_date}</td>
                        <td className="py-2 pr-3 text-right">
                          <span className={`font-mono font-bold px-1.5 py-0.5 rounded border ${levelColor(c.risk_level)}`}>{c.risk_score}</span>
                        </td>
                        <td className="py-2 pr-3 text-right font-mono">{c.active_users}/{c.seats_purchased}</td>
                        <td className="py-2 pr-3 text-right font-mono">{c.critical_tickets_count}</td>
                        <td className="py-2 pr-3 text-right font-mono">{c.days_to_renewal}</td>
                        <td className="py-2 text-stone-600">{c.active_factors.join(', ') || '–'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {branch && (
              <section className="bg-white/90 rounded-2xl p-6 border border-stone-200/80 shadow-sm space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-lg font-bold text-stone-900">Actual vs. branched timeline</h3>
                  <div className="flex gap-4 text-xs">
                    <span className="flex items-center gap-1.5"><span className="w-4 h-0.5 bg-rose-600" /> Actual</span>
                    <span className="flex items-center gap-1.5"><span className="w-4 h-0.5 border-t-2 border-dashed border-emerald-600" /> With intervention</span>
                  </div>
                </div>
                <TrajectoryChart branch={branch} />
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-center">
                  <Stat label="Risk at last checkpoint" value={`${branch.impact_summary.initial_score} → ${branch.impact_summary.counterfactual_score}`} />
                  <Stat label="Points removed" value={String(branch.impact_summary.score_reduction)} />
                  <Stat label="High-risk months avoided" value={String(branch.impact_summary.high_risk_checkpoints_avoided)} />
                  <Stat label="ACV moved out of High" value={usd(branch.impact_summary.protected_acv)} hint={`Contract ACV ${usd(branch.impact_summary.contract_acv)}`} />
                </div>
              </section>
            )}
          </div>

          <aside className="space-y-6">
            <div className="bg-stone-900 text-stone-100 rounded-2xl p-6 border border-stone-800 shadow-md">
              <div className="flex items-center gap-2 mb-3">
                <GitBranch className="w-5 h-5 text-amber-400" />
                <h3 className="!text-stone-50 font-bold text-lg font-['Outfit']">Branch the timeline</h3>
              </div>
              <label htmlFor="branch-date" className="text-xs text-stone-400">Intervene from</label>
              <select
                id="branch-date"
                value={branchDate}
                onChange={(e) => setBranchDate(e.target.value)}
                className="w-full mt-1 mb-4 bg-stone-800 border border-stone-700 text-stone-200 text-sm rounded-lg px-3 py-2"
              >
                {checkpoints.map((c) => (
                  <option key={c.checkpoint_date} value={c.checkpoint_date}>{c.checkpoint_date}</option>
                ))}
              </select>
              <div className="space-y-2" role="radiogroup" aria-label="Intervention">
                {INTERVENTIONS.map((i) => (
                  <button
                    key={i.id}
                    role="radio"
                    aria-checked={intervention === i.id}
                    onClick={() => setIntervention(i.id)}
                    className={`w-full text-left p-3 rounded-xl border text-xs transition-colors ${intervention === i.id ? 'bg-amber-500/15 border-amber-500 text-amber-100' : 'bg-stone-800/70 border-stone-700 text-stone-300 hover:bg-stone-800'}`}
                  >
                    <div className="font-semibold text-sm">{i.label}</div>
                    <div className="text-stone-400 mt-0.5">{i.detail}</div>
                  </button>
                ))}
              </div>
              <button
                onClick={run}
                disabled={running || !branchDate}
                className="w-full mt-4 py-3 bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-stone-950 font-bold rounded-xl text-sm flex items-center justify-center gap-2"
              >
                <Play className="w-4 h-4" /> {running ? 'Replaying…' : 'Replay with intervention'}
              </button>
              {runError && <p className="mt-3 text-xs text-rose-300 font-mono">{runError}</p>}
            </div>

            <div className="bg-white/90 rounded-2xl p-5 border border-stone-200/80 shadow-sm">
              <h3 className="text-sm font-bold text-stone-900 mb-3">Event log {branch ? '(with branch)' : ''}</h3>
              <ol className="space-y-2 max-h-96 overflow-y-auto pr-1">
                {events.map((ev) => (
                  <li key={ev.event_id} className={`text-xs p-2.5 rounded-lg border ${ev.is_counterfactual ? 'bg-emerald-50 border-emerald-200' : 'bg-stone-50 border-stone-200/70'}`}>
                    <div className="flex justify-between gap-2 font-mono text-[10px] text-stone-500">
                      <span>{ev.event_date.slice(0, 10)}</span>
                      <span>{ev.is_counterfactual ? 'counterfactual' : ev.source_system}</span>
                    </div>
                    <div className="font-semibold text-stone-800 mt-0.5">{ev.title}</div>
                    <div className="text-stone-500">{ev.detail}</div>
                  </li>
                ))}
              </ol>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
};

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="p-3 rounded-xl bg-stone-50 border border-stone-200/80">
      <div className="text-[10px] uppercase tracking-wider text-stone-500">{label}</div>
      <div className="text-lg font-bold font-mono text-stone-900">{value}</div>
      {hint && <div className="text-[10px] text-stone-500">{hint}</div>}
    </div>
  );
}
