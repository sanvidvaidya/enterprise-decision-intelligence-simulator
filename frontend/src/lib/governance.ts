/**
 * Two-person approval and a tamper-evident change log, with no server.
 *
 * Each browser holds its own ECDSA P-256 signing key. A rule change needs two
 * valid signatures from two different keys. The log is a SHA-256 hash chain:
 * editing, reordering or removing an entry in the middle breaks every hash
 * after it, and every rule change is checked again on load: signatures, order
 * and limits. What this cannot prove: that two keys belong to two people, or
 * that nobody replaced the whole log or removed its newest entries. Comparing
 * the latest hash with a copy kept elsewhere catches the second.
 */
import type { PolicyParameters } from '../types/simulator';
import { DEFAULT_POLICY } from '../data/simulatorData';

export interface Identity { name: string; publicKey: JsonWebKey; privateKey: JsonWebKey }
export interface Signature { name: string; key: JsonWebKey; at: string; sig: string }
export interface Proposal { id: string; from: PolicyParameters; to: PolicyParameters; reason: string; proposedBy: Signature }
export interface ApprovedChange { proposal: Proposal; approvedBy: Signature }
export interface LogEntry { seq: number; at: string; kind: string; data: unknown; prev: string; hash: string }

const EC = { name: 'ECDSA', namedCurve: 'P-256' } as const;
const SIGN = { name: 'ECDSA', hash: 'SHA-256' } as const;
export const GENESIS = '0'.repeat(64);

