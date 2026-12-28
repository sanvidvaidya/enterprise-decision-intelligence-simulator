import React, { useEffect, useState } from 'react';
import { toast } from 'sonner';
import type { CustomerAssessment, PolicyParameters } from '../types/simulator';
import type { Governance } from '../hooks/useGovernance';
import { approve, checkProposal, decode, encode, fingerprint, propose, sameKey, type ApprovedChange, type Proposal } from '../lib/governance';
import { highBand } from '../lib/scenario';
import { download } from '../lib/handoff';
import { usd } from '../lib/format';

const LABELS: Partial<Record<keyof PolicyParameters, string>> = {
  high_risk_threshold: 'High risk starts at',
  medium_risk_threshold: 'Medium risk starts at',
  usage_decline_high_points: 'Points when usage fell 30% or more',
  critical_support_points: 'Points for an open critical ticket',
  renewal_near_points: 'Points for a near renewal',
};
const diff = (p: Proposal) => (Object.keys(p.to) as Array<keyof PolicyParameters>).filter((k) => p.from[k] !== p.to[k]);
const say = (e: unknown) => toast.error(e instanceof Error ? e.message : 'Something went wrong.');
const btn = 'px-4 py-2 rounded-full bg-orange-600 text-white font-semibold text-xs hover:bg-orange-700 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed';
const quiet = 'px-4 py-2 rounded-full border border-[#d6c8ad] text-[#4d4236] font-semibold text-xs hover:bg-[#ede4d0] cursor-pointer';
const box = 'w-full p-3 rounded-xl border border-[#d6c8ad] bg-white text-xs';

async function copy(text: string, done: string) {
  try { await navigator.clipboard.writeText(text); toast.success(done); } catch { toast.error('Your browser blocked copying. Select the code and copy it.'); }
}

interface Props {
  governance: Governance;
  draft: PolicyParameters;
  scoreWith: (policy: PolicyParameters) => CustomerAssessment[];
}

