import { describe, expect, it } from 'vitest';
import { buildDataset, parseAccounts, parseAmount, parseDate } from '../lib/importAccounts';
import { applyPlan, byCustomer, highBand, latestUsageOf, NO_PLAN } from '../lib/scenario';
import { evaluateCustomerRisk } from '../lib/riskEngine';
import { DEFAULT_POLICY, RAW_CONTRACTS, RAW_CUSTOMERS, RAW_TICKETS, RAW_USAGE } from '../data/simulatorData';

const today = new Date('2026-12-27T00:00:00Z');
const load = (text: string) => buildDataset(parseAccounts(text), today);
const sample = RAW_CUSTOMERS.map((c) =>
  evaluateCustomerRisk(c, RAW_CONTRACTS.find((k) => k.customer_id === c.customer_id)!, RAW_USAGE.filter((u) => u.customer_id === c.customer_id), RAW_TICKETS.filter((t) => t.customer_id === c.customer_id), DEFAULT_POLICY));

describe('importing accounts', () => {
  it('reads money written the way people write it', () => {
    expect(['$85,000', '85000.50', '85k', '1.2m'].map(parseAmount)).toEqual([85000, 85000.5, 85000, 1_200_000]);
    expect(['€5000', 'lots', '-5', '1,2'].map(parseAmount)).toEqual([null, null, null, null]);
  });
  it('rejects impossible and ambiguous dates', () => {
    expect(['2027-01-05', '1/25/2027', '25/1/2027'].map(parseDate)).toEqual(['2027-01-05', '2027-01-25', '2027-01-25']);
    expect(['2027-02-30', '03/04/2027', 'soon'].map(parseDate)).toEqual([null, null, null]);
  });
  it('keeps the uploaded manager and invents nothing', () => {
    const { dataset, errors, warnings } = load('Customer Name,ARR,Renewal Date,Account Manager\n"Acme, ""West""","$85,000",2027-03-01,Jane Smith\nBeta,100,2027-03-01,');
    expect(errors).toEqual([]);
    expect(dataset.customers.map((c) => c.customer_name)).toEqual(['Acme, "West"', 'Beta']);
    expect(dataset.accountManagers.map((m) => m.full_name)).toEqual(['Jane Smith']);
    expect(dataset.customers[1]).toMatchObject({ account_manager_id: '', employee_count: null });
    expect([dataset.usage, dataset.tickets]).toEqual([[], []]);
    expect(warnings).toHaveLength(2);
  });
  it('skips unusable rows and says why', () => {
    const { dataset, errors } = load('customer_name,arr,renewal_date\nA,lots,2027-01-01\nB,5,\nC,5,2027-01-01');
    expect(dataset.customers.map((c) => c.customer_name)).toEqual(['C']);
    expect(errors).toHaveLength(2);
    expect(errors[0]).toContain('"lots"');
  });
  it('detects a usage drop from the uploaded previous month, scored as of today', () => {
    const { dataset: d } = load('customer_name,arr,renewal_date,seats,active_users,previous_active_users\nA,5,2026-12-01,100,50,100');
    const names = evaluateCustomerRisk(d.customers[0], d.contracts[0], d.usage, d.tickets, DEFAULT_POLICY, undefined, today).factors.map((f) => f.explanation).join(' ');
    expect(names).toContain('declined 50%');
    expect(names).toContain('passed 26 day(s) ago');
  });
  it('refuses an amount or row it cannot read safely, and says why', () => {
    expect(['85.000', '$1.234', '1.234m'].map(parseAmount)).toEqual([null, null, 1_234_000]);
    const { dataset, errors } = load('name,renewal_date,arr\nComma,2027-03-01,$85,000\nDots,2027-03-01,85.000\nQuoted,2027-03-01,"$85,000",\nPlain,2027-03-01,85000.50');
    expect(dataset.contracts.map((c) => c.annual_contract_value)).toEqual([85000, 85000.5]);
    expect(errors).toHaveLength(2);
    expect(errors[0]).toMatch(/Row 1 \(Comma\): more values than column headings/);
    expect(errors[1]).toMatch(/Row 2 \(Dots\): contract value "85.000"/);
  });
  it('refuses other currencies instead of reading them as dollars', () => {
    const { dataset, errors } = load('name,arr,currency,renewal_date\nA,5,EUR,2027-03-01\nB,5,usd,2027-03-01\nC,5,,2027-03-01');
    expect(dataset.customers.map((c) => c.customer_name)).toEqual(['B', 'C']);
    expect(errors).toEqual(['Row 1 (A): currency is "EUR", but only US dollars can be scored.']);
  });
  it('keeps rows that share a name but warns about them', () => {
    const { dataset, warnings } = load('name,arr,renewal_date\nAcme,5,2027-03-01\nacme,5,2027-03-01\nB,5,2027-03-01');
    expect(dataset.customers).toHaveLength(3);
    expect(warnings[0]).toMatch(/^2 accounts: the same name/);
  });
  it('reports unclosed quotes', () => expect(() => parseAccounts('a,b\n"x,1')).toThrow(/quoted/));
});

describe('plans', () => {
  const run = (plan = NO_PLAN) => applyPlan(sample, RAW_USAGE, RAW_TICKETS, DEFAULT_POLICY, plan);
  it('changes nothing when nothing is changed', () => {
    expect(run().map((a) => a.risk_score)).toEqual(sample.map((a) => a.risk_score));
  });
  it('can never move more contract value than was at high risk', () => {
    const was = highBand(sample);
    const now = highBand(run({ seatRecoveryPct: 100, resolveCritical: true, extensionDays: 90 }));
    expect(was.count).toBeGreaterThan(0);
    expect(now.value).toBeLessThanOrEqual(was.value);
  });
  it('reads each usage and ticket row a fixed number of times, however many accounts there are', () => {
    let reads = 0;
    const counted = <T extends { customer_id: string }>(rows: T[]) =>
      rows.map((r) => Object.defineProperty({ ...r }, 'customer_id', { get: () => { reads++; return r.customer_id; } }) as T);
    const plan = { seatRecoveryPct: 50, resolveCritical: false, extensionDays: 0 };
    const usage = counted(RAW_USAGE), tickets = counted(RAW_TICKETS);
    expect(applyPlan(sample, usage, tickets, DEFAULT_POLICY, plan)).toEqual(applyPlan(sample, RAW_USAGE, RAW_TICKETS, DEFAULT_POLICY, plan));
    expect(reads).toBeLessThanOrEqual(3 * (usage.length + tickets.length));
    expect([...byCustomer(RAW_USAGE).values()].flat()).toHaveLength(RAW_USAGE.length);
  });
  it('starts from the most recent month', () => {
    expect(latestUsageOf(RAW_USAGE, 'CUS-010')!.event_date).toBe('2026-08-01');
  });
});
