# Game-Theoretic Competitor Counter-Moves & Market Equilibrium

Traditional SaaS pricing, renewal, and retention models assume passive markets: they assume that when an enterprise hikes pricing by 15% or restricts discounting, competitors stand idle.

In reality, enterprise SaaS markets behave as dynamic oligopolies. Competitors actively track renewal cycles, identify disaffected accounts, and deploy migration buyout credits to poach vulnerable clients.

The **Game-Theoretic Competitor Counter-Moves & Dynamic Market Equilibrium Engine** (`src/decision_intelligence/gametheory.py`) plays out a small game between one vendor strategy and one rival reply, and scores how exposed each account is.

---

## 1. Competitive Vulnerability Index (CVI)

The CVI scores account poaching vulnerability from 0 to 100 based on four deterministic pillars:

1. **Renewal Proximity (Max 30 pts):** Accounts within 30 or 90 days of contract renewal are prime targets for competitor migration campaigns.
2. **Dissatisfaction Deficit (Max 35 pts):** Inverted health score reflecting engagement and product satisfaction.
3. **Operational Friction (Max 25 pts):** Open Critical support tickets and sub-70% seat adoption.
4. **Target Attractiveness (Max 10 pts):** High-ACV accounts attract disproportionate rival poaching investment and executive sponsorship.

### Vulnerability Tiers & Recommended Defenses
- **CRITICAL (CVI >= 75):** Immediate executive sponsor intervention + proactive multi-year price lock with migration parity protection.
- **HIGH (50 <= CVI < 75):** Technical TAM dispatch to resolve open tickets and execute CS adoption review.
- **MEDIUM (25 <= CVI < 50):** Standard automated renewal sequence with early-bird renewal incentive.
- **LOW (CVI < 25):** Account is stable; pursue expansion cross-sell.

---

## 2. Strategic Payoff Matrix (4x4)

The engine scores every pair of 4 vendor strategies and 4 rival replies. For each pair it works out how much contract value is lost, what the strategy costs, and what the rival keeps after its own discount and campaign cost. The numbers come from two places anyone can edit in `gametheory.py`: `MarketAssumptions` and the three competitor profiles. They are guesses, not measurements. Run `GET /api/gametheory/equilibrium` for the current matrix.

---

## 3. Finding the answer, and how much to trust it

The solver looks for a pure Nash equilibrium, where neither side gains by switching alone. If there is none, it picks the strategy with the best worst case (minimax).

`strategy_sensitivity` then solves the game 243 more times with each uncertain assumption at half, as written, and one and a half times. If the winner changes often, the answer depends on the guesses and should not be relied on. Tests check that each of the four strategies wins under some market, and that weaker rivals take less.

---

## 4. REST API Endpoints

- `GET /api/gametheory/competitors`: Lists competitor profiles and behavioral archetypes (Price Disruptor, Suite Bundler, Cloud Challenger).
- `GET /api/gametheory/vulnerability?id=CUS-020`: Detailed CVI analysis, renewal proximity, threat competitor, and defensive playbook.
- `GET /api/gametheory/equilibrium`: Full portfolio equilibrium report including one price rise compared before and after the rival's best reply.
- `POST /api/gametheory/simulate`: Returns the same report as `/equilibrium`. It takes no parameters.
