"""Package the Python decision engine for the in-browser (Pyodide) runtime.

Writes ``frontend/public/engine/engine.zip`` and ``manifest.json``:

* ``src/decision_intelligence/*.py``  - the exact package the tests run
* ``data/schema.sql``                  - the versioned schema
* ``data/decision_intelligence.db``    - a freshly bootstrapped synthetic store

The manifest records a SHA-256 for every source file so the website can show,
and ``tests/test_web_engine_bundle.py`` can check, that the browser runs the
same code that is in ``src/``.

    python scripts/build_web_engine.py
"""

from __future__ import annotations

from contextlib import closing
import hashlib
import json
import os
from pathlib import Path
import shutil
import sqlite3
import subprocess
import sys
import tempfile
import zipfile

ROOT = Path(__file__).resolve().parents[1]
PACKAGE = ROOT / "src" / "decision_intelligence"
OUT_DIR = ROOT / "frontend" / "public" / "engine"
FIXED_TIME = (2026, 8, 28, 0, 0, 0)


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def source_files() -> list[Path]:
    return sorted(p for p in PACKAGE.glob("*.py"))


def build() -> dict:
    with tempfile.TemporaryDirectory() as tmp:
        stage = Path(tmp)
        shutil.copytree(PACKAGE, stage / "src" / "decision_intelligence", ignore=shutil.ignore_patterns("__pycache__"))
        (stage / "data").mkdir()
        shutil.copy(ROOT / "data" / "schema.sql", stage / "data" / "schema.sql")
        subprocess.run(
            [sys.executable, "-m", "decision_intelligence.bootstrap"],
            cwd=stage,
            env={**os.environ, "PYTHONPATH": os.pathsep.join(filter(None, [str(stage / "src"), os.environ.get("PYTHONPATH")]))},
            check=True,
            capture_output=True,
        )
        db_path = stage / "data" / "decision_intelligence.db"
        with closing(sqlite3.connect(db_path)) as conn:
            counts = {
                table: conn.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0]
                for table in ("customers", "contracts", "product_usage_events", "support_tickets", "account_managers")
            }
            conn.execute("VACUUM")

        OUT_DIR.mkdir(parents=True, exist_ok=True)
        files: dict[str, str] = {}
        zip_path = OUT_DIR / "engine.zip"
        with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED) as bundle:
            entries = [(f"src/decision_intelligence/{p.name}", p.read_bytes()) for p in source_files()]
            entries += [
                ("data/schema.sql", (ROOT / "data" / "schema.sql").read_bytes()),
                ("data/decision_intelligence.db", db_path.read_bytes()),
            ]
            for name, data in entries:
                info = zipfile.ZipInfo(name, FIXED_TIME)
                info.compress_type = zipfile.ZIP_DEFLATED
                bundle.writestr(info, data)
                if name.endswith(".py"):
                    files[name] = sha256(data)

    manifest = {
        "package": "decision_intelligence",
        "entrypoint": "decision_intelligence.api.handle_json",
        "source_sha256": files,
        "source_bundle_sha256": sha256("".join(f"{k}:{v}\n" for k, v in sorted(files.items())).encode()),
        "row_counts": counts,
        "zip_bytes": zip_path.stat().st_size,
    }
    (OUT_DIR / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    return manifest


if __name__ == "__main__":
    m = build()
    print(f"engine.zip {m['zip_bytes']:,} bytes, {len(m['source_sha256'])} source files, rows {m['row_counts']}")
