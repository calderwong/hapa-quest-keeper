# Hapa Quest Keeper Protocol Audit

Quest Keeper is a local-first Hapa app/node that consolidates app-specific Overwatch Kanban boards and exposes the ecosystem work state to humans and agents.

## Surfaces

| Surface | Status | Evidence |
| --- | --- | --- |
| UI | Implemented | `web/index.html`, `web/styles.css`, `web/app.js` |
| API | Implemented | `src/server.mjs`, `docs/API.md` |
| CLI | Implemented | `bin/hapa-quest-keeper.mjs` |
| Desktop | Implemented | `electron/main.cjs`, `electron/preload.cjs` |
| Data | Implemented | Reads Overwatch Kanban configs/events and writes audit reports under `artifacts/audit/` |
| Tests | Implemented | `test/self_test.test.mjs` |

## Source Truth

1. Live Hapa app/node directories and manifests.
2. `/Users/calderwong/Desktop/hapa/docs/NODE_MAP.md`.
3. The reusable Overwatch Kanban app at `/Users/calderwong/Documents/Codex/2026-05-27/can-you-generate-me-some-concept/hapa-overwatch-kanban`.
4. Quest Keeper audit reports under `/Users/calderwong/Desktop/hapa-quest-keeper/artifacts/audit/`.

## Board Coverage Rule

Every Hapa app/node should have a project config under the Overwatch Kanban root with:

- Source-truth hierarchy.
- Append-only record rule.
- Seed event path.
- At least one task event in `data/<project-id>/events.ndjson`.
- `protocol.questKeeper` metadata that points back to the consolidated node.

Quest Keeper does not overwrite existing event history. It repairs missing project metadata and seeds empty/missing logs with baseline cards so every app has a visible state.
