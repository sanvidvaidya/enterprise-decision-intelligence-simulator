import { describe, expect, it } from 'vitest';
import { backtest } from '../lib/backtest';
import { tasksCsv } from '../lib/handoff';
import { DEFAULT_POLICY } from '../data/simulatorData';

const head = 'customer_name,arr,renewal_date,snapshot_date,seats,active_users,previous_active_users,critical_tickets,outcome\n';
const run = (rows: string) => backtest(head + rows, DEFAULT_POLICY);
const bad = '100,20,90,2', good = '100,95,95,0';

describe('testing the rules on past renewals', () => {
  it('counts the earliest warning before a lost renewal', () => {
    const r = run(`A,150000,2025-06-30,2025-06-01,${bad},lost\nA,150000,2025-06-30,2025-05-01,${bad},lost\nA,150000,2025-06-30,2025-02-01,${good},lost`);
    expect(r).toMatchObject({ lost: 1, lostWarned: 1, medianWarningDays: 60, lostValue: 150000, lostValueWarned: 150000 });
  });
  it('reports misses and false alarms, not just hits', () => {
    const r = run(`Missed,50000,2025-06-30,2025-01-01,${good},churned\nFalse alarm,150000,2025-06-30,2025-06-01,${bad},renewed\nFine,9000,2025-06-30,2025-01-01,${good},renewed`);
    expect(r).toMatchObject({ lost: 1, lostWarned: 0, renewed: 2, renewedWarned: 1, medianWarningDays: null, lostValueWarned: 0 });
  });
  it('says when rows leave out what a rule needs', () => {
    const r = backtest('customer_name,arr,renewal_date,snapshot_date,outcome\nA,150000,2025-06-30,2025-06-01,lost', DEFAULT_POLICY);
    expect(r.warnings).toEqual([
      '1 of 1 rows: no seats or active users given, so usage is not scored.',
      '1 of 1 rows: no critical_tickets given, so support is not scored.',
    ]);
    expect(run(`A,150000,2025-06-30,2025-06-01,${bad},lost`).warnings).toEqual([]);
  });
  it('refuses rows that would let the answer leak in', () => {
    const r = run(`A,1,2025-06-30,2025-06-30,${bad},lost\nB,1,2025-06-30,,${bad},lost\nC,1,2025-06-30,2025-01-01,${bad},maybe\nD,1,2025-06-30,2025-01-01,${good},lost\nD,1,2025-06-30,2025-02-01,${good},renewed`);
    expect(r.errors).toHaveLength(4);
    expect(r.renewals).toHaveLength(1);
  });
});

describe('task file', () => {
  it('escapes quotes and disarms spreadsheet formulas', () => {
    const csv = tasksCsv([{ account: '=HYPERLINK("x")', subject: 'Call, today', due: '2027-01-01', owner: '', notes: 'a "b"' }]);
    expect(csv.split('\r\n')[1]).toBe(`"Call, today","2027-01-01","High","Not Started","'=HYPERLINK(""x"")","","a ""b"""`);
  });
});
