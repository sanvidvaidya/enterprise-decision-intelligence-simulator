# Ingestion and Data Quality

This page covers the Python command line. CSV files loaded on the website are checked separately in `frontend/src/lib/importAccounts.ts` and never leave the browser.

## Workflow

```mermaid
flowchart LR
    CSV[Five source CSV extracts] --> READ[Read source values as text]
    READ --> VALIDATE[Structural, domain, and relationship validation]
    VALIDATE -->|issues found| REJECT[Record failed run and row-level issues]
    VALIDATE -->|approved| HASH[Compare SHA-256 manifests]
    HASH -->|unchanged| SKIP[Record no-op run]
    HASH -->|changed| UPSERT[Upsert changed source tables]
    UPSERT --> AUDIT[Record completed ingestion run]
```

## Validation rules

The validation module checks:

- required files, columns, and non-blank business identifiers;
- duplicate primary identifiers within an extract;
- allowed business values such as ticket priority, customer segment, and contract status;
- numeric ranges such as positive ACV, 0 to 100 feature adoption, and 1 to 5 CSAT;
- valid dates and timestamps; and
- cross-system references between customers, account managers, contracts, usage events, and tickets.

## Incremental load behavior

Each CSV is a complete snapshot of one source. The loader compares its SHA-256 checksum with the most recent completed manifest. Unchanged files are skipped. Changed files are upserted by stable business key, then rows absent from the changed snapshot are removed in reverse dependency order. The five-file validation gate still runs as one unit so a changed file cannot violate cross-system relationships.

Workflow history is retained for customer IDs that remain present. If the customer snapshot deliberately removes an ID, dependent decision records for that removed customer are cleared before the operational row is removed.

## Failure behavior

The ingestion transaction is all-or-nothing. If any error is found, no operational row is changed. Instead, `ingestion_runs` records `FAILED_VALIDATION` and `data_quality_issues` captures the source file, row number, record ID, field, rule, message, raw value, and severity. Warnings also block by default; an operator may explicitly approve them, in which case both the warning and approval identity are retained.

## Auditability

Successful runs record received and loaded row counts. The manifest records every source filename, row count, and SHA-256 fingerprint. Failed runs record rejected-issue counts. The command line (`python -m decision_intelligence.ingestion`) runs the controlled five-file path. Ingestion runs, row-level issues and file manifests are stored in SQLite for review.
