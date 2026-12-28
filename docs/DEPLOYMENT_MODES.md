# Where Each Part Runs

| Part | Runs on | Data |
| --- | --- | --- |
| Website | Cloudflare Workers static assets (`wrangler.jsonc`) | Sample data, or CSVs you load in your own browser |
| Advanced screens | Python package under Pyodide, inside the browser tab | Sample SQLite database, reset on reload |
| JSON API | `python backend_api.py` on your machine | `data/decision_intelligence.db` or `EDS_DATABASE_PATH` |
| Command line | `python -m decision_intelligence.bootstrap`, `ingestion`, and so on | Local files |

The website has no server. Loaded files, the signing key and the change log stay in the browser.

## Run the API locally

macOS or Linux:

```bash
export PYTHONPATH="$PWD/src"
python -m decision_intelligence.bootstrap
python backend_api.py --port 8002
```

Windows PowerShell:

```powershell
$env:PYTHONPATH = "$PWD\src"
python -m decision_intelligence.bootstrap
python backend_api.py --port 8002
```

The local database and generated extracts are ignored by Git.

## Publish the website

Cloudflare builds from the repository root with `npm run build` and deploys with `npx wrangler deploy`. The build copies the pinned Pyodide runtime (about 13.5 MB, largest file about 9.6 MB, under Cloudflare's 25 MiB per-file limit) and the engine bundle into `dist/`.

A real multi-company service would need sign-in, tenant isolation, durable managed storage, encryption, monitoring, backups and a security review. None of that is built.
