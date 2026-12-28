// Boots the exact engine bundle the website serves (public/engine/engine.zip)
// in Pyodide under Node and checks that:
//  1. the TypeScript scorer and the Python engine agree on every sample account;
//  2. the advanced endpoints the UI calls answer with the shapes it renders.
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { createRequire } from 'node:module';
import { loadPyodide } from 'pyodide';
import { DEFAULT_POLICY, RAW_CUSTOMERS, RAW_CONTRACTS, RAW_TICKETS, RAW_USAGE } from '../data/simulatorData';
import { evaluateCustomerRisk } from '../lib/riskEngine';

let call: (method: string, path: string, query?: object, body?: object) => { status: number; body: any };

beforeAll(async () => {
  const indexURL = dirname(createRequire(import.meta.url).resolve('pyodide/package.json')) + '/';
  const py = await loadPyodide({ indexURL });
  const zip = new Uint8Array(readFileSync(resolve(__dirname, '../../public/engine/engine.zip')));
  py.unpackArchive(zip, 'zip', { extractDir: '/eds' });
  py.runPython('import sys; sys.path.insert(0, "/eds/src"); import decision_intelligence.api as _api');
  const api = py.globals.get('_api');
  call = (m, p, q = {}, b = {}) => JSON.parse(api.handle_json(m, p, JSON.stringify(q), JSON.stringify(b)));
}, 120_000);

describe('in-browser Python engine', () => {
  it('scores every sample account exactly like the TypeScript engine', () => {
    const res = call('GET', '/api/customers');
    expect(res.status).toBe(200);
    const py = new Map<string, any>(res.body.customers.map((a: any) => [a.customer.customer_id, a]));
    expect(py.size).toBe(RAW_CUSTOMERS.length);
    for (const c of RAW_CUSTOMERS) {
      const ts = evaluateCustomerRisk(
        c,
        RAW_CONTRACTS.find((k) => k.customer_id === c.customer_id) ?? null,
        RAW_USAGE.filter((u) => u.customer_id === c.customer_id),
        RAW_TICKETS.filter((t) => t.customer_id === c.customer_id),
        DEFAULT_POLICY,
      );
      const p = py.get(c.customer_id);
      expect([c.customer_id, ts.risk_score, ts.risk_level]).toEqual([c.customer_id, p.risk_score, p.risk_level]);
      const key = (fs: any[]) => fs.map((f) => `${f.name}:${f.points}`).sort();
      expect(key(ts.factors)).toEqual(key(p.factors));
    }
  });

  it('causal analysis attributions add up to the score of every account', () => {
    for (const { customer_id } of RAW_CUSTOMERS) {
      const { status, body } = call('GET', '/api/causal/customer', { id: customer_id });
      expect(status).toBe(200);
      const total = body.root_cause_attributions.reduce((s: number, r: any) => s + r.causal_points, 0);
      expect([customer_id, Math.min(100, total)]).toEqual([customer_id, body.baseline_state.renewal_risk_score]);
      expect(body.causal_graph.topological_order.at(-1)).toBe('renewal_risk_score');
    }
  });

  it('a counterfactual leaves facts it did not touch unchanged', () => {
    const { body } = call('POST', '/api/causal/counterfactual', {}, { customer_id: 'CUS-020', interventions: { critical_tickets: 0 } });
    expect(body.deltas.contract_acv).toBe(0);
    expect(body.deltas.days_to_renewal).toBe(0);
    expect(body.counterfactual.renewal_risk_score).toBeLessThan(body.observed.renewal_risk_score);
  });

  it('replay checkpoints never come from after the evaluation date', () => {
    const { body } = call('GET', '/api/replay/customer', { id: 'CUS-020' });
    for (const c of body.checkpoints) expect(c.checkpoint_date <= '2026-08-28').toBe(true);
    const branch = call('POST', '/api/replay/branch', {}, { customer_id: 'CUS-020', branch_date: body.checkpoints[2].checkpoint_date, intervention_type: 'comprehensive_playbook' });
    expect(branch.status).toBe(200);
    expect(branch.body.trajectory_comparison.length).toBeGreaterThan(0);
  });

  it('rejects an unknown replay intervention instead of silently doing nothing', () => {
    const res = call('POST', '/api/replay/branch', {}, { customer_id: 'CUS-020', branch_date: '2026-05-01', intervention_type: 'magic' });
    expect(res.status).toBe(400);
  });

  it('the reported equilibrium is a mutual best response in the payoff matrix', () => {
    const { body } = call('POST', '/api/gametheory/simulate');
    const m = body.payoff_matrix as any[];
    const { optimal_vendor_strategy: v, expected_competitor_counter_move: r, equilibrium_type } = body.nash_equilibrium;
    const row = m.filter((p) => p.vendor_strategy === v);
    const col = m.filter((p) => p.competitor_counter_move === r);
    const cell = m.find((p) => p.vendor_strategy === v && p.competitor_counter_move === r);
    expect(cell.competitor_payoff_score).toBe(Math.max(...row.map((p) => p.competitor_payoff_score)));
    if (equilibrium_type.startsWith('Pure')) expect(cell.vendor_payoff_score).toBe(Math.max(...col.map((p) => p.vendor_payoff_score)));
  });

  it('ingests an event, rescores it, and only simulates dispatch', () => {
    const ing = call('POST', '/api/events/ingest', {}, { event_type: 'ticket', payload: { customer_id: 'CUS-001', priority: 'Critical', ticket_status: 'Open', ticket_summary: 'test' } });
    expect(ing.status).toBe(200);
    expect(ing.body.new_risk_score).toBeGreaterThanOrEqual(ing.body.previous_risk_score);
    const d = call('POST', '/api/dispatch/action', {}, { customer_id: 'CUS-001', channel: 'slack', simulate: true });
    expect(d.body.status).toBe('SIMULATED');
  });
});
