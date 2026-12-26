"""Transport-independent request router for the decision engine.

The same ``handle_request`` function serves two hosts:

* ``backend_api.py`` wraps it in a small local HTTP server.
* The public website loads this package into Pyodide (Python compiled to
  WebAssembly) inside a browser worker and calls ``handle_request`` directly.

Because both hosts call this one function, the numbers on the website are
produced by the same Python code that the pytest suite checks.

Every assessment is evaluated as of ``REFERENCE_DATE`` (the date the synthetic
portfolio was generated for). Using the wall-clock date would let renewal
countdowns drift past zero as real time passes and the demo would quietly
change its answers from one day to the next.
"""

from __future__ import annotations

from dataclasses import asdict
from datetime import date
import json
import os
from pathlib import Path
from typing import Any

from decision_intelligence.causal import (
    CausalDAG,
    StructuralCausalModel,
    analyze_customer_causality,
    extract_customer_causal_state,
)
from decision_intelligence.database import DEFAULT_DATABASE_PATH, connect
from decision_intelligence.dispatch import dispatch_action, list_dispatch_history
from decision_intelligence.gametheory import DEFAULT_COMPETITORS, GameTheoreticSimulator
from decision_intelligence.generate_data import REFERENCE_DATE
from decision_intelligence.ingest_stream import (
    ingest_contract_event,
    ingest_support_ticket,
    ingest_usage_event,
)
from decision_intelligence.planner import plan_interventions
from decision_intelligence.policy import get_active_policy
from decision_intelligence.replay import TimeTravelReplayEngine
from decision_intelligence.risk_engine import assess_all_customers, assess_customer, simulate_customer

ENGINE_VERSION = "Deterministic Evidence Risk Engine v0.3.0"

REPLAY_INTERVENTIONS = (
    "resolve_critical_tickets",
    "seat_enablement_sprint",
    "contract_extension",
    "comprehensive_playbook",
)

DISPATCH_CHANNELS = [
    {
        "channel": "webhook",
        "description": "HTTP POST webhook event to an external endpoint (Zapier, n8n, Make, custom gateway)",
        "required_fields": ["customer_id"],
        "optional_fields": ["destination", "action_id", "action_text", "simulate", "custom_data"],
    },
    {
        "channel": "slack",
        "description": "Slack Block Kit formatted alert to a CS / renewal team channel",
        "required_fields": ["customer_id"],
        "optional_fields": ["destination", "action_id", "action_text", "simulate"],
    },
    {
        "channel": "crm_task",
        "description": "Structured renewal task for a CRM / Linear / Jira",
        "required_fields": ["customer_id"],
        "optional_fields": ["destination", "action_id", "action_text", "owner", "simulate"],
    },
    {
        "channel": "email",
        "description": "Risk alert email to the account team",
        "required_fields": ["customer_id"],
        "optional_fields": ["destination", "action_text", "simulate"],
    },
]


class ApiError(Exception):
    def __init__(self, message: str, status: int = 400) -> None:
        super().__init__(message)
        self.status = status


def _one(query: dict[str, Any], *names: str) -> str | None:
    for name in names:
        value = query.get(name)
        if isinstance(value, list):
            value = value[0] if value else None
        if value not in (None, ""):
            return str(value)
    return None


def _require(value: Any, name: str) -> Any:
    if value in (None, ""):
        raise ApiError(f"Missing '{name}' parameter", 400)
    return value


def _customer_exists(customer_id: str, database_path: str | Path) -> None:
    with connect(database_path) as conn:
        row = conn.execute("SELECT 1 FROM customers WHERE customer_id = ?", (customer_id,)).fetchone()
    if row is None:
        raise ApiError(f"Customer '{customer_id}' not found", 404)


def _infer_event_type(event_data: dict[str, Any]) -> str:
    if "active_users" in event_data or "sessions" in event_data:
        return "usage"
    if "priority" in event_data or "ticket_summary" in event_data or "ticket_status" in event_data:
        return "ticket"
    if "annual_contract_value" in event_data or "contract_status" in event_data:
        return "contract"
    raise ApiError("Could not infer event_type; specify 'event_type': 'usage' | 'ticket' | 'contract'", 400)


