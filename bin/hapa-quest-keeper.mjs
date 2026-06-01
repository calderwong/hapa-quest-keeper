#!/usr/bin/env node
import { loadConfig } from '../src/config.mjs';
import { buildQuestSummary, discoverHapaNodes, ensureBoardsForInventory, readKanbanProjects } from '../src/quest-core.mjs';

function usage() {
  console.log('hapa-quest-keeper <command>');
  console.log('');
  console.log('Commands:');
  console.log('  summary        Print consolidated quest metrics');
  console.log('  apps           List audited Hapa apps/nodes');
  console.log('  projects       List Kanban projects');
  console.log('  audit          Print Kanban coverage audit');
  console.log('  ensure-boards  Create missing app Kanban boards');
}

const command = process.argv[2];
const config = loadConfig();

try {
  if (!command || command === '--help' || command === 'help') {
    usage();
    process.exit(command ? 0 : 1);
  }
  if (command === 'summary') {
    const summary = await buildQuestSummary(config);
    print({ ok: true, rollup: summary.rollup, lanes: Object.fromEntries(Object.entries(summary.lanes).map(([key, value]) => [key, value.length])) });
  } else if (command === 'apps') {
    print({ ok: true, apps: await discoverHapaNodes(config) });
  } else if (command === 'projects') {
    print({ ok: true, projects: await readKanbanProjects(config) });
  } else if (command === 'audit') {
    const summary = await buildQuestSummary(config);
    print({ ok: true, rollup: summary.rollup, audit: summary.apps });
  } else if (command === 'ensure-boards') {
    print(await ensureBoardsForInventory(config));
  } else {
    usage();
    process.exit(1);
  }
} catch (error) {
  console.error(String(error?.message || error));
  process.exit(1);
}

function print(value) {
  console.log(JSON.stringify(value, null, 2));
}
