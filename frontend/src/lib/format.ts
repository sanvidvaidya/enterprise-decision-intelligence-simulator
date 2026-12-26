export function formatCausalValue(nodeId: string, value: number | undefined): string {
  if (value === undefined || Number.isNaN(value)) return '–';
  switch (nodeId) {
    case 'seat_utilization':
    case 'active_user_decline':
      return `${(value * 100).toFixed(1)}%`;
    case 'feature_adoption':
      return `${value.toFixed(1)}%`;
    case 'contract_acv':
      return `$${Math.round(value).toLocaleString('en-US')}`;
    case 'csat_score':
      return `${value.toFixed(2)} / 5`;
    case 'days_to_renewal':
      return `${Math.round(value)} days`;
    case 'executive_sponsor_engaged':
      return value >= 1 ? 'Engaged' : value <= 0 ? 'None' : 'Partial';
    case 'renewal_risk_score':
      return `${value.toFixed(0)} / 100`;
    case 'critical_tickets':
      return `${value.toFixed(0)}`;
    default:
      return Number.isInteger(value) ? String(value) : value.toFixed(3);
  }
}

export const usd = (v: number) => `$${Math.round(v).toLocaleString('en-US')}`;

export const signed = (v: number, digits = 1) => `${v > 0 ? '+' : ''}${v.toFixed(digits)}`;
