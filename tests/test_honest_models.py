"""The numbers on screen must be the numbers the models use."""

from collections import Counter
from dataclasses import replace
from datetime import date
import json
from pathlib import Path
import random

import pytest

from decision_intelligence.causal import CausalDAG
from decision_intelligence.gametheory import DEFAULT_COMPETITORS, GameTheoreticSimulator, VendorStrategy
from decision_intelligence.generate_data import generate_data

ROOT = Path(__file__).resolve().parents[1]
SITE_DATA = json.loads((ROOT / "frontend/src/data/simulatorData.json").read_text(encoding="utf-8"))


def test_every_strategy_can_win_somewhere():
    sim, rng, wins = GameTheoreticSimulator(), random.Random(7), Counter()
    for _ in range(6):
        base = rng.uniform(1e5, 5e6)
        report = sim.strategy_sensitivity(base, base * rng.random(), rng.uniform(5, 100))
        assert report["scenarios"] == 243
        assert sum(report["share_pct"].values()) == pytest.approx(100, abs=0.5)
        wins.update(k for k, share in report["share_pct"].items() if share)
    assert set(wins) == {v.value for v in VendorStrategy}


def test_rival_strength_changes_the_result():
    weak = [replace(c, poaching_effectiveness=c.poaching_effectiveness * 0.2) for c in DEFAULT_COMPETITORS]
    lost = [
        sum(p.lost_acv_to_competitors for p in GameTheoreticSimulator(rivals).evaluate_payoff_matrix(1e6, 4e5, 60))
        for rivals in (DEFAULT_COMPETITORS, weak)
    ]
    assert lost[1] < lost[0] * 0.5


def test_causal_edges_are_unique_and_labelled():
    edges = CausalDAG().edges
    assert len({(e.source, e.target) for e in edges}) == len(edges)
    assert {e.form for e in edges} <= {"linear", "threshold"}
    assert all(e.direct_weight for e in edges)


def test_site_accounts_match_the_generator(tmp_path):
    import csv

    generate_data(output_dir=tmp_path)
    rows = list(csv.DictReader((tmp_path / "customers.csv").open(encoding="utf-8")))
    site = {c["customer_id"]: c for c in SITE_DATA["customers"]}
    assert len(rows) == len(site)
    for row in rows:
        for key in ("customer_name", "industry", "segment", "account_manager_id"):
            assert site[row["customer_id"]][key] == row[key], (row["customer_id"], key)
