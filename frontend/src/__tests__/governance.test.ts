import { describe, expect, it } from 'vitest';
import { append, approve, checkProposal, createIdentity, decode, encode, firstBroken, firstInvalid, problemWith, propose, rulesIn, type LogEntry } from '../lib/governance';
import { DEFAULT_POLICY } from '../data/simulatorData';

const next = { ...DEFAULT_POLICY, high_risk_threshold: 60 };
const people = () => Promise.all([createIdentity('Asha'), createIdentity('José')]);

describe('two-person approval', () => {
  it('accepts a change signed by two different keys, through a copied code', async () => {
    const [a, b] = await people();
    const p = decode(encode(await propose(a, DEFAULT_POLICY, next, 'Too many alerts – é')));
    const change = decode(encode(await approve(b, p as never)));
    expect(await problemWith(change as never, DEFAULT_POLICY, [])).toBeNull();
  });
  it('refuses self-approval, even under another name', async () => {
    const [a] = await people();
    const p = await propose(a, DEFAULT_POLICY, next, 'x');
    await expect(approve({ ...a, name: 'Someone else' }, p)).rejects.toThrow(/cannot approve/);
  });
  it('refuses rules, names or reasons edited after signing', async () => {
    const [a, b] = await people();
    const p = await propose(a, DEFAULT_POLICY, next, 'x');
    expect(await checkProposal({ ...p, reason: 'y' })).toBe(false);
    const c = await approve(b, p);
    expect(await problemWith({ ...c, proposal: { ...p, to: { ...next, high_risk_threshold: 90 } } }, DEFAULT_POLICY, [])).toMatch(/altered/);
    expect(await problemWith({ ...c, approvedBy: { ...c.approvedBy, name: 'Boss' } }, DEFAULT_POLICY, [])).toMatch(/does not match/);
  });
  it('refuses replays and changes proposed against older rules', async () => {
    const [a, b] = await people();
    const c = await approve(b, await propose(a, DEFAULT_POLICY, next, 'x'));
    expect(await problemWith(c, DEFAULT_POLICY, [c.proposal.id])).toMatch(/already/);
    expect(await problemWith(c, next, [])).toMatch(/changed since/);
  });
  it('refuses rules outside the allowed limits, even with two signatures', async () => {
    const [a, b] = await people();
    for (const bad of [{ high_risk_threshold: -5 }, { medium_risk_threshold: 80 }, { critical_support_points: 1e9 }, { renewal_near_days: 1.5 }]) {
      const c = await approve(b, await propose(a, DEFAULT_POLICY, { ...DEFAULT_POLICY, ...bad }, 'x'));
      expect(await problemWith(c, DEFAULT_POLICY, [])).toMatch(/allowed limits/);
    }
  });
  it('explains a broken code', () => expect(() => decode('nope')).toThrow(/complete approval code/));
});

describe('change log', () => {
  const build = async () => {
    let log: LogEntry[] = [];
    for (const n of [1, 2, 3]) log = await append(log, 'rules', { n });
    return log;
  };
  it('is intact when untouched, including after saving and loading', async () => {
    expect(await firstBroken(JSON.parse(JSON.stringify(await build())))).toBeNull();
  });
  it('loads a log of approved changes and plans, and names a rule change that was never signed', async () => {
    const [a, b] = await people();
    const second = { ...next, critical_support_points: 40 };
    let log = await append([], 'rules', await approve(b, await propose(a, DEFAULT_POLICY, next, 'x')));
    log = await append(log, 'plan', { account: 'Acme', change: 'y' });
    log = await append(log, 'rules', await approve(a, await propose(b, next, second, 'z')));
    log = JSON.parse(JSON.stringify(log));
    expect(await firstInvalid(log)).toBeNull();
    expect(rulesIn(log)).toEqual(second);

    const forged = { proposal: { id: '1', from: second, to: DEFAULT_POLICY, reason: '', proposedBy: { name: 'A', key: { x: '1' }, at: '', sig: '' } }, approvedBy: { name: 'B', key: { x: '2' }, at: '', sig: '' } };
    for (const data of [forged, {}, log[0].data]) {
      const altered = await append(log, 'rules', data);
      expect(await firstBroken(altered)).toBeNull();
      expect(await firstInvalid(altered)).toBe(4);
    }
  });
  it('finds an edited, removed or reordered entry', async () => {
    const log = await build();
    expect(await firstBroken(log.map((e) => (e.seq === 2 ? { ...e, data: { n: 9 } } : e)))).toBe(2);
    expect(await firstBroken([log[0], log[2]])).toBe(2);
    expect(await firstBroken([log[1], log[0], log[2]])).toBe(1);
  });
});