/** JSON with sorted keys, so the same content always gives the same bytes. */
export function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') {
    const o = value as Record<string, unknown>;
    return `{${Object.keys(o).filter((k) => o[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canonical(o[k])}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

const bytes = (s: string) => new TextEncoder().encode(s);
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
const unhex = (s: string) => new Uint8Array((s.match(/../g) ?? []).map((h) => parseInt(h, 16)));
export const sha256 = async (s: string) => hex(await crypto.subtle.digest('SHA-256', bytes(s)));

/** Only the parts that identify a P-256 key, so extra fields cannot fake a second person. */
const point = (k: JsonWebKey) => ({ kty: k.kty, crv: k.crv, x: k.x, y: k.y });
export const sameKey = (a: JsonWebKey, b: JsonWebKey) => canonical(point(a)) === canonical(point(b));
/** Short code two people can read to each other to check they hold the right key. */
export const fingerprint = async (k: JsonWebKey) => (await sha256(canonical(point(k)))).slice(0, 12).match(/.{4}/g)!.join('-');

export async function createIdentity(name: string): Promise<Identity> {
  const pair = await crypto.subtle.generateKey(EC, true, ['sign', 'verify']);
  return {
    name: name.trim(),
    publicKey: point(await crypto.subtle.exportKey('jwk', pair.publicKey)),
    privateKey: await crypto.subtle.exportKey('jwk', pair.privateKey),
  };
}

async function sign(id: Identity, at: string, content: unknown): Promise<Signature> {
  const key = await crypto.subtle.importKey('jwk', id.privateKey, EC, false, ['sign']);
  const message = bytes(canonical({ name: id.name, at, content }));
  return { name: id.name, key: id.publicKey, at, sig: hex(await crypto.subtle.sign(SIGN, key, message)) };
}

async function verify(s: Signature, content: unknown): Promise<boolean> {
  try {
    const key = await crypto.subtle.importKey('jwk', point(s.key), EC, false, ['verify']);
    return await crypto.subtle.verify(SIGN, key, unhex(s.sig), bytes(canonical({ name: s.name, at: s.at, content })));
  } catch {
    return false;
  }
}

const proposalContent = (p: Omit<Proposal, 'proposedBy'>) => ({ id: p.id, from: p.from, to: p.to, reason: p.reason });

export async function propose(id: Identity, from: PolicyParameters, to: PolicyParameters, reason: string): Promise<Proposal> {
  const body = { id: crypto.randomUUID(), from, to, reason: reason.trim() };
  return { ...body, proposedBy: await sign(id, new Date().toISOString(), { propose: body }) };
}

export const checkProposal = (p: Proposal) => verify(p.proposedBy, { propose: proposalContent(p) });

export async function approve(id: Identity, proposal: Proposal): Promise<ApprovedChange> {
  if (sameKey(id.publicKey, proposal.proposedBy.key)) throw new Error('The person who proposed a change cannot approve it.');
  if (!(await checkProposal(proposal))) throw new Error('This proposal was altered after it was signed.');
  return { proposal, approvedBy: await sign(id, new Date().toISOString(), { approve: proposal }) };
}

/** Same limits as validate_policy in policy.py. */
export function allowedRules(p: PolicyParameters): boolean {
  const keys = Object.keys(DEFAULT_POLICY) as Array<keyof PolicyParameters>;
  const max = (k: string) => (k.includes('acv_threshold') ? 10_000_000 : k === 'renewal_far_days' ? 730 : k.endsWith('_days') ? 365 : /_points$|risk/.test(k) ? 100 : 1);
  const whole = (k: string) => /_points$|_days$|risk/.test(k);
  return Object.keys(p).length === keys.length
    && keys.every((k) => Number.isFinite(p[k]) && p[k] >= 0 && p[k] <= max(k) && (!whole(k) || Number.isInteger(p[k])))
    && p.medium_risk_threshold >= 1
    && p.medium_risk_threshold < p.high_risk_threshold
    && p.usage_decline_moderate_threshold < p.usage_decline_high_threshold
    && p.seat_engagement_low_threshold < p.seat_engagement_medium_threshold
    && p.renewal_near_days < p.renewal_mid_days && p.renewal_mid_days < p.renewal_far_days
    && p.medium_acv_threshold < p.high_acv_threshold;
}

/** Returns why a change must not be applied, or null when both signatures hold. */
export async function problemWith(change: ApprovedChange, current: PolicyParameters, usedIds: string[]): Promise<string | null> {
  const { proposal, approvedBy } = change;
  if (sameKey(proposal.proposedBy.key, approvedBy.key)) return 'Both signatures come from the same key.';
  if (!(await checkProposal(proposal))) return 'The proposal was altered after it was signed.';
  if (!(await verify(approvedBy, { approve: proposal }))) return 'The approval does not match this proposal.';
  if (usedIds.includes(proposal.id)) return 'This change was already applied.';
  if (canonical(proposal.from) !== canonical(current)) return 'The rules have changed since this was proposed. Propose it again.';
  if (!allowedRules(proposal.to)) return 'The proposed rules are outside the allowed limits.';
  return null;
}

/* ---------------- change log ---------------- */

const entryHash = (e: Omit<LogEntry, 'hash'>) => sha256(canonical({ seq: e.seq, at: e.at, kind: e.kind, data: e.data, prev: e.prev }));

export async function append(log: LogEntry[], kind: string, data: unknown, at = new Date().toISOString()): Promise<LogEntry[]> {
  const body = { seq: log.length + 1, at, kind, data, prev: log[log.length - 1]?.hash ?? GENESIS };
  return [...log, { ...body, hash: await entryHash(body) }];
}

/** Sequence number of the first entry that does not check out, or null when the log is intact. */
export async function firstBroken(log: LogEntry[]): Promise<number | null> {
  let prev = GENESIS;
  for (const [i, e] of log.entries()) {
    if (e.seq !== i + 1 || e.prev !== prev || e.hash !== (await entryHash(e))) return i + 1;
    prev = e.hash;
  }
  return null;
}

const changesIn = (log: LogEntry[]) => log.filter((e) => e.kind === 'rules').map((e) => e.data as ApprovedChange);
/** The rules the log leaves in force. */
export const rulesIn = (log: LogEntry[]): PolicyParameters => changesIn(log).at(-1)?.proposal.to ?? DEFAULT_POLICY;
export const problemWithNext = async (log: LogEntry[], change: ApprovedChange) =>
  problemWith(change, rulesIn(log), changesIn(log).map((c) => c.proposal.id));

/** Like firstBroken, and also finds a rule change that would not have been accepted when it was added. */
export async function firstInvalid(log: LogEntry[]): Promise<number | null> {
  const broken = await firstBroken(log);
  if (broken !== null) return broken;
  for (const [i, e] of log.entries()) {
    if (e.kind === 'rules' && (await problemWithNext(log.slice(0, i), e.data as ApprovedChange).catch(() => 'unreadable'))) return i + 1;
  }
  return null;
}

/* ---------------- passing a change between two browsers ---------------- */

export const encode = (value: unknown) =>
  btoa(String.fromCharCode(...bytes(JSON.stringify(value)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export function decode(code: string): Proposal | ApprovedChange {
  try {
    const raw = atob(code.trim().replace(/-/g, '+').replace(/_/g, '/'));
    const value = JSON.parse(new TextDecoder().decode(Uint8Array.from(raw, (c) => c.charCodeAt(0))));
    const p = value.proposal ?? value;
    if (p?.id && p.from && p.to && p.proposedBy?.sig) return value;
  } catch { /* handled below */ }
  throw new Error('This is not a complete approval code. Copy the whole code and try again.');
}
