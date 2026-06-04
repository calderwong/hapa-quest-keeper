# Hapa Quest Keeper

Hapa Quest Keeper is the consolidated quest board for local Hapa work. It reads every project registered in the reusable Overwatch Kanban app, audits local Hapa apps/nodes for board coverage, shows app states and board metrics, and links humans and AIs back to each app-specific Kanban board.

## Role

- **Per-app board owner:** `hapa-overwatch-kanban`
- **Ecosystem overview owner:** `hapa-quest-keeper`
- **Source truth:** app repos, live endpoints, Kanban event logs, Hapa wiki/Overwatch docs

## Run

```bash
npm install
npm run audit:boards
npm run enrich:boards
npm run refresh:boards
npm run start
```

Default URL:

```text
http://127.0.0.1:8768
```

Desktop:

```bash
npm run desktop
```

## CLI

```bash
npm run cli -- summary
npm run cli -- apps
npm run cli -- projects
npm run cli -- audit
npm run cli -- ensure-boards
```

## API

- `GET /health`
- `GET /v1/capabilities`
- `GET /v1/summary`
- `GET /v1/apps`
- `GET /v1/projects`
- `GET /v1/audit`
- `POST /v1/audit/ensure-boards` with `Authorization: Bearer <token>`

The token is stored in `.node_token` unless `HAPA_QUEST_KEEPER_TOKEN` is set.

## Kanban Standard

Every Hapa app/node should have a project in:

```text
hapa-local://codex/2026-05-27/can-you-generate-me-some-concept/hapa-overwatch-kanban
```

Quest Keeper audits for project config, event log, source-truth hierarchy, seeded tasks, and cross-links back to the app and to the consolidated overview.

`npm run audit:boards` creates missing app boards, repairs missing Quest Keeper metadata in existing board configs, writes seed logs when absent, and copies baseline events into missing or empty per-project event logs. Existing task history is preserved.

`npm run enrich:boards` scans each app/node's local docs and manifests, then appends deterministic source-labeled cards to the matching board for documentation gaps, runtime/test verification, roadmap extraction, and stack/protocol parity. It is safe to rerun because it skips task IDs already present in the event log.

The reusable Codex skill for this operation is `$hapa-board-keeper` at:

```text
hapa-local://home/.codex/skills/hapa-board-keeper
```

## Related Hapa nodes

- [Hapa Overwatch Kanban](https://github.com/calderwong/hapa-overwatch-kanban) — Per-app board engine that Quest Keeper audits and consolidates.
- [Overwatch](https://github.com/calderwong/overwatch) — Higher-level operations spine for inventories, protocols, and runbooks.
- [Hapa Telemetry Node](https://github.com/calderwong/hapa-telemetry-node) — Runtime discovery surface that complements board coverage status.
- [Hapa Space](https://github.com/calderwong/hapa-space) — Black Horizon board consumer for fleet tasks, evidence, and review gates.
- [Hapa](https://github.com/calderwong/hapa) — Front-door documentation for where Quest Keeper fits in the ecosystem.
