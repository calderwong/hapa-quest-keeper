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
```

## Registered Board Keeper Skill

Use `$hapa-board-keeper` whenever a human or agent asks to refresh board states, audit all Hapa app boards, fill board backlog from docs, update Quest Keeper metrics, or reconcile Overwatch Kanban history.

Canonical runner:

```bash
hapa-local://home/.codex/skills/hapa-board-keeper/scripts/refresh_hapa_boards.sh
```

The skill may run `npm run refresh:boards`, append Kanban events, and regenerate audit artifacts. It must preserve existing event history and avoid mutating app source files unless the user asks for implementation work.

## Code and documentation always sync — 2026-12-25

Push what you commit, at once. Code and documentation always sync to this repository's home on GitHub, public or private, and nobody asks Calder about it. Data that a running copy made follows `.hapa/sync.json`; without a rule it stays. Keys never go. Never force. The rule: [Code, documentation and data](https://github.com/calderwong/hapa/blob/main/docs/CODE_DOCS_AND_DATA.md).
