# Quest Keeper interfaces

Use `npm run cli --` before [CLI commands](../bin/hapa-quest-keeper.mjs). The CLI calls the [local core](../src/quest-core.mjs) directly. Even help can create a local token file. The [HTTP service](../src/server.mjs) allows reads without credentials. Keep it on trusted loopback and protect startup output, paths and board contents. Board coverage alone does not establish running apps, task acceptance or authority to publish.

| Capability | API | CLI | UI | Data source | Auth | Verification | Status |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Check the service | `GET /health`, `GET /v1/capabilities` | No direct health command | [Dashboard](../web/index.html) Refresh | Server configuration | Public read | Check the selected server and then verify that the dashboard can retrieve the summary. | partial |
| Read consolidated progress | `GET /v1/summary` | `summary` | Quest Lanes and JSON | Registered Kanban projects and task events | Public HTTP read or local access | Compare rollups and lane counts for the same snapshot. CLI output summarizes the full lane arrays. | partial |
| Compare inventories | `GET /v1/apps`, `GET /v1/projects` | `apps`, `projects` | Hapa Apps And Nodes | Discovered app roots and registered Kanban projects | Public HTTP reads or local access | Match exact project IDs to app records. Keep undiscovered or unreadable sources separate from empty boards. | partial |
| Audit coverage | `GET /v1/audit` | `audit` | Board Coverage | App inventory and linked project metadata | Public HTTP read or local access | Compare the app rows and rollup against the same source inventory. | partial |
| Create missing boards | `POST /v1/audit/ensure-boards` | `ensure-boards` invokes local creation | No direct creation control confirmed | Supplied inventory and Kanban project store | HTTP bearer or local write access, plus authority to create boards | Use the [isolated board fixture](../test/self_test.test.mjs) to check creation. Keep live inventories out of this check. | partial |
