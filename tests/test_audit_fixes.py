"""Regression tests for mistakes found in the December 2026 audit. No pandas needed."""

from datetime import date
from io import BytesIO
import json

import pytest

from backend_api import DecisionSimulatorAPIHandler
from decision_intelligence.api import handle_request
from decision_intelligence.causal import StructuralCausalModel
from decision_intelligence.replay import TimeTravelReplayEngine

ACCOUNTS = [f"CUS-{n:03d}" for n in range(1, 31)]


@pytest.fixture
def api(isolate_api_database, tmp_path):
    db = tmp_path / "scratch.db"
    db.write_bytes(isolate_api_database.read_bytes())

    def call(method, path, query=None, body=None):
        return handle_request(method, path, query, body, database_path=db)

    call.db = db
    return call


def test_causes_add_up_to_the_score_of_every_account(api):
    scored = {c["customer"]["customer_id"]: c for c in api("GET", "/api/customers")[1]["customers"]}
    assert sorted(scored) == ACCOUNTS
    for cid in ACCOUNTS:
        _, analysis = api("GET", "/api/causal/customer", {"id": cid})
        causes = analysis["root_cause_attributions"]
        assert {c["node_name"]: c["causal_points"] for c in causes} == {
            f["name"]: f["points"] for f in scored[cid]["factors"]
        }, cid
        assert min(100, sum(c["causal_points"] for c in causes)) == scored[cid]["risk_score"], cid
        assert analysis["baseline_state"]["renewal_risk_score"] == scored[cid]["risk_score"], cid
        if causes:
            assert sum(c["percentage_of_risk"] for c in causes) == pytest.approx(100, abs=0.3)


def _branch(api, cid, kind, params=None, start="2026-03-01"):
    _, result = api("POST", "/api/replay/branch", body={
        "customer_id": cid, "branch_date": start, "intervention_type": kind, "intervention_params": params or {},
    })
    return result["trajectory_comparison"]


def test_replay_interventions_do_only_what_their_label_says(api):
    for cid in ACCOUNTS:
        checkpoints = {c["checkpoint_date"]: c for c in api("GET", "/api/replay/customer", {"id": cid})[1]["checkpoints"]}
        for row in _branch(api, cid, "resolve_critical_tickets"):
            assert row["counterfactual_active_users"] == row["factual_active_users"]
            if row["factual_critical_tickets"] == 0:
                assert row["score_delta"] == 0
        for row in _branch(api, cid, "seat_enablement_sprint", {"lift_pct": 30}):
            unused = max(0, checkpoints[row["checkpoint_date"]]["seats_purchased"] - row["factual_active_users"])
            assert row["counterfactual_active_users"] == row["factual_active_users"] + round(unused * 0.3)


def test_replay_seat_sprint_measures_the_drop_from_the_lifted_month(api):
    """100 -> 40 of 100 seats becomes 100 -> 58, then 58 -> 58 when the month repeats."""
    for event_date, users in (("2026-08-01", 100), ("2026-08-15", 40)):
        api("POST", "/api/events/ingest", body={"event_type": "usage", "payload": {
            "customer_id": "CUS-001", "event_date": event_date, "active_users": users, "seats_purchased": 100}})
    engine = TimeTravelReplayEngine(api.db)
    cp = engine.reconstruct_checkpoint("CUS-001", date(2026, 8, 15), seat_lift=("2026-08-01", 30.0))
    assert cp.active_users == 58
    assert cp.active_user_decline_pct == pytest.approx(0.42)


def test_a_ticket_opened_today_counts_on_every_screen(api):
    status, ingested = api("POST", "/api/events/ingest", body={"event_type": "ticket", "payload": {
        "customer_id": "CUS-001", "priority": "Critical", "ticket_status": "Open", "opened_at": "2026-08-28T09:00:00"}})
    assert status == 200
    _, analysis = api("GET", "/api/causal/customer", {"id": "CUS-001"})
    assert analysis["baseline_state"]["critical_tickets"] == 1
    assert analysis["baseline_state"]["renewal_risk_score"] == ingested["new_risk_score"]
    today = TimeTravelReplayEngine(api.db).reconstruct_checkpoint("CUS-001", date(2026, 8, 28))
    assert today.risk_score == ingested["new_risk_score"]


