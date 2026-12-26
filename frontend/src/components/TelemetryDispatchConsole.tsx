import React, { useState } from 'react';
import { Radio, Send, RotateCcw, ArrowRight, Database } from 'lucide-react';
import type { Customer, DispatchActionRecord, IngestionResult } from '../types/simulator';
import { ingestTelemetryEvent, dispatchAutomatedAction, fetchDispatchHistory, fetchDispatchChannels, resetEngineData } from '../services/api';
import { useEngineQuery } from '../hooks/useEngine';
import { EngineNotice } from './engine/EngineNotice';

interface TelemetryDispatchConsoleProps {
  customers: Customer[];
  selectedCustomerId?: string;
  onSelectCustomer: (id: string) => void;
  onOpenProof?: () => void;
}

type EventKind = 'ticket' | 'usage' | 'contract';
const EVAL_DATE = '2026-08-28';

const input = 'w-full bg-stone-800 border border-stone-700 text-stone-100 text-sm rounded-lg px-3 py-2 focus:ring-2 focus:ring-amber-500 outline-none';

export const TelemetryDispatchConsole: React.FC<TelemetryDispatchConsoleProps> = ({ customers, selectedCustomerId = 'CUS-020', onSelectCustomer, onOpenProof }) => {
  const [activeCustomer, setActiveCustomer] = useState(selectedCustomerId);
  const channels = useEngineQuery(fetchDispatchChannels, []);
  const history = useEngineQuery<DispatchActionRecord[]>(() => fetchDispatchHistory(), []);

  const [kind, setKind] = useState<EventKind>('ticket');
  const [priority, setPriority] = useState('Critical');
  const [summary, setSummary] = useState('Webhook deliveries timing out during billing run');
  const [activeUsers, setActiveUsers] = useState(14);
  const [seats, setSeats] = useState(50);
  const [adoption, setAdoption] = useState(35);
  const [renewalDate, setRenewalDate] = useState('2026-09-15');
  const [ingest, setIngest] = useState<IngestionResult | null>(null);
  const [ingestError, setIngestError] = useState<string | null>(null);

  const [channel, setChannel] = useState('slack');
  const [actionText, setActionText] = useState('Renewal at risk: critical ticket open past SLA. Book an exec call this week.');
  const [lastDispatch, setLastDispatch] = useState<DispatchActionRecord | null>(null);
  const [dispatchError, setDispatchError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const payloadFor = (): Record<string, unknown> => {
    if (kind === 'ticket') return { customer_id: activeCustomer, priority, ticket_status: 'Open', ticket_category: 'Integration', ticket_summary: summary, opened_at: `${EVAL_DATE}T09:00:00` };
    if (kind === 'usage') return { customer_id: activeCustomer, event_date: EVAL_DATE, active_users: activeUsers, seats_purchased: seats, sessions: activeUsers * 8, feature_adoption_pct: adoption };
    return { customer_id: activeCustomer, renewal_date: renewalDate };
  };

  const sendEvent = async () => {
    setBusy(true);
    setIngestError(null);
    try {
      setIngest(await ingestTelemetryEvent(kind, payloadFor()));
    } catch (e) {
      setIngest(null);
      setIngestError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const sendDispatch = async () => {
    setBusy(true);
    setDispatchError(null);
    try {
      setLastDispatch(await dispatchAutomatedAction({ customer_id: activeCustomer, channel, action_text: actionText }));
      history.reload();
    } catch (e) {
      setDispatchError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const reset = async () => {
    await resetEngineData();
    setIngest(null);
    setLastDispatch(null);
    history.reload();
  };

  return (
    <div className="space-y-6">
      <div className="p-6 bg-stone-900 text-stone-100 rounded-2xl shadow-lg border border-stone-800 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <Radio className="w-5 h-5 text-amber-400" />
            <span className="text-xs font-mono uppercase tracking-widest text-amber-400 font-semibold">Event ingestion & action dispatch</span>
          </div>
          <h2 className="text-2xl font-bold font-['Outfit'] !text-stone-50">Send a new event, watch the score move, draft the follow-up</h2>
          <p className="text-stone-400 text-sm mt-1 max-w-2xl">
            Events are validated and written to a SQLite database that lives in this tab only. The score is recomputed from
            the database straight after. Dispatch builds the exact Slack, webhook or CRM payload but never sends it anywhere.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select
            aria-label="Account"
            value={activeCustomer}
            onChange={(e) => {
              setActiveCustomer(e.target.value);
              onSelectCustomer(e.target.value);
              setIngest(null);
            }}
            className="bg-stone-900 border border-stone-700 text-stone-200 text-sm rounded-lg px-3 py-1.5"
          >
            {customers.map((c) => (
              <option key={c.customer_id} value={c.customer_id}>{c.customer_id} · {c.customer_name}</option>
            ))}
          </select>
          <button onClick={reset} className="flex items-center gap-1.5 text-xs px-3 py-2 rounded-lg bg-stone-800 border border-stone-700 hover:bg-stone-700">
            <RotateCcw className="w-3.5 h-3.5" /> Reset data
          </button>
        </div>
      </div>

      <EngineNotice error={channels.error} loading={channels.loading} onOpenProof={onOpenProof} />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-stone-900 text-stone-100 rounded-2xl p-6 border border-stone-800 space-y-4">
          <h3 className="!text-stone-50 font-bold text-lg font-['Outfit'] flex items-center gap-2"><Database className="w-5 h-5 text-amber-400" /> 1. Ingest an event</h3>
          <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Event type">
            {(['ticket', 'usage', 'contract'] as EventKind[]).map((k) => (
              <button key={k} role="radio" aria-checked={kind === k} onClick={() => setKind(k)} className={`py-2 rounded-lg text-xs font-semibold border ${kind === k ? 'bg-amber-500 text-stone-950 border-amber-400' : 'bg-stone-800 border-stone-700 text-stone-300'}`}>
                {k === 'ticket' ? 'Support ticket' : k === 'usage' ? 'Usage update' : 'Contract change'}
              </button>
            ))}
          </div>
          {kind === 'ticket' && (
            <div className="space-y-3">
              <label className="block text-xs text-stone-400">Priority
                <select value={priority} onChange={(e) => setPriority(e.target.value)} className={`${input} mt-1`}>
                  {['Low', 'Normal', 'High', 'Critical'].map((p) => <option key={p}>{p}</option>)}
                </select>
              </label>
              <label className="block text-xs text-stone-400">Summary
                <input value={summary} onChange={(e) => setSummary(e.target.value)} className={`${input} mt-1`} />
              </label>
            </div>
          )}
          {kind === 'usage' && (
            <div className="grid grid-cols-3 gap-3">
              <label className="text-xs text-stone-400">Active users<input type="number" min={0} value={activeUsers} onChange={(e) => setActiveUsers(+e.target.value)} className={`${input} mt-1`} /></label>
              <label className="text-xs text-stone-400">Seats<input type="number" min={1} value={seats} onChange={(e) => setSeats(+e.target.value)} className={`${input} mt-1`} /></label>
              <label className="text-xs text-stone-400">Adoption %<input type="number" min={0} max={100} value={adoption} onChange={(e) => setAdoption(+e.target.value)} className={`${input} mt-1`} /></label>
            </div>
          )}
          {kind === 'contract' && (
            <label className="block text-xs text-stone-400">New renewal date
              <input type="date" value={renewalDate} onChange={(e) => setRenewalDate(e.target.value)} className={`${input} mt-1`} />
            </label>
          )}
          <p className="text-[11px] text-stone-500">Dated {EVAL_DATE}, the sample dataset's evaluation date, so the score is computed on the same day as every other screen.</p>
          <button onClick={sendEvent} disabled={busy} className="w-full py-3 bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-stone-950 font-bold rounded-xl text-sm">Ingest and rescore</button>
          {ingestError && <p className="text-xs text-rose-300 font-mono" role="alert">{ingestError}</p>}
          {ingest && (
            <div className="p-4 rounded-xl bg-stone-800 border border-stone-700 space-y-2 text-xs">
              <div className="text-stone-300">{ingest.message}</div>
              <div className="flex items-center justify-center gap-3 text-2xl font-mono font-bold">
                <span className="text-stone-300">{ingest.previous_risk_score}</span>
                <ArrowRight className="w-5 h-5 text-stone-500" />
                <span className={ingest.score_delta > 0 ? 'text-rose-400' : ingest.score_delta < 0 ? 'text-emerald-400' : 'text-stone-200'}>{ingest.new_risk_score}</span>
              </div>
              <div className="text-center text-stone-400">{ingest.previous_risk_level} → {ingest.new_risk_level}{ingest.alert_triggered ? ' · alert raised' : ''}</div>
              <div className="font-mono text-[10px] text-stone-500 text-center">event {ingest.event_id}</div>
            </div>
          )}
        </section>

        <section className="bg-white/90 rounded-2xl p-6 border border-stone-200/80 shadow-sm space-y-4">
          <h3 className="font-bold text-lg text-stone-900 flex items-center gap-2"><Send className="w-5 h-5 text-amber-700" /> 2. Draft the follow-up</h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2" role="radiogroup" aria-label="Channel">
            {(channels.data ?? []).map((c) => (
              <button key={c.channel} role="radio" aria-checked={channel === c.channel} title={c.description} onClick={() => setChannel(c.channel)} className={`p-2 rounded-lg text-xs border text-left ${channel === c.channel ? 'border-amber-500 bg-amber-50 text-stone-900' : 'border-stone-200 text-stone-600 hover:bg-stone-50'}`}>
                <div className="font-semibold font-mono">{c.channel}</div>
                <div className="text-[10px] text-stone-500 line-clamp-2">{c.description}</div>
              </button>
            ))}
          </div>
          <label className="block text-xs text-stone-500">Action
            <textarea value={actionText} onChange={(e) => setActionText(e.target.value)} rows={2} className="w-full mt-1 border border-stone-200 rounded-lg px-3 py-2 text-sm text-stone-800" />
          </label>
          <button onClick={sendDispatch} disabled={busy} className="w-full py-3 bg-stone-900 hover:bg-stone-800 disabled:opacity-40 text-white font-bold rounded-xl text-sm">Build payload (simulated send)</button>
          {dispatchError && <p className="text-xs text-rose-700 font-mono" role="alert">{dispatchError}</p>}
          {lastDispatch && (
            <div className="space-y-1">
              <div className="text-xs text-stone-600">
                <span className="font-mono font-semibold">{lastDispatch.status}</span> to <span className="font-mono">{lastDispatch.destination}</span>
              </div>
              <pre className="text-[11px] bg-stone-950 text-emerald-300 p-3 rounded-xl overflow-auto max-h-64">{JSON.stringify(lastDispatch.payload, null, 2)}</pre>
            </div>
          )}
        </section>
      </div>

      <section className="bg-white/90 rounded-2xl p-6 border border-stone-200/80 shadow-sm">
        <h3 className="font-bold text-stone-900 mb-3">Dispatch log (this session)</h3>
        {(history.data ?? []).length === 0 ? (
          <p className="text-sm text-stone-500">Nothing drafted yet. Payloads you build appear here, stored in the in-tab database.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="text-left text-stone-500"><tr><th className="py-2 pr-3 font-medium">When</th><th className="py-2 pr-3 font-medium">Account</th><th className="py-2 pr-3 font-medium">Channel</th><th className="py-2 pr-3 font-medium">Status</th><th className="py-2 font-medium">ID</th></tr></thead>
              <tbody>
                {(history.data ?? []).map((d) => (
                  <tr key={d.dispatch_id} className="border-t border-stone-100">
                    <td className="py-2 pr-3 font-mono">{d.dispatched_at.slice(0, 19).replace('T', ' ')}</td>
                    <td className="py-2 pr-3">{d.customer_id}</td>
                    <td className="py-2 pr-3 font-mono">{d.channel}</td>
                    <td className="py-2 pr-3 font-mono">{d.status}</td>
                    <td className="py-2 font-mono text-stone-500">{d.dispatch_id}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
