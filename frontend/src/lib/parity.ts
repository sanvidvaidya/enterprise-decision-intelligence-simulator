// Cross-checks the browser's TypeScript scorer (used by the Cockpit,
// Portfolio and Scenario Lab screens) against the Python engine, account by
// account, on the built-in sample data and the default policy.
import { DEFAULT_POLICY, RAW_CUSTOMERS, RAW_CONTRACTS, RAW_TICKETS, RAW_USAGE } from '../data/simulatorData';
import { evaluateCustomerRisk } from './riskEngine';
import { fetchPythonAssessments } from '../services/api';

export interface ParityRow {
  customer_id: string;
  ts_score: number;
  py_score: number;
  ts_level: string;
  py_level: string;
  factors_match: boolean;
  match: boolean;
}

export interface ParityReport {
  rows: ParityRow[];
  matched: number;
  total: number;
  ms: number;
}

const factorKey = (fs: Array<{ name: string; points: number }>) =>
  fs.map((f) => `${f.name}:${f.points}`).sort().join('|');

export async function runParityCheck(): Promise<ParityReport> {
  const t0 = performance.now();
  const py = await fetchPythonAssessments();
  const pyById = new Map(py.customers.map((a) => [a.customer.customer_id, a]));
  const rows: ParityRow[] = RAW_CUSTOMERS.map((c) => {
    const ts = evaluateCustomerRisk(
      c,
      RAW_CONTRACTS.find((k) => k.customer_id === c.customer_id) ?? null,
      RAW_USAGE.filter((u) => u.customer_id === c.customer_id),
      RAW_TICKETS.filter((t) => t.customer_id === c.customer_id),
      DEFAULT_POLICY,
    );
    const p = pyById.get(c.customer_id);
    const factors_match = !!p && factorKey(ts.factors) === factorKey(p.factors);
    const row = {
      customer_id: c.customer_id,
      ts_score: ts.risk_score,
      py_score: p?.risk_score ?? NaN,
      ts_level: ts.risk_level,
      py_level: p?.risk_level ?? '–',
      factors_match,
      match: false,
    };
    row.match = !!p && row.ts_score === row.py_score && row.ts_level === row.py_level && factors_match;
    return row;
  });
  return { rows, matched: rows.filter((r) => r.match).length, total: rows.length, ms: Math.round(performance.now() - t0) };
}
