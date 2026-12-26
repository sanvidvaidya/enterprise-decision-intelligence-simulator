// Every function here calls the real Python engine running in this browser
// tab (see src/engine). There are no canned fallbacks: if the engine fails to
// load, callers get an error and the screen says so.
import { engine } from '../engine/client';
import type {
  CausalGraphData,
  CustomerCausalAnalysis,
  CounterfactualResult,
  CustomerReplay,
  CounterfactualBranch,
  ReplayInterventionType,
  CompetitorProfile,
  VulnerabilityAssessment,
  GameTheoreticEquilibrium,
  DispatchActionRecord,
  DispatchChannel,
  IngestionResult,
} from '../types/simulator';

export interface EngineHealth {
  status: string;
  system: string;
  database: string;
  customers_count: number;
  contracts_count: number;
  engine: string;
  as_of: string;
}

export interface PythonAssessment {
  customer: { customer_id: string; customer_name: string };
  risk_score: number;
  risk_level: string;
  factors: Array<{ name: string; points: number; explanation: string; evidence_record_ids: string[] }>;
}

export const fetchHealth = () => engine.get<EngineHealth>('/api/health');

export const fetchPythonAssessments = () =>
  engine.get<{ as_of: string; total: number; customers: PythonAssessment[] }>('/api/customers');

export const fetchCausalGraph = () => engine.get<CausalGraphData>('/api/causal/graph');

export const fetchCustomerCausal = (customerId: string) =>
  engine.get<CustomerCausalAnalysis>('/api/causal/customer', { id: customerId });

export const runCausalCounterfactual = (customerId: string, interventions: Record<string, number>) =>
  engine.post<CounterfactualResult>('/api/causal/counterfactual', { customer_id: customerId, interventions });

export const fetchCustomerReplay = (customerId: string) =>
  engine.get<CustomerReplay>('/api/replay/customer', { id: customerId });

export const runReplayBranch = (params: {
  customer_id: string;
  branch_date: string;
  intervention_type: ReplayInterventionType;
  intervention_params?: Record<string, number>;
}) => engine.post<CounterfactualBranch>('/api/replay/branch', params);

export const fetchCompetitors = async () =>
  (await engine.get<{ competitors: CompetitorProfile[] }>('/api/gametheory/competitors')).competitors;

export const fetchCustomerVulnerability = (customerId: string) =>
  engine.get<VulnerabilityAssessment>('/api/gametheory/vulnerability', { id: customerId });

export const fetchEquilibrium = () => engine.post<GameTheoreticEquilibrium>('/api/gametheory/simulate');

export const ingestTelemetryEvent = (eventType: 'usage' | 'ticket' | 'contract', payload: Record<string, unknown>) =>
  engine.post<IngestionResult>('/api/events/ingest', { event_type: eventType, payload });

export const dispatchAutomatedAction = (params: {
  customer_id: string;
  channel: string;
  action_text?: string;
  destination?: string;
}) => engine.post<DispatchActionRecord>('/api/dispatch/action', { ...params, simulate: true });

export const fetchDispatchHistory = async (customerId?: string) =>
  (
    await engine.get<{ dispatches: DispatchActionRecord[] }>(
      '/api/dispatch/history',
      customerId ? { customer_id: customerId } : undefined,
    )
  ).dispatches;

export const fetchDispatchChannels = async () =>
  (await engine.get<{ supported_channels: DispatchChannel[] }>('/api/dispatch/channels')).supported_channels;

export const resetEngineData = () => engine.reset();
