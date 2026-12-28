import React, { useState, useMemo } from 'react';
import { CustomerAssessment, PolicyParameters, RiskFactor } from '../types/simulator';
import { SimulatorTab } from './AppleCockpitHeader';
import { LayoutDashboard, Sliders, ArrowRight, Building2, PieChart as PieIcon, ArrowUpRight, UploadCloud, Clock, Network, Swords, ShieldCheck, History } from 'lucide-react';
import { Enterprise3DOrbitCanvas, AstrolabePreset } from './3d/Enterprise3DOrbitCanvas';
import { PlanPanel } from './PlanPanel';
import { NO_PLAN, type Plan } from '../lib/scenario';

interface SimulatorLandingPageProps {
  assessments: CustomerAssessment[];
  onNavigateTab: (tab: SimulatorTab) => void;
  onStartScenario: (assessment: CustomerAssessment) => void;
  totalArr: number;
  avgRiskScore: number;
  highRiskCount: number;
  onOpenUpload?: () => void;
  isUsingCustomData?: boolean;
  project: (plan: Plan) => CustomerAssessment[];
  policy: PolicyParameters;
}

// Helper to calculate SVG donut pie segments for a company
interface PieSlice {
  label: string;
  points: number;
  percent: number;
  color: string;
  dashArray: string;
  dashOffset: number;
}

function computeCompanyPie(factors: RiskFactor[], riskScore: number): PieSlice[] {
  const circum = 2 * Math.PI * 40; // radius = 40, circum ≈ 251.32

  let usagePts = 0;
  let supportPts = 0;
  let renewalPts = 0;
  let otherPts = 0;

  factors.forEach((f) => {
    const n = f.name.toLowerCase();
    if (n.includes('usage') || n.includes('seat')) usagePts += f.points;
    else if (n.includes('support') || n.includes('ticket')) supportPts += f.points;
    else if (n.includes('renewal')) renewalPts += f.points;
    else otherPts += f.points;
  });

  // Percentages match the score in the middle: a score of 90 leaves 10% unfilled.
  const healthyPts = Math.max(0, 100 - riskScore);
  const total = usagePts + supportPts + renewalPts + otherPts + healthyPts;

  const rawSlices = [
    { label: 'No risk points', points: healthyPts, color: '#10b981' }, // Emerald
    { label: 'Usage and seats', points: usagePts, color: '#d97706' },     // Blue
    { label: 'Critical support', points: supportPts, color: '#c2410c' },// Violet
    { label: 'Renewal date', points: renewalPts, color: '#f59e0b' }, // Amber
    { label: 'Contract size', points: otherPts, color: '#ef4444' },    // Rose
  ].filter(s => s.points > 0);

  let currentOffset = 0;
  return rawSlices.map((s) => {
    const pct = s.points / total;
    const strokeLen = pct * circum;
    const dashArray = `${strokeLen} ${circum - strokeLen}`;
    const dashOffset = -currentOffset;
    currentOffset += strokeLen;
    return {
      label: s.label,
      points: s.points,
      percent: Math.round(pct * 100),
      color: s.color,
      dashArray,
      dashOffset,
    };
  });
}

const MODULES: Array<{ tab: SimulatorTab; icon: React.ElementType; title: string; text: string }> = [
  { tab: 'SCENARIO_LAB', icon: Sliders, title: 'Test a plan on one account', text: 'Change usage, tickets or the renewal date and see the score move.' },
  { tab: 'CAUSAL_GRAPH', icon: Network, title: 'Trace the causes', text: 'See how one problem, such as an open ticket, is assumed to lead to others.' },
  { tab: 'TIME_TRAVEL', icon: Clock, title: 'Replay the past', text: 'Step through what was known about an account at each date.' },
  { tab: 'GAME_THEORY', icon: Swords, title: 'Plan for rivals', text: 'Compare pricing moves when a competitor answers back.' },
  { tab: 'GOVERNANCE', icon: ShieldCheck, title: 'Change the rules safely', text: 'Two signatures for every change, and a log that shows edited entries.' },
  { tab: 'GOVERNANCE', icon: History, title: 'Test it on past renewals', text: 'Load renewals that already happened and measure how early the rules warned you.' },
];

