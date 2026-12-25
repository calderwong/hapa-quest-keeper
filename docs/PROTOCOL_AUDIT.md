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
2. `$HAPA_QUEST_KEEPER_NODE_MAP`.
3. The reusable Overwatch Kanban app at `$HAPA_QUEST_KEEPER_KANBAN_ROOT`.
4. Quest Keeper audit reports under `artifacts/audit/`.

## Board Coverage Rule

Every Hapa app/node should have a project config under the Overwatch Kanban root with:

- Source-truth hierarchy.
- Append-only record rule.
- Seed event path.
- At least one task event in `data/<project-id>/events.ndjson`.
- `protocol.questKeeper` metadata that points back to the consolidated node.

Quest Keeper does not overwrite existing event history. It repairs missing project metadata and seeds empty/missing logs with baseline cards so every app has a visible state.

### Opt-in completion memorial coverage

When a project enables `protocol.completionMemorialPolicy`, Quest Keeper replays the task-local memorial state in addition to ordinary columns. It reports:

- stored completion requests;
- GPT Image attachments and honest failures;
- open and fulfilled Krea 2 quests;
- human-approved, explicitly non-monetary Guild contribution receipts;
- emotional demo-capture plans, attached Product Demo Video Cards, honest failures, and nonvisual dispositions;
- Done tasks whose required request, implementation evidence, provider outcome, local Open Quest, demo plan, or demo outcome is missing.

For visual tasks selected by ID or the configured `demo-capture-required` tag, `not_applicable` is not a valid outcome. A permitted failed capture remains visible and retryable; it does not become a synthetic product proof. Quest Keeper reports clip counts and still-open visual proofs without claiming that a clip replaces tests.

An enabled board with a Done-gate violation is `partial`, not `up_to_protocol`. Grandfathered tasks and actors explicitly exempted by the project policy remain visible but do not create false violations.

Quest Keeper does not generate images, fulfill quests, award credit, or alter the source event log. It only projects and audits the Overwatch-owned records.
