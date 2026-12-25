#!/usr/bin/env node
import { loadConfig } from '../src/config.mjs';
import { backfillHistoricalAppEffort, DEFAULT_PROTOCOL_CUTOFF } from '../src/historical-backfill.mjs';

const config = loadConfig();
const dryRun = process.argv.includes('--dry-run');
const cutoffArg = process.argv.find((arg) => arg.startsWith('--cutoff='));
const report = await backfillHistoricalAppEffort({
  ...config,
  cutoff: cutoffArg ? cutoffArg.slice('--cutoff='.length) : DEFAULT_PROTOCOL_CUTOFF,
  dryRun
});

console.log(JSON.stringify({
  ok: report.ok,
  dry_run: report.dry_run,
  apps_audited: report.apps_audited,
  pre_protocol_apps: report.pre_protocol_apps,
  post_protocol_apps: report.post_protocol_apps,
  unavailable_apps: report.unavailable_apps,
  tasks_present: report.tasks_present,
  tasks_appended: report.tasks_appended,
  points_present: report.points_present,
  points_appended: report.points_appended,
  report: `${config.auditDir}/hapa-historical-app-backfill.json`
}, null, 2));
