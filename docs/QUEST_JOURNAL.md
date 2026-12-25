# Quest Journal v1

**Stage:** owner-local prototype. Quest Keeper owns the quest ledger. Overwatch still owns task status; the optional board/task IDs are pointers, not a mirror or a second way to move Kanban cards.

## Lifecycle

`open → in_progress → in_review → completed`. Record a reason for blocking, resuming, returning for changes, accepting, cancelling or reopening. Submitting requires evidence. Failed review keeps the previous evidence and sends work back to In progress. Reopening creates a new revision; nothing is deleted.

An optional award is proposed when the quest opens. It is **not issued automatically**. After completion an operator can record the recipient and evidence. Only one award is active per quest; revocation records a reason and preserves issuance. Reopening with an issued award requires revoking it first. These are local recognition receipts, not tokens, payments, minted Hapa Cards, or signed attestations. Actor labels are operator-entered, not cryptographic identity.

## Three surfaces

- Browser on Silicon Nexus: [Quest Journal](http://127.0.0.1:8768/quests). Select a quest to see its acceptance criteria, awards and event history; filter active or terminal states.
- CLI: `npm run cli -- quests active`, `npm run cli -- quest <id>`, `npm run cli -- quest-event <id> command.json --dry-run`. Remove `--dry-run` to commit.
- API: local bearer for `GET /v1/quests?state=active`, `GET /v1/quests/:id`, `POST /v1/quests/:id/events` (optional `?dryRun=1`). UI uses the local first-party HttpOnly session instead. No token in UI, query, or journal. These endpoints are neither public reads nor enabled on non-loopback binds.

An open command takes `type:"open"`, `expectedRevision:0`, a unique client `requestId`, `actor`, `title`, `goal`, `acceptance`, `source`, and optionally `boardId`, `taskId`, `reward`. Follow-ups take the same command envelope, the revision seen on read, and `note`, `evidence`, or `recipient` as appropriate. Types: start, block, resume, submit, accept, return, cancel, reopen, award, revoke. Replaying the same request key and identical command doesn't add an event. Conflicting revisions require a fresh read; reusing a key with different contents is rejected.

## Storage and qualification

The ledger is one immutable JSON file per quest revision, atomically linked without replacing an existing revision. DOT messages and outside evidence are referenced, not scraped; the operator provides provenance. Keep the configured Quest Journal directory in owner-local backups. Never put the ledger in Git. Writes on network filesystems and cross-device replication are not qualified. The prototype has a 256-event cap per quest; it fails rather than silently pruning history.

Run `npm test` for the lifecycle, idempotency, competing writers, award gating/reversal, protected API/session, and existing board regressions. `HAPA_QUEST_KEEPER_QUEST_ROOT` overrides the default owner data directory `~/.hapa-quest-keeper/quests`.

Reviewed the Hapa Protocol Standards for this addition in the existing Quest Keeper repository. No separate node, automatic reward issuance, mail ingestion, or change to Overwatch is included.
