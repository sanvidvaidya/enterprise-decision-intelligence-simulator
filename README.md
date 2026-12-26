# Enterprise Decision Simulator

Hi, I am Sanvid and I built this renewal decision system for subscription software businesses. It works on four kinds of records (CRM accounts, contracts, product usage and support tickets) to answer three practical questions:

1. Which enterprise accounts are most likely to cancel their contracts?
2. What specific facts in the data prove they are at risk?
3. What should the customer success team do right now to protect the revenue?

Every score in this app comes from clear, documented formulas. Every risk point comes from a rule you can read, and the account screens show which records triggered it. There is no machine learning model.

---

## The Simple Explanation: What This Is and How I Built It

If you run a subscription software company with 100 enterprise customers, your revenue depends on those customers renewing their contracts every year. When a customer leaves, it is called churn. Churn destroys company value faster than almost anything else in business.

Most companies handle renewal risk in one of two flawed ways:
- They ask the account managers. Account managers are naturally optimistic and often report that a client is happy right up until the client cancels.
- They buy a predictive AI tool. The tool shows a dashboard with an alert saying an account has an "82% churn probability." But when the sales director asks why the score is 82% and what specific action will save the account, the tool cannot explain itself. It is finding correlations in the data, not real causes.

### How I built this system to fix that
I wanted a system that works like an aircraft flight simulator for business decisions:

1. **Four data sources:** The sample data models accounts from the CRM, legal contract dates and values, daily product usage numbers (like how many employees actually logged in this month), and open support tickets.
2. **Transparent scoring rules:** Instead of a neural network, the app uses clear business logic. For example: if a customer has an active contract expiring in under 60 days, their daily user logins dropped by more than 30%, and they have two unresolved high-priority bugs, their risk points go up. You can see the math for every single point.
3. **A what-if testing lab:** Before spending time or money, team leads can test interventions in a sandbox. You can simulate what happens to an account risk score if engineering resolves their open tickets this week and the customer agrees to a contract extension.
4. **Causal reasoning:** People often confuse correlation with cause. For example, customers who cancel often submit fewer support tickets simply because they stopped caring, not because having fewer tickets is good. I added a 9-node Causal Graph based on Judea Pearl's do-calculus. It separates what a change would do directly from what flows through other factors. The graph and its weights are my assumptions, written in code where anyone can read and challenge them.
5. **A game room for competitor reactions:** When you offer a customer a discount or extra services, competitors often react with their own counter-offers. The app uses a small game-theory model (Nash equilibrium, with minimax as a fallback) to show how a plan changes once a rival replies.

---

## The Business Problem: Why This Matters to a Company

In enterprise software, Net Revenue Retention (NRR) is the single biggest factor that determines what a company is worth to investors. If a company with $50 million in annual subscription revenue loses just 5% more customers each year to preventable churn, it loses millions in recurring cash flow and tens of millions in enterprise valuation.

Here is why this tool solves real operational problems:
- **Staff hours and budgets are limited:** An account team cannot give VIP treatment to every single customer. The simulator includes a Capacity-Aware Planner. You tell it how many hours your team has this week, how many technical escalation slots are open, and what budget you have. It picks the group of accounts that protects the most contract revenue within those limits. This lives in the Python package and its tests.
- **Rules need governance:** You cannot let individual employees quietly change risk formulas to make their accounts look better. The Python package includes maker-checker policy controls. One person proposes a rule change, the app shows how many millions of dollars across the customer portfolio will shift risk categories, and a second authorized person has to review and approve the change before it goes live.
- **Teams need to replay history:** When an account cancels unexpectedly, executives want a post-mortem. The app includes event time-travel. You can rewind an account to any past month, see what the numbers were on that exact day without any hindsight bias, and test what would have happened if the team had stepped in earlier.

---

## What you can check on the live site

Live site: https://enterprise-decision-intelligence-simulator.sanvidvaidya.workers.dev

The website has two engines, and it tells you which one is running.

**The quick screens (Overview, Cockpit, Portfolio, Scenario Lab, Governance)** score accounts in TypeScript inside your browser. This is the part you can point at your own CSV files.

**The advanced screens (Causal DAG, Event Replay, Game Theory, Dispatch Hub)** run the actual Python package from `src/decision_intelligence`. The site downloads Pyodide (Python compiled to WebAssembly) and a ZIP of the package plus a sample SQLite database, then calls the same JSON router that `backend_api.py` serves locally. There is no server behind it and no saved answer it can fall back to. If Python fails to load, the screen shows an error instead of fake numbers.

To check this yourself, click the green **Python ready** chip in the header:

- **Parity check** scores all 30 sample accounts again in Python and compares the score, risk level and every factor with the TypeScript result.
- **Fingerprint** shows a SHA-256 hash of the Python files your browser is running. Run `python scripts/build_web_engine.py` on a clone and compare it with `frontend/public/engine/manifest.json`. CI fails if the two drift apart.

What each advanced screen does:

- **Causal DAG.** A hand-written 9-node graph of how tickets, adoption, seat use and sponsorship feed risk. Pick a change (for example, close the open critical tickets) and the engine runs Pearl's three steps: infer the account's unexplained variation, apply the change, recompute everything downstream. The weights are my modelling assumptions written in `causal.py`. They are not learned from data.
- **Event Replay.** Rebuilds an account's score for each month using only records dated on or before that month, then replays the same months with one intervention applied.
- **Game Theory.** A 4x4 game between our renewal strategy and a rival's counter-move, scored across the sample portfolio, with the pure-strategy Nash equilibrium (or minimax when none exists). The three rivals are invented archetypes.
- **Dispatch Hub.** Writes a support ticket, usage update or contract change into the in-browser database, rescores the account, and builds the Slack, webhook, CRM or email payload a team would send. It never sends anything.

## What this is not

I want to be straight about the limits, because anyone can open the code:

- All 30 accounts are synthetic, generated from a fixed seed. Nothing here has been validated on a real customer base.
- Risk points, causal weights and competitor parameters are written by hand. There is no trained model, and I make no accuracy claim about real churn.
- The in-browser database lives in one tab and resets when you reload. Files you upload stay on the TypeScript screens; the Python screens keep using the sample data and say so.
- The policy approval flow (`policy.py`) and the capacity planner (`planner.py`) exist in Python and are covered by tests. The website's Governance screen is a TypeScript view, not the Python approval workflow.

## Run it yourself

You need Python 3.11+, Node 22 and Git.

```bash
git clone https://github.com/sanvidvaidya/enterprise-decision-intelligence-simulator.git
cd enterprise-decision-intelligence-simulator
python -m venv .venv
source .venv/bin/activate        # Windows: .\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

Python tests (69 at the time of writing):

```bash
pytest
```

Website, including the tests that boot the real engine ZIP under Pyodide and compare it with TypeScript:

```bash
cd frontend
npm ci
npm test
npm run dev
```

Local JSON API, same routes the website uses:

```bash
PYTHONPATH=src python backend_api.py --port 8002
curl http://127.0.0.1:8002/api/health
```

If you change anything in `src/decision_intelligence`, rebuild the browser bundle with `python scripts/build_web_engine.py`.

---

## License

This project is licensed under the MIT License. See [LICENSE](LICENSE) for details.
