# Hapa Quest Keeper

[Interface coverage and verification](docs/FEATURE_PARITY.md)

Hapa Quest Keeper is the consolidated quest board for local Hapa work. It reads every project registered in the reusable Overwatch Kanban app, audits local Hapa apps/nodes for board coverage, shows app states and board metrics, and links humans and AIs back to each app-specific Kanban board.

## Hapa Ecosystem Context

<p>
  <img src="docs/assets/hapa-ecosystem-context/overview.jpg" alt="Hapa ecosystem context visual showing modular nodes, human and AI-agent interfaces, Hapa Cards, avatar-agents, Second Brain, and wiki enrichment loop" width="100%">
</p>

Hapa is built as a constellation of modular nodes. Each node owns a focused capability, but participates in a shared protocol for provenance, handoff, cards, memory, and operations.

Every node is designed for both human operators and AI agents. The target contract is three surfaces: a UI for direct human review/control, an API for node-to-node and agent calls, and a CLI for scripted runs, audits, and handoffs. Individual repos may be at different maturity levels, but the public contract is that humans and agents can inspect, operate, and verify the node.

Hapa nodes power AI agents and avatar-agents that build new nodes and enhance existing ones. As work moves through the ecosystem, it is mined for utility, wisdom, and repeatable logic, then distilled into Hapa Cards: portable packets of skills, context, memories, and operational patterns.

Humans and AIs use Hapa Cards to discuss, ideate, prototype, and deploy increasingly complex workflows through a playable, card-collecting mechanic. Collaboration history, skills, work artifacts, and canonical decisions are stored in [hapa-second-brain](https://github.com/calderwong/hapa-second-brain), enriched into [Hapa Worldbuilding Wiki](https://github.com/calderwong/hapa-worldbuilding-wiki) entries, and converted back into cards. Avatar-agents can also be combined or specialized into purpose-built identities with their own storage, lore, canon, card decks, skills, and protocols.

## Role

- **Per-app board owner:** `hapa-overwatch-kanban`
- **Ecosystem overview owner:** `hapa-quest-keeper`
- **Source truth:** app repos, live endpoints, Kanban event logs, Hapa wiki/Overwatch docs

## Local configuration and effects

Check `HAPA_SYSTEM_ROOT`, `HAPA_QUEST_KEEPER_KANBAN_ROOT` and
`HAPA_QUEST_KEEPER_NODE_MAP` before running the CLI. Its configuration loader
may create a local token file even for help if no token is configured. Keep
the HTTP service on trusted loopback and protect its write token.

The Run section includes commands that can create board configs, seed logs,
append records or write reports. Board coverage and metrics describe the
configured source inventory and event records. They do not establish that
apps are running or that their work has passed independent review.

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

<!-- HAPA_NODE_ATLAS_DEMO:START -->
## See It In Action

<a href="https://calderwong.github.io/hapa-node-atlas/">
  <img src="https://calderwong.github.io/hapa-node-atlas/assets/atalas-hero-loop-poster.jpg" alt="Hapa Node Atlas live demo" width="360">
</a>

[Open the Hapa Node Atlas demo](https://calderwong.github.io/hapa-node-atlas/)
<!-- HAPA_NODE_ATLAS_DEMO:END -->
