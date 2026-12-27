// Applies one plan to every account and re-scores each with the same rules the
// rest of the site uses. Nothing here predicts who will renew: it only shows
// what the score would say if the plan's assumptions came true.
import type { CustomerAssessment, PolicyParameters, SupportTicket, UsageEvent } from '../types/simulator';
import { evaluateCustomerRisk, REFERENCE_DATE } from './riskEngine';

export interface Plan {
  /** Percent of currently idle paid seats that become active, 0 to 100. */
  seatRecoveryPct: number;
  resolveCritical: boolean;
  extensionDays: number;
}

export const NO_PLAN: Plan = { seatRecoveryPct: 0, resolveCritical: false, extensionDays: 0 };

export const latestUsageOf = (usage: UsageEvent[], customerId: string): UsageEvent | undefined =>
  usage
    .filter((u) => u.customer_id === customerId)
    .reduce<UsageEvent | undefined>((best, u) => (!best || u.event_date > best.event_date ? u : best), undefined);

export function applyPlan(
  assessments: CustomerAssessment[],
  usage: UsageEvent[],
  tickets: SupportTicket[],
  policy: PolicyParameters,
  plan: Plan,
  asOf: Date = REFERENCE_DATE,
): CustomerAssessment[] {
  return assessments.map((a) => {
    const id = a.customer.customer_id;
    const latest = latestUsageOf(usage, id);
    const idle = latest ? Math.max(0, latest.seats_purchased - latest.active_users) : 0;
    return evaluateCustomerRisk(
      a.customer,
      a.contract,
      usage.filter((u) => u.customer_id === id),
      tickets.filter((t) => t.customer_id === id),
      policy,
      {
        latestActiveUsers: latest ? latest.active_users + Math.round((idle * plan.seatRecoveryPct) / 100) : undefined,
        resolveCritical: plan.resolveCritical,
        renewalExtensionDays: plan.extensionDays,
      },
      asOf,
    );
  });
}

export const contractValue = (a: CustomerAssessment): number => a.contract?.annual_contract_value ?? 0;

export function highBand(assessments: CustomerAssessment[]): { count: number; value: number } {
  const high = assessments.filter((a) => a.risk_level === 'High');
  return { count: high.length, value: high.reduce((s, a) => s + contractValue(a), 0) };
}