export const SimulatorLandingPage: React.FC<SimulatorLandingPageProps> = ({
  assessments,
  onNavigateTab,
  onStartScenario,
  totalArr,
  avgRiskScore,
  highRiskCount,
  onOpenUpload,
  isUsingCustomData,
  project,
  policy,
}) => {
  // Filter state for company showcase
  const [verdictFilter, setVerdictFilter] = useState<'ALL' | 'GOOD' | 'WATCHLIST' | 'NOT_GOOD'>('ALL');
  const [searchTerm, setSearchTerm] = useState<string>('');

  // Active story section indicator
  const [activeStoryChapter, setActiveStoryChapter] = useState<string>('chapter-hero');

  // Spotlight account for hero sandbox
  const spotlight = [...assessments].sort((a, b) => b.risk_score - a.risk_score)[0];

  const [plan, setPlan] = useState<Plan>(NO_PLAN);
  const projected = useMemo(() => project(plan), [project, plan]);
  const [orbitPreset, setOrbitPreset] = useState<AstrolabePreset>('PERSPECTIVE');
  const [selectedOrbitCustomer, setSelectedOrbitCustomer] = useState<CustomerAssessment | undefined>(spotlight);

  // Group assessments into verdicts
  const goodToGo = useMemo(() => assessments.filter(a => a.risk_level === 'Low'), [assessments]);
  const watchlist = useMemo(() => assessments.filter(a => a.risk_level === 'Medium'), [assessments]);
  const notGoodToGo = useMemo(() => assessments.filter(a => a.risk_level === 'High'), [assessments]);

  // Filtered companies
  const displayedCompanies = useMemo(() => {
    let list = assessments;
    if (verdictFilter === 'GOOD') list = goodToGo;
    if (verdictFilter === 'WATCHLIST') list = watchlist;
    if (verdictFilter === 'NOT_GOOD') list = notGoodToGo;

    if (searchTerm) {
      const q = searchTerm.toLowerCase();
      list = list.filter(a => 
        a.customer.customer_name.toLowerCase().includes(q) ||
        a.customer.industry.toLowerCase().includes(q) ||
        a.customer.segment.toLowerCase().includes(q) ||
        (a.customer.account_manager_name && a.customer.account_manager_name.toLowerCase().includes(q))
      );
    }
    return list;
  }, [assessments, verdictFilter, goodToGo, watchlist, notGoodToGo, searchTerm]);

  return (
    <div className="relative min-h-screen pt-10 pb-28 space-y-28 overflow-hidden">
      {/* ============================================================ */}
      {/* 1. HERO SECTION (Apple Luminous & Google Stitch)             */}
      {/* ============================================================ */}
      <section id="chapter-hero" className="text-center max-w-4xl mx-auto space-y-8 px-4">
        {/* Hero Title */}
        <h1 className="text-4xl sm:text-6xl lg:text-7xl font-black font-display tracking-tight text-[#1f1a16] leading-[1.08]">
          See which renewals are at risk,{' '}
          <span className="apple-title-gradient block mt-1">and exactly why.</span>
        </h1>

        {/* Hero Subtitle */}
        <p className="text-base sm:text-xl text-[#5e5346] max-w-2xl mx-auto font-sans leading-relaxed">
          A working prototype for customer teams. It scores each account from usage, support tickets, contract size and renewal date, shows every point it added, and lets you test what a plan would change.
        </p>

        {/* Dual Primary Actions */}
        <div className="flex flex-wrap items-center justify-center gap-4 pt-2">
          <button
            onClick={() => onNavigateTab('COCKPIT')}
            className="px-8 py-4 rounded-full bg-gradient-to-r from-[#241e19] via-[#451a03] to-[#78350f] text-white font-bold text-sm flex items-center gap-2.5 hover:shadow-[0_4px_25px_rgba(217,119,6,0.35)] active:scale-[0.96] transition-all cursor-pointer"
          >
            <LayoutDashboard className="w-4 h-4" />
            <span>See the accounts at risk</span>
            <ArrowRight className="w-4 h-4" />
          </button>

          <a
            href="#chapter-companies"
            className="px-7 py-4 rounded-full apple-dynamic-island hover:bg-[#e4dac4] text-[#3b3229] font-semibold text-sm flex items-center gap-2 border border-[#d6c8ad] active:scale-[0.96] transition-all cursor-pointer"
          >
            <PieIcon className="w-4 h-4 text-orange-600" />
            <span>Browse every account</span>
          </a>

          {onOpenUpload && (
            <button
              onClick={onOpenUpload}
              className="px-7 py-4 rounded-full bg-[#f4ece0] hover:bg-[#e4dac4] text-[#2d251e] font-bold text-sm flex items-center gap-2 border border-[#d6c8ad] active:scale-[0.96] transition-all cursor-pointer shadow-xs"
            >
              <UploadCloud className="w-4 h-4 text-orange-600" />
              <span>{isUsingCustomData ? 'Replace your data' : 'Try your own data'}</span>
            </button>
          )}
        </div>
      </section>

      {/* ============================================================ */}
      {/* 2. INTERACTIVE HERO SANDBOX & 3D EXECUTIVE DECISION ORBIT     */}
      {/* ============================================================ */}
      <section id="chapter-sandbox" className="max-w-6xl mx-auto px-4 space-y-4">
        <div>
          <h2 className="text-2xl sm:text-3xl font-display font-extrabold text-[#2d251e] tracking-tight">
            Every account on one map
          </h2>
          <p className="text-sm text-[#5e5346] mt-1">
            Each dot is an account. The inner ring is high risk, the middle is medium and the outer is low. Change the plan below and watch which accounts move.
          </p>
        </div>

          <div className="space-y-4">
            {/* 3D WebGL Canvas Card */}
            <div className="apple-cockpit-card p-3 shadow-2xl relative overflow-hidden border border-[#d6c8ad]/90 bg-[#1c1917] rounded-3xl">
              <div className="relative w-full h-[520px] rounded-2xl overflow-hidden">
                <Enterprise3DOrbitCanvas
                  assessments={assessments}
                  selectedCustomerId={selectedOrbitCustomer?.customer.customer_id}
                  onSelectCustomer={(a) => {
                    setSelectedOrbitCustomer(a);
                  }}
                  projected={projected}
                  astrolabePreset={orbitPreset}
                  onPresetChange={setOrbitPreset}
                  className="w-full h-full"
                />
              </div>

              {/* Selected account quick-bar */}
              {selectedOrbitCustomer && (
                <div className="mt-3 px-4 py-3 rounded-xl bg-stone-900/95 border border-amber-900/40 flex flex-wrap items-center justify-between gap-3 text-xs font-mono text-stone-300">
                  <div className="flex items-center gap-3">
                    <div className="w-2.5 h-2.5 rounded-full bg-amber-400 animate-pulse" />
                    <div>
                      <span className="text-stone-400">Selected: </span>
                      <strong className="text-white font-display text-sm">{selectedOrbitCustomer.customer.customer_name}</strong>
                      <span className="text-stone-400"> • ${(selectedOrbitCustomer.contract?.annual_contract_value || 0).toLocaleString('en-US')} a year • </span>
                      <span className={
                        selectedOrbitCustomer.risk_level === 'High' ? 'text-rose-400 font-bold' :
                        selectedOrbitCustomer.risk_level === 'Medium' ? 'text-amber-400 font-bold' :
                        'text-emerald-400 font-bold'
                      }>
                        {selectedOrbitCustomer.risk_level} Risk ({selectedOrbitCustomer.risk_score} pts)
                      </span>
                    </div>
                  </div>

                  <button
                    onClick={() => onStartScenario(selectedOrbitCustomer)}
                    className="px-3.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-bold text-xs flex items-center gap-1.5 transition-colors cursor-pointer shadow-sm"
                  >
                    <span>Test a plan for this account</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>

            <PlanPanel before={assessments} after={projected} plan={plan} onChange={setPlan} />
          </div>
      </section>

      {/* ============================================================ */}
      {/* 3. METRICS STRIP ACROSS PORTFOLIO                            */}
      {/* ============================================================ */}
      <section className="max-w-6xl mx-auto px-4">
        <div className="apple-cockpit-card p-6 border border-[#d6c8ad]/80 grid grid-cols-2 md:grid-cols-4 gap-6 text-center divide-y md:divide-y-0 md:divide-x divide-slate-100 bg-[#f8f3e8]/80">
          <div className="pt-4 md:pt-0">
            <div className="text-3xl lg:text-4xl font-black font-mono text-[#1f1a16]">
              ${(totalArr / 1_000_000).toFixed(2)}M
            </div>
            <div className="text-xs font-bold text-[#786c5c] uppercase font-sans mt-1">Total yearly contracts</div>
            <div className="text-[11px] text-[#8f8270] font-mono">{assessments.length} accounts</div>
          </div>

          <div className="pt-4 md:pt-0">
            <div className="text-3xl lg:text-4xl font-black font-mono text-emerald-600">
              {goodToGo.length}
            </div>
            <div className="text-xs font-bold text-[#786c5c] uppercase font-sans mt-1">Low risk</div>
            <div className="text-[11px] text-[#8f8270] font-mono">Below {policy.medium_risk_threshold} points</div>
          </div>

          <div className="pt-4 md:pt-0">
            <div className="text-3xl lg:text-4xl font-black font-mono text-amber-500">
              {watchlist.length}
            </div>
            <div className="text-xs font-bold text-[#786c5c] uppercase font-sans mt-1">Medium risk</div>
            <div className="text-[11px] text-[#8f8270] font-mono">{policy.medium_risk_threshold} to {policy.high_risk_threshold - 1} points</div>
          </div>

          <div className="pt-4 md:pt-0">
            <div className="text-3xl lg:text-4xl font-black font-mono text-rose-600">
              {notGoodToGo.length}
            </div>
            <div className="text-xs font-bold text-[#786c5c] uppercase font-sans mt-1">High risk</div>
            <div className="text-[11px] text-[#8f8270] font-mono">{policy.high_risk_threshold} points or more</div>
          </div>
        </div>
      </section>

      {/* ============================================================ */}
      {/* 4. COMPANY DOSSIERS WITH CIRCULAR PIE CHARTS (USER REQUEST)   */}
      {/* ============================================================ */}
      <section id="chapter-companies" className="max-w-6xl mx-auto px-4 space-y-10">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-orange-50 text-orange-600 text-[11px] font-bold font-mono border border-orange-200">
              <PieIcon className="w-3.5 h-3.5" />
              <span>EVERY ACCOUNT</span>
            </div>
            <h2 className="text-3xl sm:text-4xl font-black font-display text-[#1f1a16] tracking-tight">
              Why does each account have its score?
            </h2>
            <p className="text-xs sm:text-sm text-[#786c5c] font-sans max-w-xl">
              Each ring shows where an account's risk points come from. Low risk means few warning signs in this data, not a guaranteed renewal.
            </p>
          </div>

          {/* Verdict Filter Controls */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => setVerdictFilter('ALL')}
              className={`px-3 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer ${
                verdictFilter === 'ALL'
                  ? 'bg-slate-900 text-white shadow-sm'
                  : 'bg-[#f8f3e8] text-[#5e5346] hover:bg-[#e4dac4] border border-[#d6c8ad]'
              }`}
            >
              All ({assessments.length})
            </button>
            <button
              onClick={() => setVerdictFilter('GOOD')}
              className={`px-3 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer ${
                verdictFilter === 'GOOD'
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200'
              }`}
            >
              Low risk ({goodToGo.length})
            </button>
            <button
              onClick={() => setVerdictFilter('WATCHLIST')}
              className={`px-3 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer ${
                verdictFilter === 'WATCHLIST'
                  ? 'bg-amber-500 text-white shadow-sm'
                  : 'bg-amber-50 text-amber-700 hover:bg-amber-100 border border-amber-200'
              }`}
            >
              Medium risk ({watchlist.length})
            </button>
            <button
              onClick={() => setVerdictFilter('NOT_GOOD')}
              className={`px-3 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer ${
                verdictFilter === 'NOT_GOOD'
                  ? 'bg-rose-600 text-white shadow-sm'
                  : 'bg-rose-50 text-rose-700 hover:bg-rose-100 border border-rose-200'
              }`}
            >
              High risk ({notGoodToGo.length})
            </button>

            {onOpenUpload && (
              <button
                onClick={onOpenUpload}
                className="px-3.5 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 bg-gradient-to-r from-orange-600 to-amber-600 hover:opacity-95 text-white shadow-xs"
              >
                <UploadCloud className="w-3.5 h-3.5" />
                <span>Upload .CSV / .JSON</span>
              </button>
            )}
          </div>
        </div>

        {/* Company Cards Grid with Circular Pie Charts */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {displayedCompanies.map((assessment) => {
            const { customer, contract, risk_score, risk_level, factors, recommended_actions } = assessment;
            const isGood = risk_level === 'Low';
            const isWatch = risk_level === 'Medium';
            const isNotGood = risk_level === 'High';

            const pieSlices = computeCompanyPie(factors, risk_score);

            return (
              <div
                key={customer.customer_id}
                className="apple-cockpit-card p-6 space-y-5 border border-[#d6c8ad]/90 hover:border-orange-300 transition-all flex flex-col justify-between group"
              >
                {/* Top Company Info & Verdict Stamp */}
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="font-mono text-[10px] font-bold text-[#8f8270] bg-[#e4dac4] px-2 py-0.5 rounded">
                        {customer.customer_id} • {customer.segment}
                      </span>
                      <h3 className="text-lg font-black text-[#2d251e] font-display mt-1">
                        {customer.customer_name}
                      </h3>
                      <div className="text-[11px] text-[#786c5c] flex items-center gap-1.5">
                        <Building2 className="w-3.5 h-3.5 text-[#8f8270]" />
                        <span>{customer.industry}</span>
                        <span>•</span>
                        <span>{customer.region}</span>
                      </div>
                    </div>

                    {/* Verdict Stamp */}
                    <span
                      className={`px-3 py-1 rounded-full text-[11px] font-mono font-bold shrink-0 border shadow-xs ${
                        isGood
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : isWatch
                          ? 'bg-amber-50 text-amber-700 border-amber-200'
                          : 'bg-rose-50 text-rose-700 border-rose-200'
                      }`}
                    >
                      {risk_level} risk
                    </span>
                  </div>

                  {/* Circular Pie Chart & Factor Breakdown */}
                  <div className="p-4 rounded-2xl bg-[#ece3cf]/90 border border-[#d6c8ad]/70 flex items-center gap-4">
                    {/* SVG Donut / Pie Chart */}
                    <div className="relative w-24 h-24 shrink-0 flex items-center justify-center">
                      <svg viewBox="0 0 100 100" className="w-24 h-24 -rotate-90">
                        {/* Background track circle */}
                        <circle
                          cx="50"
                          cy="50"
                          r="40"
                          fill="transparent"
                          stroke="#e2e8f0"
                          strokeWidth="14"
                        />
                        {/* Render individual slices */}
                        {pieSlices.map((slice, idx) => (
                          <circle
                            key={idx}
                            cx="50"
                            cy="50"
                            r="40"
                            fill="transparent"
                            stroke={slice.color}
                            strokeWidth="14"
                            strokeDasharray={slice.dashArray}
                            strokeDashoffset={slice.dashOffset}
                            className="pie-segment"
                          />
                        ))}
                      </svg>
                      {/* Center Score */}
                      <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                        <span className={`text-base font-black font-mono ${
                          isGood ? 'text-emerald-600' : isWatch ? 'text-amber-600' : 'text-rose-600'
                        }`}>
                          {risk_score}
                        </span>
                        <span className="text-[9px] font-mono text-[#8f8270] uppercase">PTS</span>
                      </div>
                    </div>

                    {/* Slice Legend */}
                    <div className="flex-1 text-[11px] space-y-1">
                      <div className="font-bold text-[#4d4236] text-[10px] uppercase font-mono mb-1">
                        Where the points come from
                      </div>
                      {pieSlices.map((s, idx) => (
                        <div key={idx} className="flex items-center justify-between text-[#5e5346]">
                          <span className="flex items-center gap-1.5 truncate">
                            <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: s.color }} />
                            <span className="truncate">{s.label}</span>
                          </span>
                          <span className="font-mono font-bold text-[#3b3229] ml-1">{s.percent}%</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Financial Runway & People Stats */}
                  <div className="grid grid-cols-2 gap-2 text-xs pt-1">
                    <div className="p-2.5 rounded-xl bg-[#f8f3e8] border border-[#dfd3bc]">
                      <span className="text-[10px] font-mono text-[#8f8270] uppercase">Yearly contract</span>
                      <div className="font-mono font-bold text-[#2d251e] mt-0.5">
                        {contract ? `$${contract.annual_contract_value.toLocaleString('en-US')}` : 'Not given'}
                      </div>
                    </div>

                    <div className="p-2.5 rounded-xl bg-[#f8f3e8] border border-[#dfd3bc]">
                      <span className="text-[10px] font-mono text-[#8f8270] uppercase">Renewal Date</span>
                      <div className="font-mono font-bold text-[#2d251e] mt-0.5">
                        {contract ? contract.renewal_date : 'Not given'}
                      </div>
                    </div>
                  </div>

                  {/* Account Lead Info */}
                  <div className="flex items-center justify-between text-[11px] text-[#786c5c] pt-1 border-t border-[#dfd3bc]">
                    <div className="flex items-center gap-1.5">
                      <div className="w-5 h-5 rounded-full bg-orange-100 text-orange-700 flex items-center justify-center font-bold text-[9px]">
                        {customer.account_manager_name ? customer.account_manager_name.charAt(0) : '–'}
                      </div>
                      <span className="font-medium text-[#4d4236] truncate">
                        {customer.account_manager_name || 'Manager not given'}
                      </span>
                    </div>
                    <span className="font-mono text-[#8f8270]">
                      {customer.employee_count === null ? '' : `${customer.employee_count.toLocaleString('en-US')} employees`}
                    </span>
                  </div>
                </div>

                {/* Card Action */}
                <button
                  onClick={() => onStartScenario(assessment)}
                  className="w-full mt-4 py-2.5 px-4 rounded-xl bg-[#e4dac4] hover:bg-orange-600 hover:text-white text-[#4d4236] text-xs font-semibold flex items-center justify-center gap-2 transition-all apple-spring-press cursor-pointer"
                >
                  <Sliders className="w-3.5 h-3.5" />
                  <span>Test a plan for this account</span>
                  <ArrowUpRight className="w-3 h-3 opacity-60" />
                </button>
              </div>
            );
          })}
        </div>
      </section>

      <section id="chapter-modules" className="max-w-6xl mx-auto px-4 space-y-8">
        <h2 className="text-3xl sm:text-4xl font-black font-display text-[#1f1a16] tracking-tight">Look deeper</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {MODULES.map(({ tab, icon: Icon, title, text }) => (
            <button
              key={title}
              onClick={() => onNavigateTab(tab)}
              className="apple-cockpit-card p-6 rounded-3xl text-left flex gap-4 cursor-pointer hover:border-orange-400/60 group"
            >
              <Icon className="w-6 h-6 text-orange-700 shrink-0 mt-0.5" />
              <span>
                <span className="block text-lg font-bold font-display text-[#1f1a16] group-hover:text-orange-700">{title}</span>
                <span className="block text-sm text-[#5e5346] mt-1">{text}</span>
              </span>
            </button>
          ))}
        </div>
        <div className="apple-cockpit-card p-6 rounded-3xl text-sm text-[#4d4236] space-y-2">
          <h3 className="font-bold text-[#1f1a16]">What this prototype can't tell you</h3>
          <p>
            The points and thresholds are my own judgement, not learned from real cancellations, so a score has not been shown to predict who leaves.
            The cause map and rival model use weights I wrote by hand. Testing against a company's real renewal history would be the next step.
          </p>
        </div>
      </section>
    </div>
  );
};
