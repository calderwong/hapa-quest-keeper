#!/usr/bin/env node
import crypto from 'node:crypto';
import fsSync from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';

import { loadConfig } from '../src/config.mjs';
import { buildQuestSummary } from '../src/quest-core.mjs';

const MAX_DOCS_PER_APP = 18;
const MAX_DOC_BYTES = 90000;
const ROOT_DOC_NAMES = new Set([
  'readme.md',
  'readme.mdx',
  'agents.md',
  'manifest.json',
  'hapa-node.json',
  'package.json',
  'pyproject.toml',
  'requirements.txt',
  'cargo.toml',
  'projectversion.txt'
]);
const DOC_DIR_NAMES = new Set(['docs', 'doc', 'documentation', 'protocol', 'operations', 'skills']);
const IGNORE_DIRS = new Set([
  '.git',
  '.venv',
  'venv',
  'node_modules',
  'Library',
  'Temp',
  'Build',
  'build',
  'dist',
  '.next',
  '.cache',
  'artifacts',
  'data'
]);

const config = loadConfig();
const summary = await buildQuestSummary(config);
const report = {
  ok: true,
  generated_at: new Date().toISOString(),
  apps_total: summary.apps.length,
  cards_present: 0,
  cards_already_present: 0,
  cards_appended: 0,
  checkpoints_appended: 0,
  apps: []
};

for (const row of summary.apps) {
  const projectId = row.expected_project_id;
  const eventPath = path.join(config.kanbanRoot, 'data', projectId, 'events.ndjson');
  const existingEvents = await readNdjson(eventPath);
  const existingEventIds = new Set(existingEvents.map((event) => event.id).filter(Boolean));
  const existingTaskIds = new Set(existingEvents.map((event) => event.task_id || event.payload?.taskId).filter(Boolean));
  const docs = await collectDocs(row.node.path);
  const analysis = await analyzeApp(row, docs);
  const candidateCards = buildCards(row, analysis);
  const cards = candidateCards.filter((card) => !existingTaskIds.has(card.taskId));
  const events = [];

  for (const card of cards) {
    const event = createTaskEvent(projectId, row, card, analysis);
    if (!existingEventIds.has(event.id)) events.push(event);
  }

  if (events.length) {
    const checkpoint = createCheckpointEvent(projectId, row, analysis, cards);
    if (!existingEventIds.has(checkpoint.id)) events.push(checkpoint);
  }

  if (events.length) {
    await fs.mkdir(path.dirname(eventPath), { recursive: true });
    await fs.appendFile(eventPath, events.map((event) => JSON.stringify(event)).join('\n') + '\n', 'utf8');
  }

  const taskCount = events.filter((event) => event.type === 'task_created').length;
  const checkpointCount = events.filter((event) => event.type === 'checkpoint').length;
  report.cards_present += candidateCards.length;
  report.cards_already_present += candidateCards.length - cards.length;
  report.cards_appended += taskCount;
  report.checkpoints_appended += checkpointCount;
  report.apps.push({
    node_id: row.node.id,
    node_name: row.node.name,
    node_path: row.node.path,
    project_id: projectId,
    docs_found: docs.length,
    docs_used: docs.map((doc) => doc.relativePath),
    signals: analysis.signals,
    gaps: analysis.gaps,
    cards_present: candidateCards.length,
    cards_already_present: candidateCards.length - cards.length,
    cards_appended: taskCount,
    checkpoint_appended: checkpointCount,
    card_ids: candidateCards.map((card) => card.taskId)
  });
}

await fs.mkdir(config.auditDir, { recursive: true });
const jsonPath = path.join(config.auditDir, 'hapa-board-doc-enrichment.json');
const mdPath = path.join(config.auditDir, 'hapa-board-doc-enrichment.md');
await fs.writeFile(jsonPath, JSON.stringify(report, null, 2) + '\n', 'utf8');
await fs.writeFile(mdPath, renderMarkdown(report), 'utf8');

console.log(JSON.stringify({
  ok: true,
  apps_total: report.apps_total,
  cards_present: report.cards_present,
  cards_already_present: report.cards_already_present,
  cards_appended: report.cards_appended,
  checkpoints_appended: report.checkpoints_appended,
  report: jsonPath
}, null, 2));

