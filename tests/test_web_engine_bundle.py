"""The website runs frontend/public/engine/engine.zip in the browser. These
tests fail if that bundle is out of date with src/, so the live site can never
quietly run different code from the code under test."""

from __future__ import annotations

import hashlib
import json
from pathlib import Path
import zipfile

ROOT = Path(__file__).resolve().parents[1]
ENGINE = ROOT / "frontend" / "public" / "engine"
PACKAGE = ROOT / "src" / "decision_intelligence"


def _sha(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def test_manifest_hashes_match_current_source():
    manifest = json.loads((ENGINE / "manifest.json").read_text(encoding="utf-8"))
    current = {f"src/decision_intelligence/{p.name}": _sha(p.read_bytes()) for p in sorted(PACKAGE.glob("*.py"))}
    assert manifest["source_sha256"] == current, "Run: python scripts/build_web_engine.py"
    fingerprint = _sha("".join(f"{k}:{v}\n" for k, v in sorted(current.items())).encode())
    assert manifest["source_bundle_sha256"] == fingerprint


def test_zip_contains_exactly_the_current_source_and_a_clean_database():
    with zipfile.ZipFile(ENGINE / "engine.zip") as bundle:
        names = set(bundle.namelist())
        for path in PACKAGE.glob("*.py"):
            name = f"src/decision_intelligence/{path.name}"
            assert name in names
            assert bundle.read(name) == path.read_bytes(), f"{name} in engine.zip is stale"
        assert "data/decision_intelligence.db" in names
    manifest = json.loads((ENGINE / "manifest.json").read_text(encoding="utf-8"))
    assert manifest["row_counts"]["customers"] == 30
    assert manifest["row_counts"]["product_usage_events"] == 180


def test_counterfactual_keeps_untouched_root_facts():
    from decision_intelligence.api import route

    result = route("POST", "/api/causal/counterfactual", body={"customer_id": "CUS-020", "interventions": {"critical_tickets": 0}})
    assert result["deltas"]["contract_acv"] == 0
    assert result["observed"]["contract_acv"] == result["counterfactual"]["contract_acv"]