def route(
    method: str,
    path: str,
    query: dict[str, Any] | None = None,
    body: dict[str, Any] | None = None,
    *,
    as_of: date = REFERENCE_DATE,
    database_path: str | Path | None = None,
) -> Any:
    """Return the JSON-serialisable payload for one API call or raise ApiError."""

    method = method.upper()
    query = query or {}
    body = body or {}
    # EDS_DATABASE_PATH lets tests (and anyone experimenting) point the API at
    # a scratch copy instead of mutating the shipped demo database.
    db = database_path or os.environ.get("EDS_DATABASE_PATH") or DEFAULT_DATABASE_PATH

    if method == "GET":
        if path == "/api/health":
            with connect(db) as conn:
                customers = conn.execute("SELECT COUNT(*) FROM customers").fetchone()[0]
                contracts = conn.execute("SELECT COUNT(*) FROM contracts").fetchone()[0]
            return {
                "status": "ok",
                "system": "Enterprise Decision Simulator",
                "database": "SQLite",
                "active_database_path": str(db),
                "customers_count": customers,
                "contracts_count": contracts,
                "engine": ENGINE_VERSION,
                "as_of": as_of.isoformat(),
            }
        if path == "/api/customers":
            results = assess_all_customers(as_of, db)
            return {"as_of": as_of.isoformat(), "total": len(results), "customers": results}
        if path == "/api/customer":
            cid = _require(_one(query, "id"), "id")
            _customer_exists(cid, db)
            return assess_customer(cid, as_of, db)
        if path == "/api/planner":
            return plan_interventions(
                available_hours=120.0,
                available_budget=50000.0,
                support_slots=10,
                enablement_slots=10,
                as_of=as_of,
                database_path=db,
            )
        if path == "/api/policy":
            version, policy = get_active_policy(db)
            return {"version": version, "policy": policy}
        if path == "/api/causal/graph":
            return CausalDAG().to_dict()
        if path == "/api/causal/customer":
            cid = _require(_one(query, "id"), "id")
            _customer_exists(cid, db)
            return analyze_customer_causality(cid, as_of, db)
        if path == "/api/replay/customer":
            cid = _require(_one(query, "id"), "id")
            _customer_exists(cid, db)
            engine = TimeTravelReplayEngine(db)
            return {
                "customer_id": cid,
                "checkpoints": [asdict(cp) for cp in engine.replay_factual_trajectory(cid)],
                "events": [asdict(e) for e in engine.get_customer_event_stream(cid)],
            }
        if path == "/api/gametheory/competitors":
            return {
                "competitors_count": len(DEFAULT_COMPETITORS),
                "competitors": [asdict(c) for c in DEFAULT_COMPETITORS],
            }
        if path == "/api/gametheory/vulnerability":
            cid = _require(_one(query, "id"), "id")
            vuln = GameTheoreticSimulator(database_path=str(db)).assess_customer_vulnerability(cid, as_of)
            if not vuln:
                raise ApiError(f"Customer '{cid}' not found", 404)
            return asdict(vuln)
        if path == "/api/gametheory/equilibrium":
            return asdict(GameTheoreticSimulator(database_path=str(db)).run_portfolio_simulation(as_of))
        if path == "/api/dispatch/channels":
            return {"supported_channels": DISPATCH_CHANNELS}
        if path == "/api/dispatch/history":
            cid = _one(query, "customer_id", "id")
            try:
                limit = min(500, max(1, int(_one(query, "limit") or 50)))
            except ValueError:
                limit = 50
            history = list_dispatch_history(customer_id=cid, limit=limit, database_path=db)
            return {"total": len(history), "customer_id": cid, "dispatches": history}

    if method == "POST":
        if path == "/api/simulate":
            recovery = int(float(body.get("usage_recovery_pct", 50)))
            kwargs = {
                "usage_recovery_pct": recovery,
                "resolve_critical": bool(body.get("resolve_critical", False)),
                "renewal_extension_days": int(body.get("renewal_extension_days", 0)),
                "database_path": db,
            }
            cid = body.get("customer_id")
            try:
                if cid:
                    _customer_exists(cid, db)
                    return simulate_customer(cid, as_of, **kwargs)
                with connect(db) as conn:
                    ids = [r[0] for r in conn.execute("SELECT customer_id FROM customers ORDER BY customer_id")]
                sims = [simulate_customer(i, as_of, **kwargs) for i in ids]
            except ValueError as exc:
                raise ApiError(str(exc), 400) from exc
            return {"total": len(sims), "simulations": sims}
        if path == "/api/causal/counterfactual":
            cid = _require(body.get("customer_id"), "customer_id")
            _customer_exists(cid, db)
            interventions = body.get("interventions") or {}
            if not isinstance(interventions, dict):
                raise ApiError("'interventions' must be an object of node -> value", 400)
            _, policy = get_active_policy(db)
            state = extract_customer_causal_state(cid, as_of, db, policy)
            try:
                return StructuralCausalModel(policy=policy).counterfactual_query(state, interventions)
            except (KeyError, ValueError) as exc:
                raise ApiError(f"Invalid intervention: {exc}", 400) from exc
        if path == "/api/replay/branch":
            cid = _require(body.get("customer_id"), "customer_id")
            branch_date = _require(body.get("branch_date"), "branch_date")
            _customer_exists(cid, db)
            intervention_type = body.get("intervention_type", "resolve_critical_tickets")
            if intervention_type not in REPLAY_INTERVENTIONS:
                raise ApiError(
                    f"Unknown intervention_type '{intervention_type}'. Use one of: {', '.join(REPLAY_INTERVENTIONS)}", 400
                )
            try:
                return TimeTravelReplayEngine(db).branch_counterfactual_trajectory(
                    cid,
                    branch_date,
                    intervention_type,
                    body.get("intervention_params") or {},
                )
            except ValueError as exc:
                raise ApiError(str(exc), 400) from exc
        if path in ("/api/gametheory/simulate", "/api/gametheory/equilibrium"):
            return asdict(GameTheoreticSimulator(database_path=str(db)).run_portfolio_simulation(as_of))
        if path == "/api/events/ingest":
            event_type = str(body.get("event_type", "")).lower()
            event_data = body.get("payload", body)
            if not isinstance(event_data, dict):
                raise ApiError("'payload' must be an object", 400)
            event_type = event_type or _infer_event_type(event_data)
            try:
                if event_type in ("usage", "telemetry"):
                    return asdict(ingest_usage_event(event_data, database_path=db, as_of=as_of))
                if event_type in ("ticket", "support"):
                    return asdict(ingest_support_ticket(event_data, database_path=db, as_of=as_of))
                if event_type in ("contract", "renewal"):
                    return asdict(ingest_contract_event(event_data, database_path=db, as_of=as_of))
            except ValueError as exc:
                raise ApiError(str(exc), 400) from exc
            raise ApiError(f"Unsupported event_type '{event_type}'", 400)
        if path == "/api/dispatch/action":
            cid = _require(body.get("customer_id"), "customer_id")
            try:
                record = dispatch_action(
                    customer_id=cid,
                    channel=body.get("channel", "slack"),
                    destination=body.get("destination"),
                    action_id=body.get("action_id"),
                    action_text=body.get("action_text"),
                    owner=body.get("owner"),
                    simulate=body.get("simulate", True),
                    custom_data=body.get("custom_data"),
                    database_path=db,
                    as_of=as_of,
                )
            except ValueError as exc:
                raise ApiError(str(exc), 400) from exc
            return asdict(record)

    raise ApiError(f"Endpoint not found: {method} {path}", 404)


def handle_request(
    method: str,
    path: str,
    query: dict[str, Any] | None = None,
    body: dict[str, Any] | None = None,
    **kwargs: Any,
) -> tuple[int, Any]:
    """Like ``route`` but never raises: returns ``(status, payload)``."""
    try:
        return 200, route(method, path, query, body, **kwargs)
    except ApiError as exc:
        return exc.status, {"error": str(exc)}
    except Exception as exc:  # pragma: no cover - defensive
        return 500, {"error": f"Internal engine error: {type(exc).__name__}: {exc}"}


def handle_json(method: str, path: str, query_json: str = "{}", body_json: str = "{}") -> str:
    """String-in / string-out entry point used by the browser worker."""
    status, payload = handle_request(method, path, json.loads(query_json or "{}"), json.loads(body_json or "{}"))
    return json.dumps({"status": status, "body": payload}, default=str)
