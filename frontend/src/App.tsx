import React, { useState, useMemo, useEffect, useCallback } from 'react';
import {
  Customer,
  Contract,
  SupportTicket,
  UsageEvent,
  AccountManager,
  CustomerAssessment,
  PolicyParameters,
  SimulatorTab,
} from './types/simulator';
import {
  RAW_CUSTOMERS,
  RAW_CONTRACTS,
  RAW_ACCOUNT_MANAGERS,
  RAW_TICKETS,
  RAW_USAGE,
} from './data/simulatorData';
import { evaluateCustomerRisk, REFERENCE_DATE, startOfToday } from './lib/riskEngine';
import { applyPlan, byCustomer, type Plan } from './lib/scenario';
import type { UploadedDataset } from './lib/importAccounts';
import { AppleCockpitHeader } from './components/AppleCockpitHeader';
import { SimulatorLandingPage } from './components/SimulatorLandingPage';
import { AppleCockpitView } from './components/AppleCockpitView';
import { ApplePortfolioView } from './components/ApplePortfolioView';
import { AppleScenarioLab } from './components/AppleScenarioLab';
import { ApplePolicyView } from './components/ApplePolicyView';
import { AppleCustomerSheet } from './components/AppleCustomerSheet';
import { EnterpriseDataUploadModal } from './components/EnterpriseDataUploadModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { CausalExplorer } from './components/CausalExplorer';
import { TimeTravelReplay } from './components/TimeTravelReplay';
import { GameTheoryCockpit } from './components/GameTheoryCockpit';
import { TelemetryDispatchConsole } from './components/TelemetryDispatchConsole';
import { EngineProofPanel } from './components/engine/EngineProofPanel';
import { engine } from './engine/client';
import { useGovernance } from './hooks/useGovernance';
import { Toaster, toast } from 'sonner';

const STORAGE_KEY = 'eds_uploaded_accounts_v2';
const SAMPLE: UploadedDataset = {
  customers: RAW_CUSTOMERS,
  contracts: RAW_CONTRACTS,
  tickets: RAW_TICKETS,
  usage: RAW_USAGE,
  accountManagers: RAW_ACCOUNT_MANAGERS,
};