async function collectDocs(nodePath) {
  if (!nodePath || !fsSync.existsSync(nodePath)) return [];
  const docs = [];
  await collectRootDocs(nodePath, docs);
  await collectDocDirs(nodePath, docs);
  docs.sort((a, b) => docPriority(a).localeCompare(docPriority(b)));
  return docs.slice(0, MAX_DOCS_PER_APP);
}

async function collectRootDocs(root, docs) {
  let entries = [];
  try {
    entries = await fs.readdir(root, { withFileTypes: true });
  } catch {
    return;
  }

  for (const entry of entries) {
    if (!entry.isFile()) continue;
    const lower = entry.name.toLowerCase();
    if (!ROOT_DOC_NAMES.has(lower) && !lower.endsWith('.md')) continue;
    await addDoc(root, path.join(root, entry.name), docs);
  }

  const projectVersion = path.join(root, 'ProjectSettings', 'ProjectVersion.txt');
  if (fsSync.existsSync(projectVersion)) await addDoc(root, projectVersion, docs);
}

async function collectDocDirs(root, docs) {
  let entries = [];
  try {
    entries = await fs.readdir(root, { withFileTypes: true });
  } catch {
    return;
  }

  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    if (IGNORE_DIRS.has(entry.name)) continue;
    if (!DOC_DIR_NAMES.has(entry.name.toLowerCase())) continue;
    await walkDocs(root, path.join(root, entry.name), docs, 0);
  }
}

async function walkDocs(root, dir, docs, depth) {
  if (depth > 2 || docs.length >= MAX_DOCS_PER_APP * 2) return;
  let entries = [];
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (docs.length >= MAX_DOCS_PER_APP * 2) return;
    if (entry.isDirectory()) {
      if (!IGNORE_DIRS.has(entry.name)) await walkDocs(root, path.join(dir, entry.name), docs, depth + 1);
      continue;
    }
    if (!entry.isFile()) continue;
    const lower = entry.name.toLowerCase();
    if (!lower.endsWith('.md') && !lower.endsWith('.json') && !lower.endsWith('.toml')) continue;
    await addDoc(root, path.join(dir, entry.name), docs);
  }
}

async function addDoc(root, filePath, docs) {
  try {
    const stat = await fs.stat(filePath);
    if (!stat.isFile() || stat.size > MAX_DOC_BYTES) return;
    const content = await fs.readFile(filePath, 'utf8');
    docs.push({
      path: filePath,
      relativePath: path.relative(root, filePath) || path.basename(filePath),
      basename: path.basename(filePath),
      content
    });
  } catch {
    // Ignore unreadable local docs; the gap card records missing visible documentation.
  }
}

async function analyzeApp(row, docs) {
  const docNames = docs.map((doc) => doc.relativePath);
  const text = docs.map((doc) => doc.content).join('\n');
  const packageDoc = docs.find((doc) => doc.basename.toLowerCase() === 'package.json');
  const packageInfo = parsePackage(packageDoc?.content);
  const projectVersion = docs.find((doc) => doc.relativePath === path.join('ProjectSettings', 'ProjectVersion.txt'));
  const headings = extractHeadings(docs);
  const openLines = extractOpenLines(docs);
  const commandLines = extractCommandLines(docs);
  const readmePresent = docs.some((doc) => doc.basename.toLowerCase().startsWith('readme.'));
  const agentsPresent = docs.some((doc) => doc.basename.toLowerCase() === 'agents.md');
  const manifestPresent = docs.some((doc) => ['manifest.json', 'hapa-node.json'].includes(doc.basename.toLowerCase()));
  const testSignals = [
    ...Object.keys(packageInfo.scripts || {}).filter((name) => /test|smoke|check|lint/i.test(name)),
    ...commandLines.filter((line) => /test|smoke|check|lint/i.test(line)).slice(0, 4)
  ];
  const launchSignals = [
    ...Object.keys(packageInfo.scripts || {}).filter((name) => /start|dev|serve|desktop|api|run/i.test(name)),
    ...commandLines.filter((line) => /npm run|node |python|uv |unity|electron/i.test(line)).slice(0, 4)
  ];
  const stack = inferStack({ docs, text, packageInfo, projectVersion });
  const gaps = [];
  if (!readmePresent) gaps.push('README missing');
  if (!agentsPresent) gaps.push('AGENTS.md missing');
  if (!manifestPresent) gaps.push('Hapa manifest missing');
  if (!testSignals.length) gaps.push('No visible test/smoke command');
  if (!launchSignals.length) gaps.push('No visible launch/run command');

  return {
    docNames,
    headings,
    openLines,
    commandLines,
    packageInfo,
    readmePresent,
    agentsPresent,
    manifestPresent,
    testSignals: uniqueStrings(testSignals).slice(0, 8),
    launchSignals: uniqueStrings(launchSignals).slice(0, 8),
    stack,
    gaps,
    signals: {
      docs: docs.length,
      headings: headings.length,
      open_items: openLines.length,
      launch_signals: launchSignals.length,
      test_signals: testSignals.length,
      stack
    }
  };
}

