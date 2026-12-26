# Deployment Modes

## Secure default

`EDS_DEPLOYMENT_MODE` controls the application trust boundary. If it is missing, the application selects `public_demo`. An unknown value stops startup instead of guessing.

| Capability | Public Demo | Private Business |
| --- | --- | --- |
| Dataset | Fresh isolated synthetic data | Persistent local SQLite data |
| Portfolio exploration | Enabled | Enabled |
| Customer evidence | Enabled | Enabled |
| What-if calculations | Enabled | Enabled |
| CSV and HTML synthetic exports | Enabled | Not restricted |
| Business-data upload | Disabled | Enabled |
| Saved scenarios and snapshots | Disabled | Enabled |
| Actions and decision logs | Disabled | Enabled |
| Capacity-plan persistence | Disabled | Enabled |
| Policy draft and approval | Disabled | Enabled |
| Intended audience | Public portfolio visitors | Authorized local users |

Public Demo creates its source files and SQLite database in a temporary process directory. It never opens a private installation's database. The interface disables state-changing controls, and the application checks the deployment mode again before executing each persistent operation.

Private Business uses `data/decision_intelligence.db`. This file and uploaded source extracts are ignored by Git. The mode is suitable for an authorized laptop or controlled local environment. It is not a substitute for enterprise identity, authorization, encrypted storage, or tenant isolation.

## Where each part runs

| Part | Runs on | Data |
| --- | --- | --- |
| Website | Cloudflare Workers static assets (`wrangler.jsonc`) | Sample data, or CSVs you load in your own browser |
| Advanced screens | Python package under Pyodide, inside the browser tab | Sample SQLite database, reset on reload |
| JSON API | `python backend_api.py` on your machine | `data/decision_intelligence.db` or `EDS_DATABASE_PATH` |
| Command line | `python -m decision_intelligence.bootstrap`, `ingestion`, and so on | Local files |

The website has no server and stores nothing. Nothing typed into it leaves the browser.

## Run Private Business locally

macOS or Linux:

```bash
export EDS_DEPLOYMENT_MODE="private_business"
export PYTHONPATH="$PWD/src"
python -m decision_intelligence.bootstrap
python backend_api.py --port 8002
```

Windows PowerShell:

```powershell
$env:EDS_DEPLOYMENT_MODE = "private_business"
$env:PYTHONPATH = "$PWD\src"
python -m decision_intelligence.bootstrap
python backend_api.py --port 8002
```

## Publish the website

Cloudflare builds from the repository root with `npm run build` and deploys with `npx wrangler deploy`. The build copies the pinned Pyodide runtime (about 13.5 MB, largest file about 9.6 MB, under Cloudflare's 25 MiB per-file limit) and the engine bundle into `dist/`.

## Zero-cost boundary

The website, the local API and the repository can all be used without payment. A real multi-company service would need sign-in, tenant isolation, durable managed storage, encryption, monitoring, backups and a security review. None of that is built.
