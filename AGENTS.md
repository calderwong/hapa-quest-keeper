# Agent Notes

<!-- HAPA_ECOSYSTEM_AGENT_CONTEXT_START -->
## Ecosystem stage and claim discipline

- Treat this repository's Hapa-facing work as **First Pass / Prototype Stage** unless the owning docs explicitly declare a narrower, evidence-backed maturity for the capability in scope. Never imply a general stability, compatibility, availability, support, or production-readiness guarantee.
- `Core` means important to current ecosystem operation, not production-ready. Preserve explicit local states such as released, verified, MVP, scaffold, deprecated, or archive/reference, and keep each claim bounded to its evidence.
- Use Hapa as an artist kit: apps/nodes are work surfaces or specialized paints, Cards/Decks are reusable swatches and recipes, agents are paintbrushes, and protocols keep the canvas attributable and reversible. Begin from the nearest existing app, Card, agent pattern, or protocol as a jump-off point; inspect it, adapt it, verify it, and write useful evidence back.
- Preserve origin ownership, custody, authority, privacy, licenses, upstream attribution, and lineage. Hapa presence or integration never transfers upstream ownership.
- The open invite to for-profit and nonprofit teams is exploratory. Do not imply partnership, endorsement, acceptance, compatibility, decentralization, funding, nonprofit status, commerce capability, or commercial terms without separate evidence and explicit human approval.
- Canonical guidance: `$HAPA_FRONT_DOOR_ROOT/docs/ECOSYSTEM_STAGE_AND_PARTICIPATION.md` ([public copy](https://github.com/calderwong/hapa/blob/main/docs/ECOSYSTEM_STAGE_AND_PARTICIPATION.md)).
<!-- HAPA_ECOSYSTEM_AGENT_CONTEXT_END -->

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
hapa-local://codex/2026-05-27/can-you-generate-me-some-concept/hapa-overwatch-kanban
$HAPA_QUEST_KEEPER_KANBAN_ROOT
```

## Registered Board Keeper Skill

Use `$hapa-board-keeper` whenever a human or agent asks to refresh board states, audit all Hapa app boards, fill board backlog from docs, update Quest Keeper metrics, or reconcile Overwatch Kanban history.

Canonical runner:

```bash
hapa-local://home/.codex/skills/hapa-board-keeper/scripts/refresh_hapa_boards.sh
$CODEX_HOME/skills/hapa-board-keeper/scripts/refresh_hapa_boards.sh
```

The skill may run `npm run refresh:boards`, append Kanban events, and regenerate audit artifacts. It must preserve existing event history and avoid mutating app source files unless the user asks for implementation work.

## Code and documentation always sync — 2026-12-25
## Completion Commit Protocol

Push what you commit, at once. Code and documentation always sync to this repository's home on GitHub, public or private, and nobody asks Calder about it. Data that a running copy made follows `.hapa/sync.json`; without a rule it stays. Keys never go. Never force. The rule: [Code, documentation and data](https://github.com/calderwong/hapa/blob/main/docs/CODE_DOCS_AND_DATA.md).
- Finish every implementation pass with the relevant safe verification gates.
- Review the diff and keep tokens, generated audits, runtime files, and unrelated operator data out of Git.
- Commit completed work before handoff unless the user explicitly asks for an uncommitted draft.
- Use the repository's configured identity; never change global Git identity as part of a task.

## New Application Build Gate

Whenever an agent picks up, resumes, or receives a handoff for a new application build task, it MUST complete this gate before implementation:

1. Re-read `$HAPA_FRONT_DOOR_ROOT/docs/HAPA_PROTOCOL_STANDARDS.md` on every pickup, resume, or handoff; a prior task review does not carry forward.
2. Confirm the intended app root and repository boundary. Every new standalone app MUST be initialized as its own Git repository before implementation files are created. If the app intentionally belongs in a monorepo, verify that the app path is tracked by that repository before implementation; do not create an accidental nested repository.
3. Inspect `git status --short --branch`, then establish or update the app README and `AGENTS.md` so Hapa standards remain visible inside the repository.
4. Record the standards review and verified repository root in the task, handoff, session note, or append-only board evidence.

<!-- HAPA_STATE_TRIANGLE_V1 -->
1|## Hapa State Triangle — sync pathways & fastest answers (2026-09-06)
2|
3|Canonical spec: `$HAPA_DESKTOP_ROOT/.Overwatch/ecosystem/HAPA_STATE_TRIANGLE_PROTOCOL.md` (proposal; ratification gate = board card `amp-100` on `http://127.0.0.1:5181/?project=hapa-agent-mind-parity`).
4|
5|Second Brain is the durable ledger and the universal entry point. Join key everywhere: `agent:<name>` (conviction|love|truth|codex|...). Board join key: `project_id`.
6|
7|Fastest path to a state answer:
8|
9|| Question | Surface | Command / URL |
10||---|---|---|
11|| What's done / doing / could-do on any board? | Second Brain (board-state projection, amp-103) — until built: Overwatch Kanban API `GET http://127.0.0.1:5181/v1/projects/<id>/state` | `python3 second_brain.py board-state [--project X]` (planned) |
12|| What does agent X know (durable)? | Second Brain ledger | `hapa_avatar_memory_ledger` / `agent_context_items` via `search`/`context` |
13|| Deep detail of one memory? | SB T1 entry hooks → session file / board URL | hook target from the ledger entry |
14|| Avatar lore / Mind / visuals? | Avatar Builder | `cli/avatar-builder.mjs mind <id>`; `data/avatar-store.json` (Builder is sole writer) |
15|| Live task coordination? | Overwatch Kanban | `http://127.0.0.1:5181/?project=<id>`; CLI `bin/overwatch-kanban.mjs state <project>` |
16|| Ecosystem board coverage audit? | Quest Keeper | `:8768` / `cli audit` (currently down; audits coverage, not state) |
17|| Which store is stale? | Second Brain | `python3 second_brain.py sync-status` (per-edge signatures planned, amp-105) |
18|
19|Ownership & conflict rules: board event log wins task truth; `avatar-store.json` wins lore; SB ledger wins durability; Hermes `MEMORY.md` is a derived cache. No store writes another store's database directly — cross-store writes go through the owner's API/CLI. Builder→SB flows through the subscriber outbox (`data/subscribers/hapa-second-brain.ndjson`); SB→boards is read-only ingress links (`docs/KANBAN_UI_INGRESS.md`).
20|