function buildCards(row, analysis) {
  const projectId = row.expected_project_id;
  const docsLabel = analysis.docNames.length ? analysis.docNames.slice(0, 6).join(', ') : 'No local docs found';
  const cards = [
    {
      taskId: `${projectId}-docs-pass`,
      title: 'Review local docs and source-truth entry points',
      description: `Quest Keeper scanned ${row.node.path}. Docs used: ${docsLabel}.`,
      column: 'done',
      owner: 'QuestKeeper',
      priority: 'P1',
      tags: ['docs', 'source-truth', 'quest-keeper'],
      acceptance: ['Documentation sources are listed on the card', 'Known gaps are captured separately', 'Claims remain tied to local files']
    }
  ];

  if (analysis.gaps.length) {
    cards.push({
      taskId: `${projectId}-docs-manifest-gaps`,
      title: 'Close documentation, manifest, and command gaps',
      description: `Visible gaps from the docs pass: ${analysis.gaps.join('; ')}.`,
      column: 'ready',
      owner: 'Blue',
      priority: analysis.gaps.includes('README missing') || analysis.gaps.includes('Hapa manifest missing') ? 'P0' : 'P1',
      tags: ['docs', 'manifest', 'protocol-gap'],
      acceptance: ['README and AGENTS.md explain current ownership and run flow', 'Hapa manifest or manifest.json identifies the node', 'Launch/test commands are documented or explicitly marked not applicable']
    });
  }

  cards.push({
    taskId: `${projectId}-runtime-test-audit`,
    title: analysis.testSignals.length || analysis.launchSignals.length ? 'Verify documented runtime and test surface' : 'Define runtime and test surface',
    description: describeRuntime(analysis),
    column: 'ready',
    owner: 'Green',
    priority: analysis.testSignals.length ? 'P1' : 'P0',
    tags: ['runtime', 'tests', 'smoke'],
    acceptance: ['Run or define the smallest local smoke path', 'Record pass/fail evidence in this board', 'Do not mutate app state outside documented local test paths']
  });

  cards.push({
    taskId: `${projectId}-source-roadmap-extract`,
    title: analysis.openLines.length ? 'Convert documented open items into scoped cards' : 'Extract concrete roadmap from source review',
    description: describeRoadmap(row, analysis),
    column: 'backlog',
    owner: 'Human',
    priority: analysis.openLines.length ? 'P1' : 'P2',
    tags: ['roadmap', 'backlog', 'human-priority'],
    acceptance: ['Split broad ideas into owner-sized cards', 'Mark inferred ideas separately from verified docs', 'Preserve human priority and app context']
  });

  if (analysis.stack.length) {
    cards.push({
      taskId: `${projectId}-stack-parity-check`,
      title: `Check ${analysis.stack.join('/')} parity against Hapa app standards`,
      description: `Detected stack signals: ${analysis.stack.join(', ')}. Compare the app against UI, CLI, API, desktop, data, and test expectations that apply to this node.`,
      column: 'backlog',
      owner: 'Overwatch',
      priority: 'P2',
      tags: ['protocol', 'stack', 'parity'],
      acceptance: ['Required Hapa surfaces are named', 'Non-applicable surfaces are justified', 'Missing surfaces become explicit follow-up cards']
    });
  }

  return cards;
}

