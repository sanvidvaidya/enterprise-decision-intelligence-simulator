# Architecture

Two parts share one set of scoring rules.

```mermaid
flowchart LR
    CSV[Sample data or your CSV] --> TS[TypeScript scorer]
    TS --> QUICK[Overview, Cockpit, Portfolio, Scenario Lab, Scoring Rules]
    EXTRACTS[Five generated CSV extracts] --> VALIDATE[Validation rules]
    VALIDATE -->|errors| ISSUES[Quality issue register]
    VALIDATE -->|clean| STORE[(SQLite)]
    STORE --> PY[Python package]
    PY --> ROUTER[JSON router in api.py]
    ROUTER -->|Pyodide in the browser| ADVANCED[Causes, Event Replay, Game Theory, Alerts]
    ROUTER -->|backend_api.py on your machine| LOCAL[Local JSON API]
    TS <-->|parity check on all 30 sample accounts| PY
```

## How the parts work

1. `generate_data.py` writes five reproducible extracts. `ingestion.py` validates them and loads only the files whose SHA-256 changed.
2. `risk_engine.py` scores an account from its contract, last two months of usage and open tickets. It returns the score, the factors and the record IDs behind each one. `frontend/src/lib/riskEngine.ts` applies the same rules on the quick screens.
3. `causal.py`, `replay.py` and `gametheory.py` build on that score. `ingest_stream.py` and `dispatch.py` write an event, rescore the account and prepare a message.
4. `policy.py`, `planner.py` and `workflow.py` hold versioned rules, capacity plans, actions and decisions. They have tests, and only the active policy and a fixed-size plan are readable through the API. The website has no screen for them.
5. `scripts/build_web_engine.py` packs the package and a sample database into `engine.zip`. The website loads that file by its fingerprint, so the page and the engine always match.

## Trust boundaries

- The website has no server. Files you load, your signing key and the change log stay in your browser.
- Extracts reach the operational tables only after validation passes, in one transaction.
- Scenarios never change usage, ticket or contract records.
- In Python, a policy draft needs an approver with a different name from its author. On the website, a rule change needs signatures from two different keys.
- `backend_api.py` listens on your own machine and has no sign-in. It refuses posts from other websites. Do not expose it to the internet.
