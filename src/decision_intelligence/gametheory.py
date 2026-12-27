"""
Game-Theoretic Competitor Counter-Moves & Dynamic Market Equilibrium Engine.

Models strategic interactions between the SaaS vendor and rival competitors
during renewal, pricing, and retention maneuvers. Replaces naive static
projections with Nash/Stackelberg equilibrium payoff matrices and account-level
Competitive Vulnerability Index (CVI) scoring.
"""

from __future__ import annotations

from dataclasses import dataclass, field, replace
from datetime import date
from enum import Enum
from itertools import product
import math
from typing import Any, Dict, List, Optional, Tuple

from decision_intelligence.database import connect


class VendorStrategy(str, Enum):
    HOLD_BASELINE = "HOLD_BASELINE"
    PRICE_INCREASE = "PRICE_INCREASE"
    DEFENSIVE_DISCOUNT = "DEFENSIVE_DISCOUNT"
    WHITE_GLOVE_EXPANSION = "WHITE_GLOVE_EXPANSION"


class CompetitorCounterMove(str, Enum):
    PASSIVE_HOLD = "PASSIVE_HOLD"
    AGGRESSIVE_UNDERCUT = "AGGRESSIVE_UNDERCUT"
    FEATURE_MATCH_BUNDLE = "FEATURE_MATCH_BUNDLE"
    TARGETED_ACCOUNT_POACH = "TARGETED_ACCOUNT_POACH"


@dataclass(frozen=True)
class CompetitorProfile:
    competitor_id: str
    name: str
    archetype: str  # Price Disruptor, Enterprise Suite Bundler, Open Challenger
    aggressiveness: float  # 0.0 to 1.0
    migration_subsidy_pct: float  # e.g., 0.35 (offers 35% buyout credit)
    target_acv_tier: str  # Enterprise, Mid-Market, SMB, All
    poaching_effectiveness: float  # Multiplier on vulnerable accounts (0.5 to 1.5)


DEFAULT_COMPETITORS: List[CompetitorProfile] = [
    CompetitorProfile(
        competitor_id="COMP-APEX",
        name="ApexCloud Platform",
        archetype="Aggressive Price Disruptor",
        aggressiveness=0.85,
        migration_subsidy_pct=0.40,
        target_acv_tier="All",
        poaching_effectiveness=1.35,
    ),
    CompetitorProfile(
        competitor_id="COMP-NEXUS",
        name="Nexus Enterprise Suite",
        archetype="Enterprise Suite Bundler",
        aggressiveness=0.65,
        migration_subsidy_pct=0.25,
        target_acv_tier="Enterprise",
        poaching_effectiveness=1.10,
    ),
    CompetitorProfile(
        competitor_id="COMP-VANGUARD",
        name="Vanguard Next-Gen",
        archetype="Modern Cloud Challenger",
        aggressiveness=0.75,
        migration_subsidy_pct=0.30,
        target_acv_tier="Mid-Market",
        poaching_effectiveness=1.20,
    ),
]


@dataclass(frozen=True)
class MarketAssumptions:
    """Hand-written guesses, not market data. Shares are fractions of contract value."""

    loss_at_full_vulnerability: float = 0.60  # share lost, before a rival's reach, at vulnerability 100
    price_increase: float = 0.15
    price_increase_extra_loss: float = 0.15   # added loss among vulnerable accounts
    price_sensitivity: float = 0.60           # secure accounts lost per unit of price rise
    discount: float = 0.10
    discount_effect: float = 0.45             # share of losses a discount prevents
    white_glove_cost: float = 0.14            # delivery cost, as a share of vulnerable contracts
    white_glove_effect: float = 0.60          # share of losses hands-on support prevents


UNCERTAIN_ASSUMPTIONS = (
    "loss_at_full_vulnerability", "price_sensitivity", "discount_effect", "white_glove_cost", "white_glove_effect",
)

# reach among vulnerable accounts, campaign cost as a share of them, pays a switching subsidy
RIVAL_MOVES = {
    CompetitorCounterMove.PASSIVE_HOLD: (0.20, 0.00, False),
    CompetitorCounterMove.AGGRESSIVE_UNDERCUT: (0.75, 0.10, True),
    CompetitorCounterMove.FEATURE_MATCH_BUNDLE: (0.45, 0.15, False),
    CompetitorCounterMove.TARGETED_ACCOUNT_POACH: (0.70, 0.30, False),
}


