# Security and Publication Notes

Hapa Quest Keeper is a local-first control-plane node. It reads Hapa app inventories and Overwatch Kanban event logs, then exposes an ecosystem overview on loopback.

## Secret Boundaries

- `.node_token` is a local write token and must stay untracked.
- `HAPA_QUEST_KEEPER_TOKEN` may override the local token for operator sessions; do not write it into docs, screenshots, board events, or generated reports.
- Read-only `GET /v1/*` routes are intentionally public on loopback. Mutation routes require bearer auth.
- Keep generated runtime files under `artifacts/runtime/` and audit outputs under `artifacts/audit/`; do not treat either as secret storage.

## GitHub Readiness

Before publishing:

```bash
git status --short
find . -maxdepth 3 -name '.node_token' -o -name '.env' -o -name '*.db' -o -name '*.db-wal' -o -name '*.db-shm'
```

Run a history/content scanner such as `gitleaks detect --source . --no-git=false` before making the repository public.

## Data Boundary

Quest Keeper should keep source code, docs, manifests, and tests in Git. Live board data belongs to the Overwatch Kanban root, and heavy/generated ecosystem artifacts should be referenced through the Hapa vault flow rather than copied into this repo.