function describeRuntime(analysis) {
  const launch = analysis.launchSignals.length ? `Launch signals: ${analysis.launchSignals.join('; ')}.` : 'No launch command was visible in scanned docs.';
  const tests = analysis.testSignals.length ? `Test signals: ${analysis.testSignals.join('; ')}.` : 'No test or smoke command was visible in scanned docs.';
  return `${launch} ${tests}`;
}

function describeRoadmap(row, analysis) {
  if (analysis.openLines.length) {
    return `Documented open/roadmap lines found in ${row.node.name}: ${analysis.openLines.slice(0, 5).join(' | ')}`;
  }
  if (analysis.headings.length) {
    return `No explicit TODO/roadmap lines were found. Use headings as source context: ${analysis.headings.slice(0, 6).join(' | ')}`;
  }
  return 'No readable roadmap docs were found. Start with source inventory, owner intent, and current app state before adding feature work.';
}

function createTaskEvent(projectId, row, card, analysis) {
  const id = `${projectId}_docs_${hash(card.taskId).slice(0, 12)}`;
  const ts = new Date().toISOString();
  return {
    id,
    ts,
    actor: 'QuestKeeper',
    type: 'task_created',
    project_id: projectId,
    task_id: card.taskId,
    parent_event_id: null,
    visibility: 'project',
    protocol: {
      truthStatus: 'verified_local_docs_scan',
      recordOwner: 'hapa-quest-keeper',
      source: 'hapa-board-doc-enrichment'
    },
    links: analysis.docNames.slice(0, 6).map((relativePath) => ({ label: relativePath, href: path.join(row.node.path, relativePath) })),
    payload: {
      taskId: card.taskId,
      title: card.title,
      description: card.description,
      column: card.column,
      owner: card.owner,
      priority: card.priority,
      node: row.node.id,
      lane: 'Docs / Roadmap',
      tags: card.tags,
      acceptance: card.acceptance,
      docScan: {
        nodePath: row.node.path,
        docsUsed: analysis.docNames,
        gaps: analysis.gaps,
        signals: analysis.signals
      }
    }
  };
}

function createCheckpointEvent(projectId, row, analysis, cards) {
  const id = `${projectId}_docs_checkpoint_${hash(projectId).slice(0, 10)}`;
  return {
    id,
    ts: new Date().toISOString(),
    actor: 'QuestKeeper',
    type: 'checkpoint',
    project_id: projectId,
    task_id: null,
    parent_event_id: null,
    visibility: 'project',
    protocol: {
      truthStatus: 'verified_local_docs_scan',
      recordOwner: 'hapa-quest-keeper',
      source: 'hapa-board-doc-enrichment'
    },
    links: analysis.docNames.slice(0, 6).map((relativePath) => ({ label: relativePath, href: path.join(row.node.path, relativePath) })),
    payload: {
      title: `${row.node.name} docs enrichment checkpoint`,
      summary: `Scanned ${analysis.docNames.length} docs/manifests and appended ${cards.length} board cards.`,
      verified: analysis.docNames.length ? analysis.docNames.slice(0, 10) : ['No readable local docs found'],
      open: analysis.gaps
    }
  };
}

function parsePackage(content) {
  if (!content) return {};
  try {
    const pkg = JSON.parse(content);
    return {
      scripts: pkg.scripts || {},
      dependencies: { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) }
    };
  } catch {
    return {};
  }
}

