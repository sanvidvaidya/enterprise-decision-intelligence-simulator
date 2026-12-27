export interface Customer {
  customer_id: string;
  customer_name: string;
  industry: string;
  segment: 'Enterprise' | 'Mid-Market' | 'SMB' | 'Unspecified';
  /** null when an upload did not include it. */
  employee_count: number | null;
  region: string;
  account_manager_id: string;
  customer_status: string;
  created_at: string;
}

export interface Contract {
  contract_id: string;
  customer_id: string;
  contract_start_date: string;
  contract_end_date: string;
  annual_contract_value: number;
  renewal_date: string;
  contract_status: string;
}

export interface AccountManager {
  account_manager_id: string;
  full_name: string;
  email: string;
  region: string;
  active: number;
}

export interface SupportTicket {
  ticket_id: string;
  customer_id: string;
  category: string;
  priority: 'Critical' | 'High' | 'Medium' | 'Low';
  ticket_status: 'Open' | 'In Progress' | 'Resolved' | 'Closed';
  opened_at: string;
  resolved_at: string | null;
}

export interface UsageEvent {
  usage_event_id: string;
  customer_id: string;
  event_date: string;
  active_users: number;
  seats_purchased: number;
}

export interface RiskFactor {
  name: string;
  points: number;
  explanation: string;
  evidence_record_ids: string[];
  recommended_action: string;
}

export interface CustomerAssessment {
  customer: Customer & { account_manager_name?: string; account_manager_email?: string };
  contract: Contract | null;
  risk_score: number;
  risk_level: 'High' | 'Medium' | 'Low';
  factors: RiskFactor[];
  recommended_actions: string[];
}

export interface PolicyParameters {
  medium_risk_threshold: number;
  high_risk_threshold: number;
  usage_decline_moderate_threshold: number;
  usage_decline_moderate_points: number;
  usage_decline_high_threshold: number;
  usage_decline_high_points: number;
  seat_engagement_low_threshold: number;
  seat_engagement_low_points: number;
  seat_engagement_medium_threshold: number;
  seat_engagement_medium_points: number;
  critical_support_points: number;
  renewal_near_days: number;
  renewal_near_points: number;
  renewal_mid_days: number;
  renewal_mid_points: number;
  renewal_far_days: number;
  renewal_far_points: number;
  high_acv_threshold: number;
  high_acv_points: number;
  medium_acv_threshold: number;
  medium_acv_points: number;
}

export type SimulatorTab = 'LANDING' | 'COCKPIT' | 'PORTFOLIO' | 'SCENARIO_LAB' | 'CAUSAL_GRAPH' | 'TIME_TRAVEL' | 'GAME_THEORY' | 'DISPATCH_STREAM' | 'GOVERNANCE';

// Advanced engine types. These mirror the JSON produced by the Python
// package (src/decision_intelligence) field for field. Nothing here is
// filled in by the browser.

export interface CausalNode {
  node_id: string;
  name: string;
  category: string;
  description: string;
  min_value: number;
  max_value: number;
  baseline_default: number;
  is_intervention_target: boolean;
}

export interface CausalEdge {
  source: string;
  target: string;
  direct_weight: number;
  mechanism: string;
  latency_days: number;
  /** linear: weight is the model's coefficient. threshold: weight is the most points the rule can add. */
  form: 'linear' | 'threshold';
}

export interface CausalGraphData {
  nodes: CausalNode[];
  edges: CausalEdge[];
  topological_order: string[];
}

export type CausalState = Record<string, number>;

export interface RootCauseAttribution {
  node_id: string;
  node_name: string;
  observed_value: number;
  healthy_baseline: number;
  causal_points: number;
  percentage_of_risk: number;
  explanation: string;
}

export interface InterventionEvaluation {
  playbook_name: string;
  action: string;
  description: string;
  interventions: CausalState;
  baseline_score: number;
  simulated_score: number;
  score_reduction: number;
  relative_reduction_pct: number;
  direct_effect: number;
  indirect_effect: number;
  mediators: string[];
  mechanism_summary: string;
}

export interface CustomerCausalAnalysis {
  customer_id: string;
  as_of: string;
  baseline_state: CausalState;
  root_cause_attributions: RootCauseAttribution[];
  intervention_evaluations: InterventionEvaluation[];
  causal_graph: CausalGraphData;
}

export interface CounterfactualResult {
  observed: CausalState;
  counterfactual: CausalState;
  deltas: CausalState;
  abduced_noise: CausalState;
  score_reduction: number;
  relative_reduction_pct: number;
}