export const ApprovalPanel: React.FC<Props> = ({ governance, draft, scoreWith }) => {
  const { identity, policy, log, brokenAt } = governance;
  const [name, setName] = useState('');
  const [reason, setReason] = useState('');
  const [outgoing, setOutgoing] = useState<{ code: string; note: string } | null>(null);
  const [incoming, setIncoming] = useState('');
  const [proposal, setProposal] = useState<{ value: Proposal; code: string } | null>(null);
  const [myCode, setMyCode] = useState('');

  useEffect(() => { if (identity) void fingerprint(identity.publicKey).then(setMyCode); }, [identity]);
  const changed = (Object.keys(draft) as Array<keyof PolicyParameters>).some((k) => draft[k] !== policy[k]);

  const handlePropose = async () => {
    if (draft.medium_risk_threshold >= draft.high_risk_threshold) return toast.error('The medium threshold must be lower than the high threshold.');
    try {
      setOutgoing({
        code: encode(await propose(identity!, policy, draft, reason)),
        note: 'Send this to a second person. They open this page in their own browser, paste it below and approve it.',
      });
    } catch (e) { say(e); }
  };

  const handleOpen = async () => {
    try {
      const value = decode(incoming);
      if ('approvedBy' in value) {
        await governance.applyChange(value as ApprovedChange);
        toast.success('Both signatures check out. The new rules are in force.');
        setIncoming(''); setOutgoing(null); setProposal(null);
        return;
      }
      if (!(await checkProposal(value))) throw new Error('This proposal was altered after it was signed.');
      setProposal({ value, code: await fingerprint(value.proposedBy.key) });
    } catch (e) { say(e); }
  };

  const handleApprove = async () => {
    try {
      const change = await approve(identity!, proposal!.value);
      await governance.applyChange(change);
      setOutgoing({ code: encode(change), note: 'Approved and in force in this browser. Send this back so the proposer can apply it too.' });
      setProposal(null); setIncoming('');
    } catch (e) { say(e); }
  };

  const before = proposal && highBand(scoreWith(proposal.value.from));
  const after = proposal && highBand(scoreWith(proposal.value.to));
  const mine = !!(proposal && identity && sameKey(proposal.value.proposedBy.key, identity.publicKey));

  return (
    <div className="space-y-6 text-xs text-[#4d4236]">
      <section className="apple-cockpit-card p-6 space-y-4">
        <h3 className="text-base font-bold text-[#1f1a16]">Two people must agree</h3>
        <p>
          A rule change needs signatures from two different browsers. One proposes, the other approves, and changing anything after signing breaks the signature.
          This proves two separate keys were used. It cannot prove they belong to two different people, so read each other's key code out loud.
        </p>
        {!identity ? (
          <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); if (name.trim()) governance.createKey(name).catch(say); }}>
            <input aria-label="Your name" placeholder="Your name" value={name} onChange={(e) => setName(e.target.value)} className={`${box} sm:w-60`} />
            <button className={btn} disabled={!name.trim()}>Create my signing key</button>
          </form>
        ) : (
          <>
            <p>Signing as <strong>{identity.name}</strong>. Your key code: <code className="font-mono">{myCode}</code></p>
            <div className="flex flex-wrap gap-2">
              <input aria-label="Reason for the change" placeholder="Why should the rules change?" value={reason} onChange={(e) => setReason(e.target.value)} className={`${box} sm:flex-1 sm:w-auto`} />
              <button type="button" className={btn} disabled={!changed || !reason.trim() || brokenAt !== null} onClick={handlePropose}>Propose this change</button>
            </div>
            {!changed && <p className="text-[#786c5c]">Move a slider above to propose something different from the current rules.</p>}
          </>
        )}
        {outgoing && (
          <div className="space-y-2">
            <p className="font-semibold">{outgoing.note}</p>
            <textarea readOnly aria-label="Code to send" value={outgoing.code} rows={3} className={`${box} font-mono`} onFocus={(e) => e.target.select()} />
            <button type="button" className={quiet} onClick={() => copy(outgoing.code, 'Code copied.')}>Copy code</button>
          </div>
        )}
        <div className="space-y-2 border-t border-[#dfd3bc] pt-4">
          <label htmlFor="approval-code" className="font-semibold">Got a code from someone?</label>
          <textarea id="approval-code" value={incoming} onChange={(e) => { setIncoming(e.target.value); setProposal(null); }} rows={3} className={`${box} font-mono`} />
          <button type="button" className={quiet} disabled={!incoming.trim()} onClick={handleOpen}>Open code</button>
        </div>
        {proposal && before && after && (
          <div className="p-4 rounded-2xl border border-orange-200 bg-orange-50 space-y-2">
            <p><strong>{proposal.value.proposedBy.name}</strong> (key {proposal.code}) proposes: {proposal.value.reason}</p>
            <ul className="list-disc pl-5">
              {diff(proposal.value).map((k) => <li key={k}>{LABELS[k] ?? k.replace(/_/g, ' ')}: {proposal.value.from[k]} to {proposal.value.to[k]}</li>)}
            </ul>
            <p>High-risk accounts: {before.count} to {after.count}. Yearly contracts in that group: {usd(before.value)} to {usd(after.value)}.</p>
            {mine ? <p className="font-semibold">You proposed this, so someone else has to approve it.</p>
              : identity ? <button type="button" className={btn} onClick={handleApprove}>Approve as {identity.name}</button>
              : <p className="font-semibold">Create your signing key above to approve it.</p>}
          </div>
        )}
      </section>

      <section className="apple-cockpit-card p-6 space-y-3">
        <h3 className="text-base font-bold text-[#1f1a16]">Change log</h3>
        <p>Each entry carries a SHA-256 hash of itself and the entry before it, so editing an old entry breaks every later one. When the page loads, every hash, both signatures on every rule change and the limits on the rules are checked again. The log is kept in this browser, and one thing cannot be seen from the log alone: that its newest entries were removed, or that it was replaced completely. Download a copy to compare against.</p>
        {brokenAt !== null ? (
          <div role="alert" className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 space-y-2">
            <p className="font-semibold">Entry {brokenAt} does not check out: it was changed after it was written, or it is a rule change without two valid signatures or outside the allowed limits. The default rules are in force.</p>
            <button type="button" className={quiet} onClick={governance.startOver}>Delete this log and start a new one</button>
          </div>
        ) : (
          <p className="font-semibold text-emerald-700">{log.length ? log.length === 1 ? "The one entry checks out." : `All ${log.length} entries check out.` : 'No changes yet.'}</p>
        )}
        <ol className="space-y-2">
          {[...log].reverse().map((e) => {
            const c = e.data as ApprovedChange & { account?: string; change?: string };
            return (
              <li key={e.seq} className="p-3 rounded-xl border border-[#dfd3bc] bg-white">
                <div>{e.seq}. {new Date(e.at).toLocaleString()}: {e.kind === 'rules'
                  ? `rules changed. Proposed by ${c.proposal?.proposedBy?.name}, approved by ${c.approvedBy?.name}. ${c.proposal?.reason ?? ''}`
                  : `plan recorded for ${c.account}: ${c.change}`}</div>
                <code className="block font-mono text-[10px] text-[#786c5c] break-all">{e.hash}</code>
              </li>
            );
          })}
        </ol>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={quiet} onClick={async () => { const bad = await governance.recheck(); if (bad === null) toast.success('Every entry checks out.'); else toast.error(`Entry ${bad} does not check out.`); }}>Check the log now</button>
          {log.length > 0 && <button type="button" className={quiet} onClick={() => download('change-log.json', JSON.stringify(log, null, 2), 'application/json')}>Download the log</button>}
        </div>
      </section>
    </div>
  );
};