export const App: React.FC = () => {
  // Navigation
  const [currentTab, setCurrentTab] = useState<SimulatorTab>('LANDING');
  const governance = useGovernance();
  const { policy } = governance;

  // Uploaded accounts stay in this browser. null means the fictional sample.
  const [uploaded, setUploaded] = useState<UploadedDataset | null>(() => {
    try {
      localStorage.removeItem('enterprise_custom_dataset'); // older format, could hold invented values
      return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
    } catch {
      return null;
    }
  });
  const { customers, contracts, tickets, usage, accountManagers } = uploaded ?? SAMPLE;
  const isUsingCustomData = uploaded !== null;
  const asOf = useMemo(() => (isUsingCustomData ? startOfToday() : REFERENCE_DATE), [isUsingCustomData]);

  // Start the in-browser Python engine early so it is warm by the time a
  // visitor opens one of the advanced screens.
  useEffect(() => {
    engine.start();
  }, []);
  const [isProofOpen, setIsProofOpen] = useState<boolean>(false);

  // Modal states
  const [isUploadOpen, setIsUploadOpen] = useState<boolean>(false);
  const [selectedCustomerForDrawer, setSelectedCustomerForDrawer] = useState<CustomerAssessment | null>(null);
  const [selectedCustomerForScenario, setSelectedCustomerForScenario] = useState<CustomerAssessment | null>(null);
  const [selectedCustomerIdForSpecialized, setSelectedCustomerIdForSpecialized] = useState<string>('CUS-020');

  // Account Manager lookup map
  const amMap = useMemo(() => {
    return new Map(accountManagers.map((am) => [am.account_manager_id, am]));
  }, [accountManagers]);

  // Contracts lookup map
  const contractMap = useMemo(() => {
    return new Map(contracts.map((c) => [c.customer_id, c]));
  }, [contracts]);

  const usageMap = useMemo(() => byCustomer(usage), [usage]);
  const ticketMap = useMemo(() => byCustomer(tickets), [tickets]);

  const scoreWith = useCallback((rules: PolicyParameters): CustomerAssessment[] => {
    return customers.map((cust) => {
      const am = amMap.get(cust.account_manager_id);
      const contract = contractMap.get(cust.customer_id) || null;
      const custUsage = usageMap.get(cust.customer_id) ?? [];
      const custTickets = ticketMap.get(cust.customer_id) ?? [];

      const customerWithAm = {
        ...cust,
        account_manager_name: am?.full_name,
        account_manager_email: am?.email,
      };

      return evaluateCustomerRisk(customerWithAm, contract, custUsage, custTickets, rules, undefined, asOf);
    });
  }, [customers, usageMap, ticketMap, amMap, contractMap, asOf]);
  const assessments = useMemo(() => scoreWith(policy), [scoreWith, policy]);

  const project = useCallback(
    (plan: Plan) => applyPlan(assessments, usage, tickets, policy, plan, asOf),
    [assessments, usage, tickets, policy, asOf],
  );

  // Aggregate Portfolio Stats
  const totalArr = useMemo(() => {
    return assessments.reduce(
      (sum, a) => sum + (a.contract?.annual_contract_value || 0),
      0
    );
  }, [assessments]);

  const avgRiskScore = useMemo(() => {
    if (assessments.length === 0) return 0;
    const total = assessments.reduce((sum, a) => sum + a.risk_score, 0);
    return Math.round(total / assessments.length);
  }, [assessments]);

  const highRiskCount = useMemo(() => {
    return assessments.filter((a) => a.risk_level === 'High').length;
  }, [assessments]);

  const handleStartScenarioWithCustomer = (assessment: CustomerAssessment) => {
    setSelectedCustomerForScenario(assessment);
    setCurrentTab('SCENARIO_LAB');
  };

  const handleSelectCustomerForSpecialized = (id: string) => {
    setSelectedCustomerIdForSpecialized(id);
  };

  const clearSelection = () => {
    setSelectedCustomerForDrawer(null);
    setSelectedCustomerForScenario(null);
  };

  const handleImportData = (dataset: UploadedDataset) => {
    setUploaded(dataset);
    clearSelection();
    setCurrentTab('COCKPIT');
    const n = dataset.customers.length;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(dataset));
      toast.success(`Scored ${n} account${n === 1 ? '' : 's'} as of today.`);
    } catch {
      toast.warning(`Scored ${n} accounts, but this browser could not save them. They will be gone after a refresh.`);
    }
  };

  const handleResetToDemo = () => {
    setUploaded(null);
    clearSelection();
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch { /* storage unavailable */ }
    toast.info('Back to the sample accounts. Your upload was removed from this browser.');
  };

  // The Python engine holds the built-in sample dataset. Uploaded data is
  // scored by the TypeScript engine on the Cockpit / Portfolio screens only.
  const engineCustomerId = RAW_CUSTOMERS.some((c) => c.customer_id === selectedCustomerIdForSpecialized)
    ? selectedCustomerIdForSpecialized
    : 'CUS-020';
  const isEngineTab = ['CAUSAL_GRAPH', 'TIME_TRAVEL', 'GAME_THEORY', 'DISPATCH_STREAM'].includes(currentTab);

  return (
    <div className="min-h-screen bg-[#fbfbfd] text-[#2d251e] flex flex-col font-sans selection:bg-orange-600/20 selection:text-orange-950 antialiased">
      <Toaster position="bottom-right" theme="light" richColors />

      {/* Apple Floating Dynamic Island Navigation Header */}
      <AppleCockpitHeader
        currentTab={currentTab}
        onSelectTab={setCurrentTab}
        totalArr={totalArr}
        avgRiskScore={avgRiskScore}
        highRiskCount={highRiskCount}
        onOpenUpload={() => setIsUploadOpen(true)}
        isUsingCustomData={isUsingCustomData}
        onOpenProof={() => setIsProofOpen(true)}
      />

      {/* Main Spatial Stage */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 pt-20 pb-12">
        <p className="mb-4 mt-2 px-4 py-2 rounded-xl border border-amber-300 bg-amber-50 text-amber-950 text-xs text-center">
          {isUsingCustomData
            ? 'Your accounts, scored as of today. They stay in this browser.'
            : 'Sample data: 30 made-up companies, frozen on 28 August 2026. No real customers.'}
        </p>
        {isUsingCustomData && isEngineTab && (
          <div className="mb-4 p-3 rounded-xl border border-sky-200 bg-sky-50 text-sky-950 text-xs">
            You have uploaded your own accounts. This screen runs the Python engine on the built-in 30-account sample dataset;
            your upload is scored on the Cockpit, Portfolio and Scenario Lab screens.
          </div>
        )}
        <ErrorBoundary key={currentTab}>
        {currentTab === 'LANDING' && (
          <SimulatorLandingPage
            key={String(isUsingCustomData)}
            assessments={assessments}
            onNavigateTab={setCurrentTab}
            onStartScenario={handleStartScenarioWithCustomer}
            totalArr={totalArr}
            avgRiskScore={avgRiskScore}
            highRiskCount={highRiskCount}
            onOpenUpload={() => setIsUploadOpen(true)}
            isUsingCustomData={isUsingCustomData}
            project={project}
            policy={policy}
          />
        )}

        {currentTab === 'COCKPIT' && (
          <AppleCockpitView
            policy={policy}
            asOf={asOf}
            assessments={assessments}
            onSelectCustomer={setSelectedCustomerForDrawer}
            onNavigateTab={setCurrentTab}
            onStartScenario={handleStartScenarioWithCustomer}
          />
        )}

        {currentTab === 'PORTFOLIO' && (
          <ApplePortfolioView
            key={String(isUsingCustomData)}
            project={project}
            assessments={assessments}
            onSelectCustomer={setSelectedCustomerForDrawer}
            onStartScenario={handleStartScenarioWithCustomer}
          />
        )}

        {currentTab === 'SCENARIO_LAB' && (
          <AppleScenarioLab
            key={String(isUsingCustomData)}
            asOf={asOf}
            assessments={assessments}
            policy={policy}
            allUsage={usage}
            allTickets={tickets}
            initialSelectedCustomer={selectedCustomerForScenario}
            onRecordPlan={(plan) => governance.record('plan', plan)}
          />
        )}

        {currentTab === 'CAUSAL_GRAPH' && (
          <CausalExplorer
            customers={RAW_CUSTOMERS}
            selectedCustomerId={engineCustomerId}
            onOpenProof={() => setIsProofOpen(true)}
            onSelectCustomer={handleSelectCustomerForSpecialized}
          />
        )}

        {currentTab === 'TIME_TRAVEL' && (
          <TimeTravelReplay
            customers={RAW_CUSTOMERS}
            selectedCustomerId={engineCustomerId}
            onOpenProof={() => setIsProofOpen(true)}
            onSelectCustomer={handleSelectCustomerForSpecialized}
          />
        )}

        {currentTab === 'GAME_THEORY' && (
          <GameTheoryCockpit
            customers={RAW_CUSTOMERS}
            onOpenProof={() => setIsProofOpen(true)}
            onSelectCustomer={(id) => {
              handleSelectCustomerForSpecialized(id);
              setCurrentTab('CAUSAL_GRAPH');
            }}
          />
        )}

        {currentTab === 'DISPATCH_STREAM' && (
          <TelemetryDispatchConsole
            customers={RAW_CUSTOMERS}
            selectedCustomerId={engineCustomerId}
            onOpenProof={() => setIsProofOpen(true)}
            onSelectCustomer={handleSelectCustomerForSpecialized}
          />
        )}

        {currentTab === 'GOVERNANCE' && (
          <ApplePolicyView
            governance={governance}
            scoreWith={scoreWith}
            assessments={assessments}
          />
        )}
        </ErrorBoundary>
      </main>

      <EngineProofPanel open={isProofOpen} onClose={() => setIsProofOpen(false)} />

      {/* Apple Slide-over Customer 360 Sheet */}
      <AppleCustomerSheet
        assessment={selectedCustomerForDrawer}
        onClose={() => setSelectedCustomerForDrawer(null)}
        onOpenScenarioLab={handleStartScenarioWithCustomer}
      />

      {/* Physical Enterprise Data Upload Modal (.csv / .json) */}
      <EnterpriseDataUploadModal
        isOpen={isUploadOpen}
        onClose={() => setIsUploadOpen(false)}
        onImportData={handleImportData}
        onResetToDemo={handleResetToDemo}
        isUsingCustomData={isUsingCustomData}
      />
    </div>
  );
};

export default App;
