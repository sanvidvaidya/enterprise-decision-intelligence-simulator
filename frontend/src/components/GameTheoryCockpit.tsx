import React, { useMemo } from 'react';
import { Swords, ShieldAlert, Target, Crosshair } from 'lucide-react';
import type { Customer, CompetitorProfile, GameTheoreticEquilibrium } from '../types/simulator';
import { fetchCompetitors, fetchEquilibrium } from '../services/api';
import { useEngineQuery } from '../hooks/useEngine';
import { EngineNotice } from './engine/EngineNotice';
import { usd } from '../lib/format';

interface GameTheoryCockpitProps {
  customers: Customer[];
  onSelectCustomer: (id: string) => void;
  onOpenProof?: () => void;
}

const pretty = (s: string) => s.toLowerCase().split('_').map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');
const TIER_STYLE: Record<string, string> = {
  CRITICAL: 'bg-rose-600 text-white',
  HIGH: 'bg-orange-500 text-white',
  MEDIUM: 'bg-amber-300 text-stone-900',
  LOW: 'bg-emerald-200 text-emerald-900',
};

export const GameTheoryCockpit: React.FC<GameTheoryCockpitProps> = ({ onSelectCustomer, onOpenProof }) => {
  const competitors = useEngineQuery<CompetitorProfile[]>(fetchCompetitors, []);
  const sim = useEngineQuery<GameTheoreticEquilibrium>(fetchEquilibrium, []);
  const g = sim.data;

  const { vendor, rival, cell, bestResponse } = useMemo(() => {
    const m = g?.payoff_matrix ?? [];
    const vendor = Array.from(new Set(m.map((p) => p.vendor_strategy)));
    const rival = Array.from(new Set(m.map((p) => p.competitor_counter_move)));
    const cell = (v: string, r: string) => m.find((p) => p.vendor_strategy === v && p.competitor_counter_move === r);
    const bestResponse = Object.fromEntries(
      vendor.map((v) => {
        const row = m.filter((p) => p.vendor_strategy === v);
        return [v, row.reduce((a, b) => (b.competitor_payoff_score > a.competitor_payoff_score ? b : a), row[0])?.competitor_counter_move];
      }),
    );
    return { vendor, rival, cell, bestResponse };
  }, [g]);

  const total = g ? Object.values(g.cvi_distribution).reduce((a, b) => a + b, 0) : 0;

  return (
    <div className="space-y-6">
      <div className="p-6 bg-stone-900 text-stone-100 rounded-2xl shadow-lg border border-stone-800">
        <div className="flex items-center gap-2 mb-1">
          <Swords className="w-5 h-5 text-amber-400" />
          <span className="text-xs font-mono uppercase tracking-widest text-amber-400 font-semibold">Competitor response model</span>
        </div>
        <h2 className="text-2xl font-bold font-['Outfit'] !text-stone-50">What happens to renewals when rivals react to our pricing?</h2>
        <p className="text-stone-400 text-sm mt-1 max-w-3xl">
          A 4×4 game between our renewal strategy and a rival's counter-move, scored over the whole sample portfolio. The
          three rivals and every cost and effect are my own guesses, written in <span className="font-mono">gametheory.py</span>.
          The point is the method: plans that ignore a rival's reply can look better than they are.
        </p>
      </div>

      <EngineNotice error={sim.error || competitors.error} loading={sim.loading} onOpenProof={onOpenProof} />

      {g && (
        <>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="md:col-span-2 bg-amber-50 border border-amber-200 rounded-2xl p-5">
              <div className="text-xs font-semibold text-amber-800 uppercase tracking-wider mb-1">{g.nash_equilibrium.equilibrium_type}</div>
              <div className="text-lg font-bold text-stone-900">
                We play {pretty(g.nash_equilibrium.optimal_vendor_strategy)}, rivals answer with {pretty(g.nash_equilibrium.expected_competitor_counter_move)}
              </div>
              <p className="text-sm text-stone-700 mt-1">{g.nash_equilibrium.strategic_rationale}</p>
              {g.sensitivity && <p className="text-sm text-stone-800 mt-3">
                <b>How sure is this?</b> With the main guesses changed by half in {g.sensitivity.scenarios} combinations, the best move was{' '}
                {Object.entries(g.sensitivity.share_pct).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${pretty(k)} ${v}%`).join(', ')}.
              </p>}
              <div className="flex flex-wrap gap-4 mt-3 text-sm font-mono">
                <span>NRR {g.nash_equilibrium.projected_nrr_pct}%</span>
                <span>Churn {g.nash_equilibrium.projected_gross_churn_pct}%</span>
                <span>Lost ACV {usd(g.nash_equilibrium.expected_lost_acv)}</span>
              </div>
            </div>
            <div className="bg-white/90 border border-stone-200 rounded-2xl p-5">
              <div className="text-xs font-semibold text-stone-500 uppercase tracking-wider mb-2">The blind spot</div>
              <div className="text-sm text-stone-700 space-y-1 font-mono">
                <div>We raise prices, rivals hold still: NRR {g.naive_vs_game_theoretic_comparison.naive_static_nrr_pct}%, churn {g.naive_vs_game_theoretic_comparison.naive_assumed_churn_pct}%</div>
                <div>We raise prices, rivals answer with {pretty(g.naive_vs_game_theoretic_comparison.rival_reply)}: NRR {g.naive_vs_game_theoretic_comparison.price_increase_retaliation_nrr_pct}%, churn {g.naive_vs_game_theoretic_comparison.price_increase_retaliation_churn_pct}%</div>
              </div>
              <div className="mt-2 text-2xl font-bold text-rose-700">{usd(g.naive_vs_game_theoretic_comparison.blindspot_revenue_at_risk)}</div>
              <div className="text-xs text-stone-500">of yearly revenue lost to the rival's reply to a price rise. Both rows are in the matrix below.</div>
            </div>
          </div>

          <section className="bg-white/90 rounded-2xl p-6 border border-stone-200/80 shadow-sm">
            <h3 className="text-lg font-bold text-stone-900 mb-1">Payoff matrix</h3>
            <p className="text-xs text-stone-500 mb-4">
              Each cell is projected NRR for that pair of moves across {g.assessed_accounts_count} accounts ({usd(g.total_pipeline_acv)} ACV).
              A dot marks the rival's best reply to each of our strategies. The outlined cell is the answer: where neither side gains by switching alone or, if no such cell exists, the strategy with the best worst case.
            </p>
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-separate border-spacing-1">
                <thead>
                  <tr>
                    <th className="text-left text-stone-500 font-medium p-2">Our move ↓ / Rival →</th>
                    {rival.map((r) => (
                      <th key={r} className="text-stone-600 font-semibold p-2">{pretty(r)}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {vendor.map((v) => (
                    <tr key={v}>
                      <th className="text-left text-stone-700 font-semibold p-2 whitespace-nowrap">{pretty(v)}</th>
                      {rival.map((r) => {
                        const c = cell(v, r);
                        const nash = v === g.nash_equilibrium.optimal_vendor_strategy && r === g.nash_equilibrium.expected_competitor_counter_move;
                        const br = bestResponse[v] === r;
                        return (
                          <td key={r} className={`p-2 rounded-lg text-center font-mono ${nash ? 'ring-2 ring-amber-500 bg-amber-50' : 'bg-stone-50'}`}>
                            <div className="font-bold text-stone-900">{c?.projected_nrr_pct}%{br && <span className="text-rose-600"> ●</span>}</div>
                            <div className="text-[10px] text-stone-500">churn {c?.projected_gross_churn_pct}%</div>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <section className="lg:col-span-2 bg-white/90 rounded-2xl p-6 border border-stone-200/80 shadow-sm">
              <h3 className="text-lg font-bold text-stone-900 flex items-center gap-2 mb-1">
                <Target className="w-5 h-5 text-rose-600" /> Accounts most exposed to poaching
              </h3>
              <p className="text-xs text-stone-500 mb-4">
                Vulnerability (0–100) adds points for a near renewal, low health, low seat use, open critical tickets and contract size.
                Poaching probability is a logistic curve centred on 50. Click a row to see the account's causal breakdown.
              </p>
              <div className="flex h-3 rounded-full overflow-hidden mb-4" aria-label="Vulnerability tiers">
                {(['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'] as const).map((t) => (
                  <div key={t} className={TIER_STYLE[t]} style={{ width: `${((g.cvi_distribution[t] ?? 0) / Math.max(1, total)) * 100}%` }} title={`${t}: ${g.cvi_distribution[t] ?? 0}`} />
                ))}
              </div>
              <div className="flex flex-wrap gap-3 text-[11px] text-stone-600 mb-4">
                {Object.entries(g.cvi_distribution).map(([t, n]) => (
                  <span key={t} className="flex items-center gap-1.5"><span className={`w-2.5 h-2.5 rounded-sm ${TIER_STYLE[t]}`} />{pretty(t)} {n}</span>
                ))}
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="text-left text-stone-500">
                    <tr>
                      <th className="py-2 pr-3 font-medium">Account</th>
                      <th className="py-2 pr-3 font-medium text-right">Vulnerability</th>
                      <th className="py-2 pr-3 font-medium text-right">Poach prob.</th>
                      <th className="py-2 pr-3 font-medium">Likely rival</th>
                      <th className="py-2 font-medium">Suggested defence</th>
                    </tr>
                  </thead>
                  <tbody>
                    {g.high_risk_poaching_targets.map((t) => (
                      <tr key={t.customer_id} onClick={() => onSelectCustomer(t.customer_id)} className="border-t border-stone-100 hover:bg-amber-50/60 cursor-pointer align-top">
                        <td className="py-2 pr-3">
                          <div className="font-semibold text-stone-800">{t.customer_name}</div>
                          <div className="text-stone-500 font-mono">{t.customer_id} · {usd(t.acv)} · {t.days_to_renewal}d</div>
                        </td>
                        <td className="py-2 pr-3 text-right">
                          <span className={`px-1.5 py-0.5 rounded font-mono font-bold ${TIER_STYLE[t.vulnerability_tier]}`}>{t.cvi_score}</span>
                        </td>
                        <td className="py-2 pr-3 text-right font-mono">{(t.poaching_probability * 100).toFixed(1)}%</td>
                        <td className="py-2 pr-3 text-stone-700">{t.primary_threat_competitor}</td>
                        <td className="py-2 text-stone-600">{t.recommended_defense}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <aside className="bg-stone-900 text-stone-100 rounded-2xl p-6 border border-stone-800 space-y-3">
              <h3 className="!text-stone-50 font-bold text-lg font-['Outfit'] flex items-center gap-2"><Crosshair className="w-5 h-5 text-amber-400" /> Modelled rivals</h3>
              {(competitors.data ?? []).map((c) => (
                <div key={c.competitor_id} className="p-3 rounded-xl bg-stone-800/80 border border-stone-700 text-xs">
                  <div className="font-semibold text-sm">{c.name}</div>
                  <div className="text-stone-400">{c.archetype} · targets {c.target_acv_tier}</div>
                  <div className="grid grid-cols-3 gap-2 mt-2 font-mono text-[11px]">
                    <span>aggr. {c.aggressiveness}</span>
                    <span>subsidy {(c.migration_subsidy_pct * 100).toFixed(0)}%</span>
                    <span>effect ×{c.poaching_effectiveness}</span>
                  </div>
                </div>
              ))}
              <p className="text-[11px] text-stone-500 flex gap-1.5"><ShieldAlert className="w-3.5 h-3.5 flex-shrink-0" /> Illustrative parameters, not market data.</p>
            </aside>
          </div>
        </>
      )}
    </div>
  );
};
