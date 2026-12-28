/**
 * Measures the scoring rules against renewals that already happened.
 * Each row is one account as it looked on one date, plus how its renewal
 * ended. Only what was known on that date is scored, so the result shows how
 * early the rules would have raised a High alert, and how often wrongly.
 */
import type { PolicyParameters } from '../types/simulator';
import { buildDataset, parseAccounts, parseDate } from './importAccounts';
import { evaluateCustomerRisk } from './riskEngine';

export interface PastRenewal { name: string; renewal: string; value: number; lost: boolean; warnedDaysBefore: number | null }
export interface BacktestResult {
  renewals: PastRenewal[];
  errors: string[];
  /** What the rows left out, so a rule that never ran is not mistaken for a rule that found nothing. */
  warnings: string[];
  lost: number;
  lostWarned: number;
  renewed: number;
  renewedWarned: number;
  /** Middle value of the days between the first High alert and the lost renewal. */
  medianWarningDays: number | null;
  lostValue: number;
  lostValueWarned: number;
}

/** Fewer lost renewals than this says little, so the screen says so. */
export const MIN_LOST = 20;

const LOST = /^(lost|churned|churn|cancelled|canceled|not renewed)$/i;
const KEPT = /^(renewed|retained|won|kept)$/i;
const field = (row: Record<string, unknown>, key: string) => {
  const hit = Object.keys(row).find((k) => k.trim().toLowerCase().replace(/[\s-]+/g, '_') === key);
  return hit ? String(row[hit] ?? '').trim() : '';
};

export function backtest(text: string, policy: PolicyParameters): BacktestResult {
  const errors: string[] = [];
  const gaps = new Map<string, number>();
  let scored = 0;
  const found = new Map<string, PastRenewal & { seen: string }>();

  parseAccounts(text).forEach((row, i) => {
    const fail = (why: string) => { errors.push(`Row ${i + 1}: ${why}`); };
    const seen = parseDate(field(row, 'snapshot_date'));
    const outcome = field(row, 'outcome');
    if (!seen) return fail('snapshot_date is missing or unclear, use YYYY-MM-DD.');
    if (!LOST.test(outcome) && !KEPT.test(outcome)) return fail(`outcome "${outcome}" must be renewed or lost.`);
    const asOf = new Date(`${seen}T00:00:00Z`);
    const { dataset: d, errors: bad, warnings } = buildDataset([row], asOf);
    if (bad.length) return fail(bad[0].replace(/^Row 1(?: \(.*?\))?: /, ''));
    const [customer] = d.customers;
    const [contract] = d.contracts;
    const renewal = contract.renewal_date;
    const days = Math.round((Date.parse(renewal) - Date.parse(seen)) / 86_400_000);
    if (days <= 0) return fail('snapshot_date must be before the renewal date, or the outcome was already known.');

    const key = `${customer.customer_name.toLowerCase()}|${renewal}`;
    const lost = LOST.test(outcome);
    const prior = found.get(key);
    if (prior && prior.lost !== lost) return fail(`${customer.customer_name} has two different outcomes for ${renewal}.`);
    scored++;
    for (const w of warnings.map((text) => text.replace(/^1 account: /, ''))) gaps.set(w, (gaps.get(w) ?? 0) + 1);
    const high = evaluateCustomerRisk(customer, contract, d.usage, d.tickets, policy, undefined, asOf).risk_level === 'High';
    const newest = !prior || seen > prior.seen;
    found.set(key, {
      name: customer.customer_name, renewal, lost,
      warnedDaysBefore: high ? Math.max(days, prior?.warnedDaysBefore ?? 0) : prior?.warnedDaysBefore ?? null,
      value: newest ? contract.annual_contract_value : prior.value,
      seen: newest ? seen : prior.seen,
    });
  });

  const renewals: PastRenewal[] = [...found.values()];
  const lost = renewals.filter((r) => r.lost);
  const caught = lost.filter((r) => r.warnedDaysBefore !== null);
  const kept = renewals.filter((r) => !r.lost);
  const lead = caught.map((r) => r.warnedDaysBefore!).sort((a, b) => a - b);
  const mid = lead.length >> 1;
  const sum = (list: PastRenewal[]) => list.reduce((s, r) => s + r.value, 0);
  return {
    renewals, errors,
    warnings: [...gaps].map(([text, n]) => `${n} of ${scored} rows: ${text}`),
    lost: lost.length, lostWarned: caught.length,
    renewed: kept.length, renewedWarned: kept.filter((r) => r.warnedDaysBefore !== null).length,
    medianWarningDays: lead.length ? (lead.length % 2 ? lead[mid] : Math.round((lead[mid - 1] + lead[mid]) / 2)) : null,
    lostValue: sum(lost), lostValueWarned: sum(caught),
  };
}
