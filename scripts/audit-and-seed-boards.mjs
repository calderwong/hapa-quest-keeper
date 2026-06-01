#!/usr/bin/env node
import { loadConfig } from '../src/config.mjs';
import { ensureBoardsForInventory } from '../src/quest-core.mjs';

const report = await ensureBoardsForInventory(loadConfig());
console.log(JSON.stringify({
  ok: report.ok,
  created_count: report.created_count,
  existing_count: report.existing_count,
  repaired_count: report.repaired_count,
  seeded_count: report.seeded_count,
  coverage: report.coverage,
  audit_report: '/Users/calderwong/Desktop/hapa-quest-keeper/artifacts/audit/hapa-node-kanban-audit.json'
}, null, 2));
