# API

## Public Reads

Quest Keeper intentionally exposes read-only `/v1/*` routes without auth on loopback so humans and agents can share one operating picture.

- `GET /v1/capabilities`
- `GET /v1/summary`
- `GET /v1/apps`
- `GET /v1/projects`
- `GET /v1/audit`

Board summaries replay task status changes from the board event log.

Memorial-aware summaries include task status, done-gate state and clip counts.
Unauthenticated HTTP responses omit memorial event bodies, media receipts,
prompts, and attribution details. The underlying board retains its event log.

## Protected Writes

`POST /v1/audit/ensure-boards` requires:

```text
Authorization: Bearer <token>
```

It creates missing per-app Kanban project configs and seed logs in the existing Overwatch Kanban app.
