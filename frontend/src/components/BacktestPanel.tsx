import React, { useMemo, useState } from 'react';
import type { PolicyParameters } from '../types/simulator';
import { backtest, MIN_LOST, type BacktestResult } from '../lib/backtest';
import { download } from '../lib/handoff';
import { usd } from '../lib/format';

const TEMPLATE = `customer_name,annual_contract_value,renewal_date,snapshot_date,seats_purchased,active_users,previous_active_users,critical_tickets,outcome
Example Lost Co,150000,2025-06-30,2025-03-01,100,60,95,1,lost
Example Lost Co,150000,2025-06-30,2025-06-01,100,30,60,2,lost
Example Kept Co,40000,2025-07-31,2025-05-01,50,46,45,0,renewed`;

export const BacktestPanel: React.FC<{ policy: PolicyParameters }> = ({ policy }) => {
  const [text, setText] = useState('');
  const { r, error } = useMemo((): { r: BacktestResult | null; error: string | null } => {
    if (!text.trim()) return { r: null, error: null };
    try { return { r: backtest(text, policy), error: null }; }
    catch (e) { return { r: null, error: e instanceof Error ? e.message : 'This file could not be read.' }; }
  }, [text, policy]);

  return (
    <section id="past-renewals" className="apple-cockpit-card p-6 space-y-4 text-xs text-[#4d4236]">
      <h3 className="text-base font-bold text-[#1f1a16]">How early do these rules warn you?</h3>
      <p>
        Nobody can know that from sample data, so this site makes no claim. Load renewals that already happened, with how each account looked at the time,
        and it measures the answer: how many lost customers were flagged, how many days ahead, and how many alarms were false. The file stays in this browser.
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <input type="file" accept=".csv,.json" aria-label="Past renewals file" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setText(await f.text()); }} />
        <button type="button" className="underline cursor-pointer" onClick={() => download('past_renewals_template.csv', TEMPLATE, 'text/csv')}>Download a template</button>
      </div>
      {error && <p role="alert" className="text-rose-700">{error}</p>}
      {r && r.renewals.length > 0 && (
        <div className="space-y-2">
          <p className="text-sm font-bold text-[#1f1a16]">
            {r.lost === 0 ? 'No lost renewals in this file, so there is nothing to detect.'
              : `${r.lostWarned} of ${r.lost} lost renewals were flagged High beforehand${r.medianWarningDays === null ? '.' : `, typically ${r.medianWarningDays} days ahead.`}`}
          </p>
          <ul className="list-disc pl-5 space-y-1">
            {r.lost > 0 && <li>Those lost contracts were worth {usd(r.lostValue)} a year. {usd(r.lostValueWarned)} of that was flagged in time to act. Whether acting would have kept it is unknown.</li>}
            <li>{r.renewedWarned} of {r.renewed} customers who renewed were also flagged. Some may be false alarms, others may have been rescued.</li>
          </ul>
          {r.lost < MIN_LOST && <p className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-950">Only {r.lost} lost renewal{r.lost === 1 ? '' : 's'}. With fewer than {MIN_LOST}, treat this as an example, not evidence.</p>}
        </div>
      )}
      {r && r.warnings.length > 0 && (
        <ul className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-950">
          {r.warnings.map((w) => <li key={w}>{w}</li>)}
        </ul>
      )}
      {r && r.errors.length > 0 && (
        <ul className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 max-h-32 overflow-y-auto">
          {r.errors.map((e) => <li key={e}>{e}</li>)}
        </ul>
      )}
    </section>
  );
};
