# API

## Public Reads

Quest Keeper intentionally exposes read-only `/v1/*` routes without auth on loopback so humans and agents can share one operating picture.

- `GET /v1/capabilities`
- `GET /v1/summary`
- `GET /v1/apps`
- `GET /v1/projects`
- `GET /v1/audit`

Board summaries replay task status changes from the board event log.

## Protected Writes

`POST /v1/audit/ensure-boards` requires:

```text
Authorization: Bearer <token>
```

It creates missing per-app Kanban project configs and seed logs in the existing Overwatch Kanban app.
