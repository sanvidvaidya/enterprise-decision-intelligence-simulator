import React, { useState, useMemo, useEffect } from 'react';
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
  DEFAULT_POLICY,
  RAW_CUSTOMERS,
  RAW_CONTRACTS,
  RAW_ACCOUNT_MANAGERS,
  RAW_TICKETS,
  RAW_USAGE,
} from './data/simulatorData';
import { evaluateCustomerRisk } from './lib/riskEngine';
import { AppleCockpitHeader } from './components/AppleCockpitHeader';
import { SimulatorLandingPage } from './components/SimulatorLandingPage';
import { AppleCockpitView } from './components/AppleCockpitView';
import { ApplePortfolioView } from './components/ApplePortfolioView';
import { AppleScenarioLab } from './components/AppleScenarioLab';
import { ApplePolicyView } from './components/ApplePolicyView';
import { AppleCustomerSheet } from './components/AppleCustomerSheet';
import { EnterpriseDataUploadModal, UploadedDataset } from './components/EnterpriseDataUploadModal';
import { CausalExplorer } from './components/CausalExplorer';
import { TimeTravelReplay } from './components/TimeTravelReplay';
import { GameTheoryCockpit } from './components/GameTheoryCockpit';
import { TelemetryDispatchConsole } from './components/TelemetryDispatchConsole';
import { EngineProofPanel } from './components/engine/EngineProofPanel';
import { engine } from './engine/client';
import { Toaster, toast } from 'sonner';

export const App: React.FC = () => {
  // Navigation
  const [currentTab, setCurrentTab] = useState<SimulatorTab>('LANDING');
  const [policy, setPolicy] = useState<PolicyParameters>(DEFAULT_POLICY);

  // Dynamic Physical Dataset State (supports local storage persistence)
  const [customers, setCustomers] = useState<Customer[]>(() => {
    try {
      const saved = localStorage.getItem('enterprise_custom_dataset');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.customers && parsed.customers.length > 0) return parsed.customers;
      }
    } catch (_) {}
    return RAW_CUSTOMERS;
  });

  const [contracts, setContracts] = useState<Contract[]>(() => {
    try {
      const saved = localStorage.getItem('enterprise_custom_dataset');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.contracts) return parsed.contracts;
      }
    } catch (_) {}
    return RAW_CONTRACTS;
  });

  const [tickets, setTickets] = useState<SupportTicket[]>(() => {
    try {
      const saved = localStorage.getItem('enterprise_custom_dataset');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.tickets) return parsed.tickets;
      }
    } catch (_) {}
    return RAW_TICKETS;
  });

  const [usage, setUsage] = useState<UsageEvent[]>(() => {
    try {
      const saved = localStorage.getItem('enterprise_custom_dataset');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.usage) return parsed.usage;
      }
    } catch (_) {}
    return RAW_USAGE;
  });

  const [accountManagers, setAccountManagers] = useState<AccountManager[]>(() => {
    try {
      const saved = localStorage.getItem('enterprise_custom_dataset');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.accountManagers) return parsed.accountManagers;
      }
    } catch (_) {}
    return RAW_ACCOUNT_MANAGERS;
  });

  const [isUsingCustomData, setIsUsingCustomData] = useState<boolean>(() => {
    return localStorage.getItem('enterprise_custom_dataset') !== null;
  });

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

  // Compute live assessments dynamically (<1ms)
  const assessments: CustomerAssessment[] = useMemo(() => {
    return customers.map((cust) => {
      const am = amMap.get(cust.account_manager_id);
      const contract = contractMap.get(cust.customer_id) || null;
      const custUsage = usage.filter((u) => u.customer_id === cust.customer_id);
      const custTickets = tickets.filter((t) => t.customer_id === cust.customer_id);

      const customerWithAm = {
        ...cust,
        account_manager_name: am?.full_name,
        account_manager_email: am?.email,
      };

      return evaluateCustomerRisk(customerWithAm, contract, custUsage, custTickets, policy);
    });
  }, [customers, contracts, usage, tickets, policy, amMap, contractMap]);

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

  const handleImportData = (dataset: UploadedDataset, datasetName: string) => {
    setCustomers(dataset.customers);
    setContracts(dataset.contracts);
    setTickets(dataset.tickets);
    setUsage(dataset.usage);
    setAccountManagers(dataset.accountManagers);
    setIsUsingCustomData(true);
    try {
      localStorage.setItem('enterprise_custom_dataset', JSON.stringify(dataset));
    } catch (_) {}
    toast.success(`Loaded "${datasetName}" (${dataset.customers.length} accounts) into Enterprise Simulator!`);
  };

  const handleResetToDemo = () => {
    setCustomers(RAW_CUSTOMERS);
    setContracts(RAW_CONTRACTS);
    setTickets(RAW_TICKETS);
    setUsage(RAW_USAGE);
    setAccountManagers(RAW_ACCOUNT_MANAGERS);
    setIsUsingCustomData(false);
    try {
      localStorage.removeItem('enterprise_custom_dataset');
    } catch (_) {}
    toast.info('Restored 30 benchmark demo accounts.');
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
        {isUsingCustomData && isEngineTab && (
          <div className="mb-4 p-3 rounded-xl border border-sky-200 bg-sky-50 text-sky-950 text-xs">
            You have uploaded your own accounts. This screen runs the Python engine on the built-in 30-account sample dataset;
            your upload is scored on the Cockpit, Portfolio and Scenario Lab screens.
          </div>
        )}
        {currentTab === 'LANDING' && (
          <SimulatorLandingPage
            assessments={assessments}
            onNavigateTab={setCurrentTab}
            onStartScenario={handleStartScenarioWithCustomer}
            totalArr={totalArr}
            avgRiskScore={avgRiskScore}
            highRiskCount={highRiskCount}
            onOpenUpload={() => setIsUploadOpen(true)}
            isUsingCustomData={isUsingCustomData}
          />
        )}

        {currentTab === 'COCKPIT' && (
          <AppleCockpitView
            assessments={assessments}
            onSelectCustomer={setSelectedCustomerForDrawer}
            onNavigateTab={setCurrentTab}
            onStartScenario={handleStartScenarioWithCustomer}
          />
        )}

        {currentTab === 'PORTFOLIO' && (
          <ApplePortfolioView
            assessments={assessments}
            onSelectCustomer={setSelectedCustomerForDrawer}
            onStartScenario={handleStartScenarioWithCustomer}
          />
        )}

        {currentTab === 'SCENARIO_LAB' && (
          <AppleScenarioLab
            assessments={assessments}
            policy={policy}
            allUsage={usage}
            allTickets={tickets}
            initialSelectedCustomer={selectedCustomerForScenario}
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
            policy={policy}
            onUpdatePolicy={setPolicy}
            onResetPolicy={() => setPolicy(DEFAULT_POLICY)}
            assessments={assessments}
          />
        )}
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
