# Agent Notes

This repository implements `hapa-quest-keeper`, the consolidated Hapa quest board and Kanban protocol audit node.

- The existing `hapa-overwatch-kanban` app owns per-project append-only event logs.
- Quest Keeper owns ecosystem-wide inventory, metrics, audit reports, and cross-board discussion context.
- Do not rewrite existing board event logs. Append events through the Kanban protocol when status changes.
- Generated audit reports belong under `artifacts/audit/`.
- Keep `/health` public. Read-only `/v1/*` routes are public by design so humans and agents can see the shared quest state; write routes require bearer auth.

Useful commands:

```bash
npm install
npm run refresh:boards
npm run self-test
npm run audit:boards
npm run enrich:boards
npm run start
npm run desktop
```

Canonical Kanban root:

```text
/Users/calderwong/Documents/Codex/2026-05-27/can-you-generate-me-some-concept/hapa-overwatch-kanban
```

## Registered Board Keeper Skill

Use `$hapa-board-keeper` whenever a human or agent asks to refresh board states, audit all Hapa app boards, fill board backlog from docs, update Quest Keeper metrics, or reconcile Overwatch Kanban history.

Canonical runner:

```bash
/Users/calderwong/.codex/skills/hapa-board-keeper/scripts/refresh_hapa_boards.sh
```

The skill may run `npm run refresh:boards`, append Kanban events, and regenerate audit artifacts. It must preserve existing event history and avoid mutating app source files unless the user asks for implementation work.