@pytest.mark.parametrize("bad", ["", "garbage", None, "2026-13-01"])
def test_a_bad_contract_date_is_refused_before_it_is_saved(api, bad):
    before = api("GET", "/api/customers")
    status, _ = api("POST", "/api/events/ingest", body={
        "event_type": "contract", "payload": {"customer_id": "CUS-001", "renewal_date": bad}})
    assert status == 400
    assert api("GET", "/api/customers") == before


def test_blind_spot_compares_one_price_rise_before_and_after_the_reply(api):
    _, game = api("GET", "/api/gametheory/equilibrium")
    rise = {p["competitor_counter_move"]: p for p in game["payoff_matrix"] if p["vendor_strategy"] == "PRICE_INCREASE"}
    before, after = rise["PASSIVE_HOLD"], max(rise.values(), key=lambda p: p["competitor_payoff_score"])
    c = game["naive_vs_game_theoretic_comparison"]
    assert (c["naive_static_nrr_pct"], c["naive_assumed_churn_pct"]) == (
        before["projected_nrr_pct"], before["projected_gross_churn_pct"])
    assert (c["price_increase_retaliation_nrr_pct"], c["price_increase_retaliation_churn_pct"]) == (
        after["projected_nrr_pct"], after["projected_gross_churn_pct"])
    assert c["rival_reply"] == after["competitor_counter_move"]
    gap = (c["naive_static_nrr_pct"] - c["price_increase_retaliation_nrr_pct"]) / 100 * game["total_pipeline_acv"]
    # The percentages are shown to one decimal, so allow that much rounding.
    assert c["blindspot_revenue_at_risk"] == pytest.approx(gap, abs=0.001 * game["total_pipeline_acv"])


def test_changing_nothing_changes_no_points():
    scm = StructuralCausalModel()
    for tickets in (0.0, 1.0, 2.0):
        for csat in (1.0, 2.5, 3.7, 4.5):
            for adoption in (33.0, 58.0, 71.0):
                for decline in (0.15, 0.3):
                    for seats in (0.4, 0.6):
                        state = {
                            "critical_tickets": tickets, "csat_score": csat, "feature_adoption": adoption,
                            "seat_utilization": seats, "active_user_decline": decline, "days_to_renewal": 200.0,
                            "contract_acv": 10000.0, "executive_sponsor_engaged": 0.5,
                        }
                        state["renewal_risk_score"] = scm.evaluate_node("renewal_risk_score", state)
                        after = scm.counterfactual_query(state, {"critical_tickets": tickets})["counterfactual"]
                        assert after["renewal_risk_score"] == state["renewal_risk_score"], state


class _Socket:
    def __init__(self, raw):
        self.rfile, self.sent = BytesIO(raw), BytesIO()

    def makefile(self, *args, **kwargs):
        return self.rfile

    def sendall(self, data):
        self.sent.write(data)


def _post(headers):
    body = json.dumps({"customer_id": "CUS-001", "channel": "slack", "simulate": True}).encode()
    head = "POST /api/dispatch/action HTTP/1.1\r\n" + "".join(f"{k}: {v}\r\n" for k, v in headers.items())
    sock = _Socket(f"{head}Content-Length: {len(body)}\r\n\r\n".encode() + body)
    DecisionSimulatorAPIHandler(sock, ("127.0.0.1", 0), None)
    return int(sock.sent.getvalue().split()[1])


def test_local_server_refuses_posts_from_other_websites():
    json_type = "application/json"
    assert _post({"Content-Type": json_type}) == 200
    assert _post({"Content-Type": "application/json; charset=utf-8", "Origin": "http://localhost:5173"}) == 200
    assert _post({"Content-Type": "text/plain"}) == 415
    assert _post({"Content-Type": json_type, "Origin": "https://evil.example"}) == 403
