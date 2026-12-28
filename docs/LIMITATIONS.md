# Limitations

- All sample organizations and records are synthetic. You can load your own accounts on the website's quick screens, but the score still does not forecast renewal probability.
- The score is an expert policy, not a statistically calibrated probability.
- Scenario results are conditional rule evaluations, not predictions of intervention success.
- High contract value represents business exposure and can raise priority even when nothing about the customer's behavior changed.
- Usage is monthly rather than event-level to keep the repository compact.
- Contract history is not recorded. Event Replay applies today's renewal date and contract value to every past month.
- CSV imports accept US dollars only. Amounts that can be read two ways, such as `85.000`, are refused.
- Command-line source files are full snapshots. Ingestion performs file-level incremental upserts, not event-stream CDC.
- Workflow history for a customer is removed if a replacement customer snapshot removes that customer ID.
- SQLite is well suited to a portable demonstration, not highly concurrent workloads.
- The local API has no authentication, roles, encryption key management or tenant isolation.
- The website's change log cannot show, on its own, that its newest entries were removed or that it was replaced completely. Compare it with a downloaded copy.
- Policy replay in `policy.py` measures mechanical effects on the active portfolio; it does not establish that the proposed policy is fair, calibrated, or causally valid.
- Maker-checker governance in the Python package uses entered names rather than authenticated users. The website uses signing keys kept in each browser, which prove two keys were used but not who holds them.
- Capacity planning uses a deterministic greedy heuristic and estimated effort and cost; it does not guarantee the best allocation or a predicted risk reduction.
- Recommendations support human judgment and are not legal, financial, or contractual advice.