function extractHeadings(docs) {
  const headings = [];
  for (const doc of docs) {
    for (const line of doc.content.split(/\r?\n/)) {
      const match = /^(#{1,3})\s+(.+)$/.exec(line.trim());
      if (!match) continue;
      const heading = cleanLine(match[2]);
      if (heading && !/^table of contents$/i.test(heading)) headings.push(`${doc.relativePath}: ${heading}`);
      if (headings.length >= 14) return uniqueStrings(headings);
    }
  }
  return uniqueStrings(headings);
}

function extractOpenLines(docs) {
  const out = [];
  const pattern = /\b(todo|fixme|roadmap|next step|future|later|missing|known issue|open item|backlog|gap|planned|intended)\b/i;
  for (const doc of docs) {
    for (const line of doc.content.split(/\r?\n/)) {
      const clean = cleanLine(line);
      if (clean.length < 8 || clean.length > 220) continue;
      if (!pattern.test(clean)) continue;
      out.push(`${doc.relativePath}: ${clean}`);
      if (out.length >= 12) return uniqueStrings(out);
    }
  }
  return uniqueStrings(out);
}

function extractCommandLines(docs) {
  const out = [];
  const pattern = /\b(npm run|pnpm|yarn|node |python|uv |pytest|cargo|swift|xcodebuild|unity|electron|make |docker)\b/i;
  for (const doc of docs) {
    for (const line of doc.content.split(/\r?\n/)) {
      const clean = cleanLine(line);
      if (clean.length < 6 || clean.length > 200) continue;
      if (pattern.test(clean)) out.push(clean);
      if (out.length >= 12) return uniqueStrings(out);
    }
  }
  return uniqueStrings(out);
}

function inferStack({ docs, text, packageInfo, projectVersion }) {
  const stack = [];
  const deps = Object.keys(packageInfo.dependencies || {}).join(' ');
  if (packageInfo.scripts) stack.push('node');
  if (/react|vite|next/i.test(deps + text)) stack.push('web-ui');
  if (/electron/i.test(deps + text)) stack.push('desktop');
  if (/express|fastify|hono|http\.createServer/i.test(deps + text)) stack.push('api');
  if (/mlx|lora|qwen/i.test(text)) stack.push('mlx');
  if (/unity|ProjectSettings|\.unity/i.test(text) || projectVersion) stack.push('unity');
  if (docs.some((doc) => ['pyproject.toml', 'requirements.txt'].includes(doc.basename.toLowerCase()))) stack.push('python');
  if (/swift|xcode/i.test(text)) stack.push('apple');
  return uniqueStrings(stack).slice(0, 6);
}

function renderMarkdown(data) {
  const rows = data.apps.map((app) => `| ${escapeCell(app.node_name)} | ${escapeCell(app.project_id)} | ${app.docs_found} | ${app.cards_present} | ${app.cards_appended} | ${escapeCell(app.gaps.join('; ') || 'none')} |`).join('\n');
  return `# Hapa Board Documentation Enrichment\n\nGenerated: ${data.generated_at}\n\nApps scanned: ${data.apps_total}\nCards present: ${data.cards_present}\nCards already present: ${data.cards_already_present}\nCards appended this run: ${data.cards_appended}\nCheckpoints appended this run: ${data.checkpoints_appended}\n\n| App | Board | Docs | Cards Present | Appended | Gaps |\n| --- | --- | ---: | ---: | ---: | --- |\n${rows}\n`;
}

async function readNdjson(filePath) {
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    return raw.split(/\r?\n/).map((line) => line.trim()).filter(Boolean).map((line) => JSON.parse(line));
  } catch {
    return [];
  }
}

function docPriority(doc) {
  const lower = doc.relativePath.toLowerCase();
  if (lower.startsWith('readme')) return `0-${lower}`;
  if (lower === 'agents.md') return `1-${lower}`;
  if (lower.includes('manifest') || lower.includes('hapa-node')) return `2-${lower}`;
  if (lower === 'package.json') return `3-${lower}`;
  return `4-${lower}`;
}

function cleanLine(value) {
  return String(value || '')
    .replace(/^\s*[-*]\s+/, '')
    .replace(/`{1,3}/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function hash(value) {
  return crypto.createHash('sha1').update(String(value)).digest('hex');
}

function uniqueStrings(values) {
  return [...new Set(values.filter((value) => typeof value === 'string' && value.trim()).map((value) => value.trim()))];
}

function escapeCell(value) {
  return String(value || '').replace(/\|/g, '/');
}