@dataclass
class AccountVulnerability:
    customer_id: str
    customer_name: str
    acv: float
    segment: str
    health_score: float
    days_to_renewal: int
    open_critical_tickets: int
    seat_utilization: float
    cvi_score: float  # 0 - 100
    vulnerability_tier: str  # CRITICAL, HIGH, MEDIUM, LOW
    primary_threat_competitor: str
    poaching_probability: float  # 0.0 - 1.0
    recommended_defense: str


@dataclass
class StrategyPayoff:
    vendor_strategy: VendorStrategy
    competitor_counter_move: CompetitorCounterMove
    projected_nrr_pct: float
    projected_gross_churn_pct: float
    retained_acv: float
    lost_acv_to_competitors: float
    vendor_payoff_score: float
    competitor_payoff_score: float


@dataclass
class EquilibriumResult:
    as_of_date: str
    assessed_accounts_count: int
    total_pipeline_acv: float
    cvi_distribution: Dict[str, int]
    payoff_matrix: List[Dict[str, Any]]
    nash_equilibrium: Dict[str, Any]
    naive_vs_game_theoretic_comparison: Dict[str, Any]
    high_risk_poaching_targets: List[Dict[str, Any]]
    sensitivity: Dict[str, Any] = field(default_factory=dict)


class GameTheoreticSimulator:
    """Calculates competitive vulnerabilities, simulates counter-moves, and solves Nash equilibria."""

    def __init__(self, competitors: Optional[List[CompetitorProfile]] = None, database_path: Optional[str] = None):
        self.competitors = competitors if competitors is not None else DEFAULT_COMPETITORS
        self.database_path = database_path

    def calculate_cvi(
        self,
        health_score: float,
        days_to_renewal: int,
        open_critical_tickets: int,
        seat_utilization: float,
        acv: float,
    ) -> Tuple[float, str, float]:
        """
        Compute Competitive Vulnerability Index (CVI) from 0 to 100.
        Higher CVI indicates an account primed for competitor poaching.
        """
        # 1. Renewal proximity component (max 30 pts)
        if days_to_renewal <= 30:
            renewal_pts = 30.0
        elif days_to_renewal <= 90:
            renewal_pts = 20.0
        elif days_to_renewal <= 180:
            renewal_pts = 10.0
        else:
            renewal_pts = 3.0

        # 2. Health & Dissatisfaction component (max 35 pts)
        # Health score 0-100 (where 100 is healthy)
        dissatisfaction = max(0.0, 100.0 - health_score)
        health_pts = (dissatisfaction / 100.0) * 35.0

        # 3. Operational friction component: tickets & low adoption (max 25 pts)
        ticket_pts = min(15.0, open_critical_tickets * 7.5)
        util_pts = max(0.0, (0.70 - seat_utilization) * 20.0) if seat_utilization < 0.70 else 0.0
        friction_pts = min(25.0, ticket_pts + util_pts)

        # 4. Target attractiveness: higher ACV attracts greater poaching effort (max 10 pts)
        acv_pts = min(10.0, (acv / 100000.0) * 10.0)

        cvi = min(100.0, max(0.0, renewal_pts + health_pts + friction_pts + acv_pts))

        if cvi >= 75.0:
            tier = "CRITICAL"
        elif cvi >= 50.0:
            tier = "HIGH"
        elif cvi >= 25.0:
            tier = "MEDIUM"
        else:
            tier = "LOW"

        # Baseline probability of competitor swooping in with buyout subsidy
        poaching_prob = round(1.0 / (1.0 + math.exp(-((cvi - 50.0) / 12.0))), 3)
        return round(cvi, 1), tier, poaching_prob

    def assess_customer_vulnerability(
        self, customer_id: str, as_of_date: Optional[date] = None
    ) -> Optional[AccountVulnerability]:
        """Assess a single customer's vulnerability to competitor poaching."""
        ref_date = as_of_date or date(2026, 8, 1)

        conn_kwargs = {"database_path": self.database_path} if self.database_path else {}
        with connect(**conn_kwargs) as conn:
            row = conn.execute(
                """
                SELECT c.customer_id, c.customer_name, c.segment, ct.annual_contract_value,
                       ct.renewal_date, ct.auto_renew
                FROM customers c
                JOIN contracts ct ON c.customer_id = ct.customer_id
                WHERE c.customer_id = ?
                """,
                (customer_id,),
            ).fetchone()

            if not row:
                return None

            acv = float(row["annual_contract_value"])
            end_date_str = str(row["renewal_date"])
            try:
                end_d = date.fromisoformat(end_date_str)
                days_to_renewal = max(0, (end_d - ref_date).days)
            except Exception:
                days_to_renewal = 90

            # Usage & health factors
            usage_row = conn.execute(
                """
                SELECT active_users, seats_purchased, feature_adoption_pct
                FROM product_usage_events
                WHERE customer_id = ? AND event_date <= ?
                ORDER BY event_date DESC LIMIT 1
                """,
                (customer_id, ref_date.isoformat()),
            ).fetchone()

            seat_util = 0.85
            health_score = 75.0
            if usage_row:
                seats = usage_row["seats_purchased"] or 1
                active = usage_row["active_users"] or 0
                seat_util = min(1.0, active / float(seats))
                adoption = usage_row["feature_adoption_pct"] or 50.0
                health_score = (seat_util * 50.0) + (adoption * 0.5)

            # Ticket counts
            ticket_row = conn.execute(
                """
                SELECT COUNT(*) as crit_count
                FROM support_tickets
                WHERE customer_id = ? AND priority = 'Critical' AND ticket_status = 'Open'
                """,
                (customer_id,),
            ).fetchone()
            crit_tickets = ticket_row["crit_count"] if ticket_row else 0

            # Check latest assessment risk score if exists
            assess_row = conn.execute(
                """
                SELECT risk_score FROM risk_assessments
                WHERE customer_id = ? AND as_of_date <= ?
                ORDER BY as_of_date DESC LIMIT 1
                """,
                (customer_id, ref_date.isoformat()),
            ).fetchone()
            if assess_row:
                # Invert risk score (100 is max risk -> 0 health)
                health_score = max(5.0, 100.0 - float(assess_row["risk_score"]))

        cvi, tier, poach_prob = self.calculate_cvi(
            health_score=health_score,
            days_to_renewal=days_to_renewal,
            open_critical_tickets=crit_tickets,
            seat_utilization=seat_util,
            acv=acv,
        )

        # Match primary threat competitor
        if acv > 100000:
            threat_comp = self.competitors[1].name  # Nexus Suite
        else:
            threat_comp = self.competitors[0].name  # ApexCloud

        # Recommend defensive playbook
        if tier == "CRITICAL":
            recom = "Immediate executive sponsor intervention + proactive multi-year price lock with migration parity clause"
        elif tier == "HIGH":
            recom = "Dedicated technical TAM dispatch to resolve open tickets and execute CS adoption review"
        elif tier == "MEDIUM":
            recom = "Standard automated renewal sequence with early-bird renewal incentive"
        else:
            recom = "Account is stable; identify expansion cross-sell opportunities"

        return AccountVulnerability(
            customer_id=customer_id,
            customer_name=row["customer_name"],
            acv=acv,
            segment=row["segment"],
            health_score=round(health_score, 1),
            days_to_renewal=days_to_renewal,
            open_critical_tickets=crit_tickets,
            seat_utilization=round(seat_util, 2),
            cvi_score=cvi,
            vulnerability_tier=tier,
            primary_threat_competitor=threat_comp,
            poaching_probability=poach_prob,
            recommended_defense=recom,
        )

    def evaluate_payoff_matrix(
        self,
        baseline_acv: float,
        vulnerable_acv: float,
        avg_cvi: float,
        assumptions: Optional[MarketAssumptions] = None,
    ) -> List[StrategyPayoff]:
        """
        Score every pair of moves (4 vendor strategies x 4 rival replies) over
        one renewal cycle. ``avg_cvi`` is the average vulnerability of the
        vulnerable accounts. Every number comes from ``MarketAssumptions`` or
        the competitor profiles, so changing either changes the result.
        """
        a = assumptions or MarketAssumptions()
        base = max(1.0, baseline_acv)
        vulnerable = min(max(0.0, vulnerable_acv), base)
        secure = base - vulnerable
        rivals = self.competitors or DEFAULT_COMPETITORS
        effectiveness = sum(c.poaching_effectiveness for c in rivals) / len(rivals)
        aggressiveness = sum(c.aggressiveness for c in rivals) / len(rivals)
        subsidy = max(c.migration_subsidy_pct for c in rivals)
        inherent_loss = a.loss_at_full_vulnerability * min(1.0, max(0.0, avg_cvi / 100.0))

        payoffs: List[StrategyPayoff] = []
        for v_strat in VendorStrategy:
            price_all, price_vulnerable, program_cost, secure_loss = 1.0, 1.0, 0.0, 0.0
            loss = inherent_loss
            if v_strat == VendorStrategy.PRICE_INCREASE:
                price_all = 1.0 + a.price_increase
                loss = inherent_loss + a.price_increase_extra_loss
                secure_loss = a.price_increase * a.price_sensitivity
            elif v_strat == VendorStrategy.DEFENSIVE_DISCOUNT:
                price_vulnerable = 1.0 - a.discount
                loss = inherent_loss * (1.0 - a.discount_effect)
            elif v_strat == VendorStrategy.WHITE_GLOVE_EXPANSION:
                program_cost = a.white_glove_cost * vulnerable
                loss = inherent_loss * (1.0 - a.white_glove_effect)

            for c_move in CompetitorCounterMove:
                reach, campaign_cost, discount_offered = RIVAL_MOVES[c_move]
                # A rival that competes on price wins more accounts from a vendor who just raised it.
                if c_move == CompetitorCounterMove.AGGRESSIVE_UNDERCUT and v_strat == VendorStrategy.PRICE_INCREASE:
                    reach *= 1.5
                lost_vulnerable = vulnerable * min(1.0, loss * reach * effectiveness)
                lost_secure = secure * secure_loss
                lost = lost_vulnerable + lost_secure
                realized = (
                    (vulnerable - lost_vulnerable) * price_vulnerable + (secure - lost_secure)
                ) * price_all - program_cost

                # Rivals keep what they win minus the discount they gave, and pay for the
                # campaign. A more aggressive rival is more willing to spend.
                kept = lost_vulnerable * (1.0 - (subsidy if discount_offered else 0.0))
                rival_cost = campaign_cost * vulnerable * (1.0 - aggressiveness)

                payoffs.append(
                    StrategyPayoff(
                        vendor_strategy=v_strat,
                        competitor_counter_move=c_move,
                        projected_nrr_pct=round(realized / base * 100.0, 1),
                        projected_gross_churn_pct=round(lost / base * 100.0, 1),
                        retained_acv=round(base - lost, 2),
                        lost_acv_to_competitors=round(lost_vulnerable, 2),
                        vendor_payoff_score=round(realized / base * 100.0, 3),
                        competitor_payoff_score=round((kept - rival_cost) / base * 100.0, 3),
                    )
                )
        return payoffs

    def strategy_sensitivity(
        self, baseline_acv: float, vulnerable_acv: float, avg_cvi: float
    ) -> Dict[str, Any]:
        """
        Re-solve the game with each uncertain assumption at half, as written and
        one and a half times. Shows how far the answer depends on guesses.
        """
        wins = {v.value: 0 for v in VendorStrategy}
        base = MarketAssumptions()
        for scales in product((0.5, 1.0, 1.5), repeat=len(UNCERTAIN_ASSUMPTIONS)):
            varied = replace(
                base,
                **{name: min(1.0, getattr(base, name) * k) for name, k in zip(UNCERTAIN_ASSUMPTIONS, scales)},
            )
            payoffs = self.evaluate_payoff_matrix(baseline_acv, vulnerable_acv, avg_cvi, varied)
            wins[self.solve_nash_equilibrium(payoffs)["optimal_vendor_strategy"]] += 1
        total = sum(wins.values())
        return {
            "scenarios": total,
            "share_pct": {k: round(100.0 * n / total, 1) for k, n in wins.items()},
        }

    def solve_nash_equilibrium(self, payoffs: List[StrategyPayoff]) -> Dict[str, Any]:
        """
        Identify Pure or Minimax Nash Equilibrium from the strategic matrix.
        """
        # Group by vendor strategy to find best response for each player
        vendor_strats = list(VendorStrategy)
        comp_moves = list(CompetitorCounterMove)

        # Build matrix lookup
        payoff_lookup: Dict[Tuple[VendorStrategy, CompetitorCounterMove], StrategyPayoff] = {
            (p.vendor_strategy, p.competitor_counter_move): p for p in payoffs
        }

        # Find competitor best response to each vendor strategy (max comp_utility)
        comp_best_responses: Dict[VendorStrategy, CompetitorCounterMove] = {}
        for vs in vendor_strats:
            best_cm = max(comp_moves, key=lambda cm: payoff_lookup[(vs, cm)].competitor_payoff_score)
            comp_best_responses[vs] = best_cm

        # Find vendor best response to each competitor counter move (max vendor_utility)
        vendor_best_responses: Dict[CompetitorCounterMove, VendorStrategy] = {}
        for cm in comp_moves:
            best_vs = max(vendor_strats, key=lambda vs: payoff_lookup[(vs, cm)].vendor_payoff_score)
            vendor_best_responses[cm] = best_vs

        # Check for pure Nash equilibrium: (vs*, cm*) where vs* is BR to cm* AND cm* is BR to vs*
        pure_nash = None
        for vs in vendor_strats:
            cm = comp_best_responses[vs]
            if vendor_best_responses[cm] == vs:
                pure_nash = payoff_lookup[(vs, cm)]
                break

        # If no pure equilibrium, take Minimax robust strategy
        if not pure_nash:
            # Vendor minimizes worst-case loss across competitor moves
            worst_cases = {}
            for vs in vendor_strats:
                worst_case = min(payoff_lookup[(vs, cm)].vendor_payoff_score for cm in comp_moves)
                worst_cases[vs] = worst_case
            optimal_vs = max(worst_cases, key=worst_cases.get)
            expected_cm = comp_best_responses[optimal_vs]
            pure_nash = payoff_lookup[(optimal_vs, expected_cm)]
            eq_type = "Minimax-Robust Equilibrium"
        else:
            eq_type = "Pure-Strategy Nash Equilibrium"

        return {
            "equilibrium_type": eq_type,
            "optimal_vendor_strategy": pure_nash.vendor_strategy.value,
            "expected_competitor_counter_move": pure_nash.competitor_counter_move.value,
            "projected_nrr_pct": pure_nash.projected_nrr_pct,
            "projected_gross_churn_pct": pure_nash.projected_gross_churn_pct,
            "expected_lost_acv": pure_nash.lost_acv_to_competitors,
            "strategic_rationale": (
                f"When the vendor chooses '{pure_nash.vendor_strategy.value}', the competitor's best reply is "
                f"'{pure_nash.competitor_counter_move.value}'. "
                + (
                    "Neither side can improve its own payoff by switching alone."
                    if eq_type.startswith("Pure")
                    else "No pure equilibrium exists, so this is the strategy with the best worst case."
                )
            ),
        }

    def run_portfolio_simulation(self, as_of_date: Optional[date] = None) -> EquilibriumResult:
        """Run complete game-theoretic market simulation across all portfolio accounts."""
        ref_date = as_of_date or date(2026, 8, 1)

        conn_kwargs = {"database_path": self.database_path} if self.database_path else {}
        with connect(**conn_kwargs) as conn:
            rows = conn.execute("SELECT customer_id FROM customers").fetchall()
            customer_ids = [r["customer_id"] for r in rows]

        vulnerabilities: List[AccountVulnerability] = []
        for cid in customer_ids:
            vuln = self.assess_customer_vulnerability(cid, ref_date)
            if vuln:
                vulnerabilities.append(vuln)

        total_acv = sum(v.acv for v in vulnerabilities)
        vulnerable_accounts = [v for v in vulnerabilities if v.vulnerability_tier in ("CRITICAL", "HIGH")]
        vulnerable_acv = sum(v.acv for v in vulnerable_accounts)
        avg_cvi = sum(v.cvi_score * v.acv for v in vulnerable_accounts) / max(1.0, vulnerable_acv)

        cvi_dist = {
            "CRITICAL": sum(1 for v in vulnerabilities if v.vulnerability_tier == "CRITICAL"),
            "HIGH": sum(1 for v in vulnerabilities if v.vulnerability_tier == "HIGH"),
            "MEDIUM": sum(1 for v in vulnerabilities if v.vulnerability_tier == "MEDIUM"),
            "LOW": sum(1 for v in vulnerabilities if v.vulnerability_tier == "LOW"),
        }

        # Calculate strategic payoffs
        payoffs = self.evaluate_payoff_matrix(total_acv, vulnerable_acv, avg_cvi)
        nash = self.solve_nash_equilibrium(payoffs)

        # Naive static projection vs game-theoretic reality
        # Naive model: assumes Price Increase generates pure +15% expansion with zero competitor reaction (0.5% base churn)
        naive_nrr = 115.0
        naive_churn = 0.5
        naive_acv = total_acv * 1.15

        # Find price hike scenario under competitor aggressive undercut
        price_hike_undercut = next(
            p for p in payoffs
            if p.vendor_strategy == VendorStrategy.PRICE_INCREASE
            and p.competitor_counter_move == CompetitorCounterMove.AGGRESSIVE_UNDERCUT
        )

        actual_eq_nrr = nash["projected_nrr_pct"]
        actual_eq_churn = nash["projected_gross_churn_pct"]
        unmodeled_churn_gap = round(price_hike_undercut.projected_gross_churn_pct - naive_churn, 1)
        overestimated_revenue = round(naive_acv - (total_acv * (actual_eq_nrr / 100.0)), 2)

        comparison = {
            "naive_static_nrr_pct": naive_nrr,
            "naive_assumed_churn_pct": naive_churn,
            "price_increase_retaliation_churn_pct": price_hike_undercut.projected_gross_churn_pct,
            "game_theoretic_equilibrium_nrr_pct": actual_eq_nrr,
            "game_theoretic_equilibrium_churn_pct": actual_eq_churn,
            "unmodeled_competitor_churn_gap_pct": unmodeled_churn_gap,
            "blindspot_revenue_at_risk": overestimated_revenue,
            "critical_insight": (
                "Static planning assumes zero rival reaction to pricing moves. "
                "If prices are hiked unilaterally, rival migration subsidies spike churn to "
                f"{price_hike_undercut.projected_gross_churn_pct}%, creating a {unmodeled_churn_gap}% blindspot. "
                f"Under these assumptions '{nash['optimal_vendor_strategy']}' is the vendor's best move once a rival's reply is priced in."
            ),
        }

        # High risk targets sorted by CVI
        high_risk_sorted = sorted(vulnerable_accounts, key=lambda v: v.cvi_score, reverse=True)[:5]
        targets_export = [
            {
                "customer_id": t.customer_id,
                "customer_name": t.customer_name,
                "acv": t.acv,
                "cvi_score": t.cvi_score,
                "vulnerability_tier": t.vulnerability_tier,
                "days_to_renewal": t.days_to_renewal,
                "open_critical_tickets": t.open_critical_tickets,
                "primary_threat_competitor": t.primary_threat_competitor,
                "poaching_probability": t.poaching_probability,
                "recommended_defense": t.recommended_defense,
            }
            for t in high_risk_sorted
        ]

        return EquilibriumResult(
            as_of_date=ref_date.isoformat(),
            assessed_accounts_count=len(vulnerabilities),
            total_pipeline_acv=round(total_acv, 2),
            cvi_distribution=cvi_dist,
            payoff_matrix=[
                {
                    "vendor_strategy": p.vendor_strategy.value,
                    "competitor_counter_move": p.competitor_counter_move.value,
                    "projected_nrr_pct": p.projected_nrr_pct,
                    "projected_gross_churn_pct": p.projected_gross_churn_pct,
                    "retained_acv": p.retained_acv,
                    "lost_acv_to_competitors": p.lost_acv_to_competitors,
                    "vendor_payoff_score": p.vendor_payoff_score,
                    "competitor_payoff_score": p.competitor_payoff_score,
                }
                for p in payoffs
            ],
            nash_equilibrium=nash,
            naive_vs_game_theoretic_comparison=comparison,
            high_risk_poaching_targets=targets_export,
            sensitivity=self.strategy_sensitivity(total_acv, vulnerable_acv, avg_cvi),
        )
