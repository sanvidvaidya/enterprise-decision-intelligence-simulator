import React from 'react';
import type { CustomerAssessment } from '../types/simulator';
import { highBand, NO_PLAN, type Plan } from '../lib/scenario';
import { usd } from '../lib/format';

interface PlanPanelProps {
  before: CustomerAssessment[];
  after: CustomerAssessment[];
  plan: Plan;
  onChange: (plan: Plan) => void;
}

/** Three assumptions, applied to every account, and what they do to the scores. */
export const PlanPanel: React.FC<PlanPanelProps> = ({ before, after, plan, onChange }) => {
  const was = highBand(before);
  const now = highBand(after);
  const improved = after.filter((a, i) => a.risk_score < before[i].risk_score).length;

  return (
    <div className="p-5 rounded-2xl bg-[#292524] border border-stone-800 text-stone-200 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-stone-700 pb-4">
        <div>
          <h3 className="font-display text-lg font-bold !text-white">What if we did this for every account?</h3>
          <p className="text-xs text-stone-300 mt-1 max-w-md">
            Each account is scored again with the same rules. This shows the score if the plan works. It does not predict who will renew.
          </p>
        </div>
        <dl className="flex gap-6 text-sm" aria-live="polite">
          <div>
            <dt className="text-xs text-stone-400">High-risk accounts</dt>
            <dd className="font-mono font-bold text-white">{was.count} → {now.count}</dd>
          </div>
          <div>
            <dt className="text-xs text-stone-400">Their yearly contracts</dt>
            <dd className="font-mono font-bold text-white">{usd(was.value)} → {usd(now.value)}</dd>
          </div>
        </dl>
      </div>

      <div className="grid gap-5 md:grid-cols-3 text-sm">
        <label className="space-y-2 block">
          <span className="flex justify-between gap-2"><span>Idle seats brought back into use</span><b className="font-mono">{plan.seatRecoveryPct}%</b></span>
          <input type="range" min={0} max={100} step={5} value={plan.seatRecoveryPct} onChange={(e) => onChange({ ...plan, seatRecoveryPct: Number(e.target.value) })} className="w-full accent-amber-500 cursor-pointer" />
        </label>
        <label className="space-y-2 block">
          <span className="flex justify-between gap-2"><span>Renewal date moved back</span><b className="font-mono">{plan.extensionDays} days</b></span>
          <input type="range" min={0} max={90} step={15} value={plan.extensionDays} onChange={(e) => onChange({ ...plan, extensionDays: Number(e.target.value) })} className="w-full accent-amber-500 cursor-pointer" />
        </label>
        <label className="flex items-center gap-2 cursor-pointer">
          <input type="checkbox" checked={plan.resolveCritical} onChange={(e) => onChange({ ...plan, resolveCritical: e.target.checked })} className="w-4 h-4 accent-amber-500" />
          <span>Every critical support ticket resolved</span>
        </label>
      </div>

      <div className="flex items-center justify-between gap-3 text-xs text-stone-300">
        <span>{improved} of {before.length} scores improve.</span>
        <button onClick={() => onChange(NO_PLAN)} className="px-3 py-1.5 rounded-lg bg-stone-700 hover:bg-stone-600 text-white cursor-pointer">Reset plan</button>
      </div>
    </div>
  );
};
