#!/usr/bin/env node
import { loadConfig } from '../src/config.mjs';
import { buildQuestSummary, discoverHapaNodes, ensureBoardsForInventory, readKanbanProjects } from '../src/quest-core.mjs';

import fs from 'node:fs/promises';
import { changeQuest, getQuest, listQuests, questRoot, QuestError } from '../src/quest-ledger.mjs';

function usage() {
  console.log('hapa-quest-keeper <command>');
  console.log('');
  console.log('Commands:');
  console.log('  summary        Print consolidated quest metrics');
  console.log('  apps           List audited Hapa apps/nodes');
  console.log('  projects       List Kanban projects');
  console.log('  audit          Print Kanban coverage audit');
  console.log('  quests [state]                  List quests (active, open, etc.)');
  console.log('  quest <id>                     Read state, awards and history');
  console.log('  quest-event <id> <file> [--dry-run]    Apply or preview JSON command');
  console.log('  ensure-boards  Create missing app Kanban boards');
}

const command = process.argv[2];
const config = loadConfig();

try {
  if (!command || command === '--help' || command === 'help') {
    usage();
    process.exit(command ? 0 : 1);
  }
  if (command === 'quests') {
    print(await listQuests(questRoot(config), process.argv[3]));
  } else if (command === 'quest') {
    print(await getQuest(questRoot(config), process.argv[3]));
  } else if (command === 'quest-event') {
    print(await changeQuest(questRoot(config), process.argv[3], JSON.parse(await fs.readFile(process.argv[4], 'utf8')), {dryRun:process.argv.includes('--dry-run')}));
  } else if (command === 'summary') {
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
  if (command?.startsWith('quest')) console.error(JSON.stringify({ok:false,error:error instanceof QuestError?error.code:'quest_cli_error'}));
  else console.error(String(error?.message || error));
  process.exit(1);
}

function print(value) {
  console.log(JSON.stringify(value, null, 2));
}