export interface ReplayCheckpoint {
  checkpoint_date: string;
  active_users: number;
  seats_purchased: number;
  active_user_decline_pct: number;
  seat_utilization: number;
  open_tickets_count: number;
  critical_tickets_count: number;
  days_to_renewal: number;
  risk_score: number;
  risk_level: 'Low' | 'Medium' | 'High';
  active_factors: string[];
  is_counterfactual: boolean;
}

export interface ReplayEvent {
  event_id: string;
  event_date: string;
  event_type: string;
  title: string;
  detail: string;
  source_system: string;
  is_counterfactual: boolean;
}

export interface CustomerReplay {
  customer_id: string;
  checkpoints: ReplayCheckpoint[];
  events: ReplayEvent[];
}

export type ReplayInterventionType =
  | 'resolve_critical_tickets'
  | 'seat_enablement_sprint'
  | 'contract_extension'
  | 'comprehensive_playbook';

export interface TrajectoryPoint {
  checkpoint_date: string;
  factual_score: number;
  factual_level: string;
  factual_active_users: number;
  factual_critical_tickets: number;
  counterfactual_score: number;
  counterfactual_level: string;
  counterfactual_active_users: number;
  counterfactual_critical_tickets: number;
  score_delta: number;
}

export interface CounterfactualBranch {
  customer_id: string;
  branch_date: string;
  intervention_type: ReplayInterventionType;
  intervention_params: Record<string, number>;
  trajectory_comparison: TrajectoryPoint[];
  latest_factual: ReplayCheckpoint;
  latest_counterfactual: ReplayCheckpoint;
  impact_summary: {
    score_reduction: number;
    initial_score: number;
    counterfactual_score: number;
    high_risk_checkpoints_avoided: number;
    protected_acv: number;
    contract_acv: number;
  };
  event_stream: ReplayEvent[];
}

export interface CompetitorProfile {
  competitor_id: string;
  name: string;
  archetype: string;
  aggressiveness: number;
  migration_subsidy_pct: number;
  target_acv_tier: string;
  poaching_effectiveness: number;
}

export interface VulnerabilityAssessment {
  customer_id: string;
  customer_name: string;
  acv: number;
  segment?: string;
  health_score?: number;
  days_to_renewal: number;
  open_critical_tickets: number;
  seat_utilization?: number;
  cvi_score: number;
  vulnerability_tier: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
  primary_threat_competitor: string;
  poaching_probability: number;
  recommended_defense: string;
}

export interface StrategyPayoff {
  vendor_strategy: string;
  competitor_counter_move: string;
  projected_nrr_pct: number;
  projected_gross_churn_pct: number;
  retained_acv: number;
  lost_acv_to_competitors: number;
  vendor_payoff_score: number;
  competitor_payoff_score: number;
}

export interface GameTheoreticEquilibrium {
  as_of_date: string;
  assessed_accounts_count: number;
  total_pipeline_acv: number;
  cvi_distribution: Record<string, number>;
  payoff_matrix: StrategyPayoff[];
  nash_equilibrium: {
    equilibrium_type: string;
    optimal_vendor_strategy: string;
    expected_competitor_counter_move: string;
    projected_nrr_pct: number;
    projected_gross_churn_pct: number;
    expected_lost_acv: number;
    strategic_rationale: string;
  };
  naive_vs_game_theoretic_comparison: {
    naive_static_nrr_pct: number;
    naive_assumed_churn_pct: number;
    price_increase_retaliation_churn_pct: number;
    game_theoretic_equilibrium_nrr_pct: number;
    game_theoretic_equilibrium_churn_pct: number;
    unmodeled_competitor_churn_gap_pct: number;
    blindspot_revenue_at_risk: number;
    critical_insight: string;
  };
  high_risk_poaching_targets: VulnerabilityAssessment[];
  sensitivity: { scenarios: number; share_pct: Record<string, number> };
}

export interface DispatchChannel {
  channel: string;
  description: string;
  required_fields: string[];
  optional_fields: string[];
}

export interface DispatchActionRecord {
  dispatch_id: string;
  customer_id: string;
  action_id: string | null;
  channel: string;
  destination: string;
  status: string;
  response_code: number | null;
  error_message: string | null;
  payload: Record<string, any>;
  dispatched_at: string;
}

export interface IngestionResult {
  success: boolean;
  event_type: string;
  event_id: string;
  customer_id: string;
  message: string;
  previous_risk_score: number;
  new_risk_score: number;
  previous_risk_level: string;
  new_risk_level: string;
  score_delta: number;
  top_causal_drivers: Array<{ driver: string; value: number }>;
  alert_triggered: boolean;
  details: Record<string, unknown>;
}
