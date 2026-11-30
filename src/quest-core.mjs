import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';

import { DEFAULT_KANBAN_ROOT, DEFAULT_NODE_MAP, DEFAULT_SYSTEM_ROOT } from './config.mjs';

const QUEST_PROJECT_ID = 'hapa-quest-keeper';

function systemPath(...segments) {
  return path.join(DEFAULT_SYSTEM_ROOT, ...segments);
}

const EXTRA_NODES = [
  {
    id: 'hapa-overwatch-kanban',
    name: 'hapa-overwatch-kanban',
    path: systemPath('control-plane', 'hapa-overwatch-kanban'),
    status: 'Core',
    role: 'Reusable append-only Kanban app',
    meaning: 'Owns project-specific Hapa Kanban event logs, board projections, and review gates.',
    source: 'quest-extra'
  },
  {
    id: 'qwen-creative-writer-agent',
    name: 'QwenCreativeWriterAgent',
    path: systemPath('nodes', 'qwen-creative-writer-agent'),
    status: 'Core/prototype',
    role: 'Local Qwen creative writing and LoRA agent',
    meaning: 'MLX-backed writing, roleplay memory, Hapa dataset mining, and LoRA training.',
    source: 'quest-extra'
  },
  {
    id: 'hapa-space',
    name: 'hapa-space',
    path: systemPath('games', 'hapa-space'),
    status: 'Prototype',
    role: 'Unity Hapa Black Horizon game surface',
    meaning: 'Unity node-space/game prototype that consumes Hapa board and repo-to-ship data.',
    source: 'quest-extra'
  },
  {
    id: QUEST_PROJECT_ID,
    name: 'hapa-quest-keeper',
    path: systemPath('control-plane', 'hapa-quest-keeper'),
    status: 'Core/prototype',
    role: 'Consolidated quest and Kanban audit node',
    meaning: 'Shows Hapa-wide work state, board coverage, metrics, and cross-board discussion context.',
    source: 'quest-extra'
  }
];

const KNOWN_PROJECT_MAP = new Map([
  ['qwen-creative-writer-agent', 'qwen-creative-writer-agent'],
  ['hapa-space', 'hapa-black-horizon-mvp'],
  [QUEST_PROJECT_ID, QUEST_PROJECT_ID]
]);

export async function buildQuestSummary(options = {}) {
  const config = normalizeOptions(options);
  const [nodes, projects] = await Promise.all([discoverHapaNodes(config), readKanbanProjects(config)]);
  const audit = auditBoardCoverage(nodes, projects);
  const rollup = rollupMetrics(projects, audit);

  return {
    ok: true,
    generated_at: new Date().toISOString(),
    service: 'hapa-quest-keeper',
    kanban_root: config.kanbanRoot,
    node_map_path: config.nodeMapPath,
    rollup,
    lanes: {
      done: collectTasks(projects, ['done']),
      in_flight: collectTasks(projects, ['in_progress', 'review', 'blocked']),
      scheduled_or_intended: collectTasks(projects, ['ready', 'backlog']),
      could_do: audit
        .filter((row) => row.coverage !== 'up_to_protocol')
        .map((row) => ({
          id: `board-gap:${row.node.id}`,
          title: `${row.node.name} Kanban protocol gap`,
          owner: 'Overwatch',
          column: row.coverage === 'missing' ? 'ready' : 'review',
          project_id: row.expected_project_id,
          node_id: row.node.id,
          node_path: row.node.path,
          reason: row.coverage_reason
        }))
    },
    apps: audit,
    projects
  };
}

export async function discoverHapaNodes(options = {}) {
  const config = normalizeOptions(options);
  const mapNodes = await parseNodeMap(config.nodeMapPath);
  const discovered = await discoverDesktopHapaDirectories();
  const byId = new Map();

  for (const node of [...mapNodes, ...EXTRA_NODES, ...discovered]) {
    if (!node?.path || !node?.id) continue;
    if (byId.has(node.id)) {
      const existing = byId.get(node.id);
      byId.set(node.id, { ...node, ...existing, sources: [...new Set([...(existing.sources || [existing.source]), node.source].filter(Boolean))] });
    } else {
      byId.set(node.id, { ...node, sources: [node.source].filter(Boolean) });
    }
  }

  return [...byId.values()].sort((a, b) => priority(a).localeCompare(priority(b)) || a.id.localeCompare(b.id));
}

export async function readKanbanProjects(options = {}) {
  const config = normalizeOptions(options);
  const projectConfigDir = path.join(config.kanbanRoot, 'config', 'projects');
  const files = await listJsonFiles(projectConfigDir);
  const projects = [];

  for (const file of files) {
    const projectConfig = await readJson(file);
    if (!projectConfig?.id) continue;
    const events = await readProjectEvents(config.kanbanRoot, projectConfig);
    const projection = deriveProjectState(projectConfig, events);
    projects.push({
      ...projection,
      config_path: file,
      event_log_path: projectEventsPath(config.kanbanRoot, projectConfig.id),
      seed_path: path.join(config.kanbanRoot, projectConfig.seedEventsPath || `seed/${projectConfig.id}.events.ndjson`),
      board_url: `http://127.0.0.1:5181/?project=${encodeURIComponent(projectConfig.id)}`
    });
  }

  return projects.sort((a, b) => a.id.localeCompare(b.id));
}

export function auditBoardCoverage(nodes, projects) {
  const projectsById = new Map(projects.map((project) => [project.id, project]));
  return nodes.map((node) => {
    const expectedProjectId = expectedBoardProjectId(node);
    const project = projectsById.get(expectedProjectId);
    const configOk = !!project?.protocol?.sourceTruthHierarchy?.length && !!project?.protocol?.recordRule;
    const tasksOk = (project?.metrics?.total_tasks || 0) > 0;
    const eventsOk = (project?.metrics?.total_events || 0) > 0;
    const coverage = project && configOk && tasksOk && eventsOk ? 'up_to_protocol' : project ? 'partial' : 'missing';
    const coverageReason = coverage === 'up_to_protocol'
      ? 'Board exists with source-truth hierarchy, record rule, task seed, and event log.'
      : coverage === 'partial'
        ? 'Board exists but is missing protocol metadata, task seed, or events.'
        : 'No matching Kanban project found.';

    return {
      node,
      expected_project_id: expectedProjectId,
      board_url: `http://127.0.0.1:5181/?project=${encodeURIComponent(expectedProjectId)}`,
      coverage,
      coverage_reason: coverageReason,
      project: project ? summarizeProject(project) : null
    };
  });
}

export async function ensureBoardsForInventory(options = {}) {
  const config = normalizeOptions(options);
  const nodes = options.nodes || (await discoverHapaNodes(config));
  await fs.mkdir(path.join(config.kanbanRoot, 'config', 'projects'), { recursive: true });
  await fs.mkdir(path.join(config.kanbanRoot, 'seed'), { recursive: true });
  await fs.mkdir(path.join(config.kanbanRoot, 'data'), { recursive: true });

  const created = [];
  const existing = [];
  const repaired = [];
  const seeded = [];
  const touched = [];

  for (const node of nodes) {
    const projectId = expectedBoardProjectId(node);
    const configPath = path.join(config.kanbanRoot, 'config', 'projects', `${projectId}.json`);
    const seedPath = path.join(config.kanbanRoot, 'seed', `${projectId}.events.ndjson`);
    const dataDir = path.join(config.kanbanRoot, 'data', projectId);
    const dataPath = path.join(dataDir, 'events.ndjson');

    if (fsSync.existsSync(configPath)) {
      existing.push(projectId);
      const currentConfig = await readJson(configPath);
      const repairedConfig = repairProjectConfig(currentConfig, projectId, node);
      if (JSON.stringify(currentConfig) !== JSON.stringify(repairedConfig)) {
        await writeJsonFile(configPath, repairedConfig);
        repaired.push(projectId);
        touched.push({ action: 'repair_config', node_id: node.id, node_path: node.path, project_id: projectId, config_path: configPath });
      }

      const seedEvents = createSeedEvents(projectId, node);
      if (!fsSync.existsSync(seedPath)) {
        await fs.writeFile(seedPath, seedEvents.map((event) => JSON.stringify(event)).join('\n') + '\n', 'utf8');
        seeded.push(projectId);
        touched.push({ action: 'write_seed', node_id: node.id, node_path: node.path, project_id: projectId, seed_path: seedPath });
      }
      await fs.mkdir(dataDir, { recursive: true });
      if (!fsSync.existsSync(dataPath)) {
        await fs.copyFile(seedPath, dataPath);
        seeded.push(projectId);
        touched.push({ action: 'write_event_log', node_id: node.id, node_path: node.path, project_id: projectId, event_log_path: dataPath });
      } else {
        const events = await readNdjson(dataPath);
        if (!events.some((event) => event.type === 'task_created')) {
          const missing = seedEvents.filter((event) => !events.some((existingEvent) => existingEvent.id === event.id));
          if (missing.length) {
            await fs.appendFile(dataPath, missing.map((event) => JSON.stringify(event)).join('\n') + '\n', 'utf8');
            seeded.push(projectId);
            touched.push({ action: 'append_baseline_events', node_id: node.id, node_path: node.path, project_id: projectId, event_log_path: dataPath });
          }
        }
      }
      continue;
    }

    const projectConfig = createProjectConfig(projectId, node);
    const seedEvents = createSeedEvents(projectId, node);

    await writeJsonFile(configPath, projectConfig);
    await fs.writeFile(seedPath, seedEvents.map((event) => JSON.stringify(event)).join('\n') + '\n', 'utf8');
    await fs.mkdir(dataDir, { recursive: true });
    if (!fsSync.existsSync(dataPath)) {
      await fs.copyFile(seedPath, dataPath);
    }
    created.push(projectId);
    touched.push({ node_id: node.id, node_path: node.path, project_id: projectId, config_path: configPath, seed_path: seedPath, event_log_path: dataPath });
  }

  const afterProjects = await readKanbanProjects(config);
  const afterAudit = auditBoardCoverage(nodes, afterProjects);
  const report = {
    ok: true,
    generated_at: new Date().toISOString(),
    kanban_root: config.kanbanRoot,
    created_count: created.length,
    existing_count: existing.length,
    repaired_count: repaired.length,
    seeded_count: seeded.length,
    created,
    existing,
    repaired,
    seeded,
    touched,
    coverage: coverageCounts(afterAudit),
    audit: afterAudit
  };

  await fs.mkdir(config.auditDir, { recursive: true });
  await writeJsonFile(path.join(config.auditDir, 'hapa-node-kanban-audit.json'), report);
  await fs.writeFile(path.join(config.auditDir, 'hapa-node-kanban-audit.md'), renderAuditMarkdown(report), 'utf8');
  return report;
}

function normalizeOptions(options = {}) {
  return {
    kanbanRoot: path.resolve(options.kanbanRoot || DEFAULT_KANBAN_ROOT),
    nodeMapPath: path.resolve(options.nodeMapPath || DEFAULT_NODE_MAP),
    auditDir: path.resolve(options.auditDir || path.join(DEFAULT_SYSTEM_ROOT, 'control-plane', 'hapa-quest-keeper', 'artifacts', 'audit'))
  };
}

async function parseNodeMap(nodeMapPath) {
  if (!fsSync.existsSync(nodeMapPath)) return [];
  const raw = await fs.readFile(nodeMapPath, 'utf8');
  const lines = raw.split(/\r?\n/);
  const nodes = [];
  let section = 'Unknown';

  for (const line of lines) {
    const sectionMatch = /^##\s+(.+)$/.exec(line);
    if (sectionMatch) section = sectionMatch[1].trim();
    if (!line.startsWith('|') || line.includes('---') || line.includes('Local path')) continue;
    const cells = line.split('|').slice(1, -1).map((cell) => cell.trim());
    if (cells.length < 5) continue;
    const [nameRaw, pathRaw, status, role, meaning] = cells;
    const localPath = stripMarkdown(pathRaw).replace(/^`|`$/g, '');
    if (!path.isAbsolute(localPath)) continue;
    const name = stripMarkdown(nameRaw);
    nodes.push({
      id: slugify(path.basename(localPath) === 'cymatica' ? 'cymatica' : name),
      name,
      path: localPath,
      status,
      role,
      meaning,
      section,
      source: 'node-map'
    });
  }
  return nodes;
}

async function discoverDesktopHapaDirectories() {
  const roots = [path.join(process.env.HOME || '', 'Desktop'), process.env.HOME || ''].filter(Boolean);
  const out = [];
  for (const root of roots) {
    let entries = [];
    try {
      entries = await fs.readdir(root, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      if (!/^hapa[-_a-z0-9]+$/i.test(entry.name)) continue;
      const fullPath = path.join(root, entry.name);
      out.push({
        id: slugify(entry.name),
        name: entry.name,
        path: fullPath,
        status: 'Discovered',
        role: 'Discovered local Hapa directory',
        meaning: 'Detected by Quest Keeper directory scan; verify README/source before treating as canonical.',
        section: 'Discovered local Hapa directories',
        source: 'directory-scan'
      });
    }
  }
  return out;
}

async function listJsonFiles(dir) {
  try {
    const entries = await fs.readdir(dir, { withFileTypes: true });
    return entries.filter((entry) => entry.isFile() && entry.name.endsWith('.json')).map((entry) => path.join(dir, entry.name)).sort();
  } catch {
    return [];
  }
}

async function readProjectEvents(kanbanRoot, projectConfig) {
  const dataPath = projectEventsPath(kanbanRoot, projectConfig.id);
  const seedPath = path.join(kanbanRoot, projectConfig.seedEventsPath || `seed/${projectConfig.id}.events.ndjson`);
  const filePath = fsSync.existsSync(dataPath) ? dataPath : seedPath;
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    return raw
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => JSON.parse(line));
  } catch {
    return [];
  }
}

function deriveProjectState(projectConfig, events) {
  const tasks = new Map();
  const messages = [];
  const checkpoints = [];
  const eventTypeCounts = {};
  const actorCounts = {};
  const columns = projectConfig.columns || defaultColumns();

  for (const event of events) {
    eventTypeCounts[event.type] = (eventTypeCounts[event.type] || 0) + 1;
    actorCounts[event.actor] = (actorCounts[event.actor] || 0) + 1;
    if (event.type === 'message') messages.push(event);
    if (event.type === 'checkpoint') checkpoints.push(event);

    if (event.type === 'task_created') {
      const taskId = event.task_id || event.payload?.taskId;
      if (!taskId) continue;
      tasks.set(taskId, {
        id: taskId,
        title: event.payload?.title || taskId,
        description: event.payload?.description || '',
        column: event.payload?.column || 'backlog',
        owner: event.payload?.owner || event.actor || 'Overwatch',
        priority: event.payload?.priority || 'P2',
        node: event.payload?.node || null,
        lane: event.payload?.lane || 'Coordination',
        tags: Array.isArray(event.payload?.tags) ? event.payload.tags : [],
        acceptance: Array.isArray(event.payload?.acceptance) ? event.payload.acceptance : [],
        created_at: event.ts,
        updated_at: event.ts,
        history_count: 1,
        last_event: event
      });
      continue;
    }

    const taskId = event.task_id || event.payload?.taskId;
    if (!taskId || !tasks.has(taskId)) continue;
    const task = tasks.get(taskId);
    task.updated_at = event.ts || task.updated_at;
    task.history_count += 1;
    task.last_event = event;

    if (event.type === 'task_updated') {
      Object.assign(task, pickDefined(event.payload || {}, ['title', 'description', 'column', 'owner', 'priority', 'node', 'lane']));
      if (Array.isArray(event.payload?.tags)) task.tags = event.payload.tags;
      if (Array.isArray(event.payload?.acceptance)) task.acceptance = event.payload.acceptance;
    }
    if (event.type === 'task_moved') task.column = event.payload?.to || event.payload?.column || task.column;
    if (event.type === 'task_status_changed') task.column = normalizeTaskColumn(event.payload?.status, task.column);
    if (event.type === 'task_assigned') task.owner = event.payload?.owner || event.payload?.to || task.owner;
    if (event.type === 'task_blocked') task.column = 'blocked';
    if (event.type === 'task_unblocked') task.column = event.payload?.nextColumn || 'ready';
  }

  const taskList = [...tasks.values()].sort((a, b) => (a.created_at || '').localeCompare(b.created_at || ''));
  const columnCounts = Object.fromEntries(columns.map((column) => [column.id, 0]));
  for (const task of taskList) columnCounts[task.column] = (columnCounts[task.column] || 0) + 1;
  const done = columnCounts.done || 0;
  const total = taskList.length;

  return {
    id: projectConfig.id,
    name: projectConfig.name || projectConfig.id,
    summary: projectConfig.summary || '',
    active: projectConfig.active !== false,
    protocolVersion: projectConfig.protocolVersion || null,
    protocol: projectConfig.protocol || {},
    columns,
    actors: projectConfig.actors || [],
    tasks: taskList,
    messages,
    checkpoints,
    metrics: {
      total_tasks: total,
      total_events: events.length,
      done_tasks: done,
      in_flight_tasks: (columnCounts.in_progress || 0) + (columnCounts.review || 0) + (columnCounts.blocked || 0),
      scheduled_tasks: (columnCounts.ready || 0) + (columnCounts.backlog || 0),
      blocked_tasks: columnCounts.blocked || 0,
      progress: total ? Math.round((done / total) * 100) : 0,
      column_counts: columnCounts,
      event_type_counts: eventTypeCounts,
      actor_event_counts: actorCounts,
      last_event: events.at(-1) || null
    }
  };
}

function rollupMetrics(projects, audit) {
  const totalTasks = projects.reduce((sum, project) => sum + project.metrics.total_tasks, 0);
  const doneTasks = projects.reduce((sum, project) => sum + project.metrics.done_tasks, 0);
  return {
    apps_total: audit.length,
    boards_total: projects.length,
    boards_up_to_protocol: audit.filter((row) => row.coverage === 'up_to_protocol').length,
    boards_partial: audit.filter((row) => row.coverage === 'partial').length,
    boards_missing: audit.filter((row) => row.coverage === 'missing').length,
    total_tasks: totalTasks,
    done_tasks: doneTasks,
    in_flight_tasks: projects.reduce((sum, project) => sum + project.metrics.in_flight_tasks, 0),
    scheduled_or_intended_tasks: projects.reduce((sum, project) => sum + project.metrics.scheduled_tasks, 0),
    blocked_tasks: projects.reduce((sum, project) => sum + project.metrics.blocked_tasks, 0),
    progress: totalTasks ? Math.round((doneTasks / totalTasks) * 100) : 0,
    total_events: projects.reduce((sum, project) => sum + project.metrics.total_events, 0)
  };
}

function collectTasks(projects, columns) {
  const wanted = new Set(columns);
  return projects.flatMap((project) =>
    project.tasks
      .filter((task) => wanted.has(task.column))
      .map((task) => ({
        id: task.id,
        title: task.title,
        column: task.column,
        owner: task.owner,
        priority: task.priority,
        project_id: project.id,
        project_name: project.name,
        board_url: project.board_url,
        updated_at: task.updated_at,
        node: task.node,
        lane: task.lane
      }))
  );
}

function expectedBoardProjectId(node) {
  if (KNOWN_PROJECT_MAP.has(node.id)) return KNOWN_PROJECT_MAP.get(node.id);
  return `hapa-app-${slugify(node.id || node.name)}`;
}

function createProjectConfig(projectId, node) {
  return {
    id: projectId,
    name: `${node.name} App Kanban`,
    summary: `App-specific Hapa protocol board for ${node.name}. Role: ${node.role || 'Hapa app/node'}.`,
    active: true,
    protocolVersion: 'hapa-overwatch-kanban/0.1.0',
    seedEventsPath: `seed/${projectId}.events.ndjson`,
    columns: defaultColumns(),
    actors: defaultActors(),
    protocol: {
      sourceTruthHierarchy: [
        `Live source at ${node.path}`,
        'App README, manifest, AGENTS.md, and tests',
        'Overwatch Kanban append-only event log',
        'Hapa Quest Keeper consolidated overview',
        'Hapa Worldbuilding Wiki and Second Brain retrieval'
      ],
      recordRule: 'Every app build action, protocol audit, blocker, handoff, verification, and review note is appended as an event. The board is derived from the event log.',
      paritySurfaces: ['UI', 'API', 'CLI', 'DATA', 'DESKTOP', 'TESTS'],
      safeActionPolicy: 'This board records coordination and protocol state. Do not use it to mutate credentials, production data, generated assets, or node stores without explicit human authorization.',
      questKeeper: {
        nodeId: node.id,
        nodePath: node.path,
        source: node.source,
        consolidatedBy: 'hapa-quest-keeper'
      }
    }
  };
}

function repairProjectConfig(currentConfig, projectId, node) {
  const generated = createProjectConfig(projectId, node);
  const currentProtocol = currentConfig.protocol || {};
  return {
    ...generated,
    ...currentConfig,
    protocolVersion: currentConfig.protocolVersion || generated.protocolVersion,
    seedEventsPath: currentConfig.seedEventsPath || generated.seedEventsPath,
    columns: nonEmptyArray(currentConfig.columns) ? currentConfig.columns : generated.columns,
    actors: mergeById(generated.actors, currentConfig.actors || []),
    protocol: {
      ...generated.protocol,
      ...currentProtocol,
      sourceTruthHierarchy: nonEmptyArray(currentProtocol.sourceTruthHierarchy)
        ? uniqueStrings([...currentProtocol.sourceTruthHierarchy, ...generated.protocol.sourceTruthHierarchy])
        : generated.protocol.sourceTruthHierarchy,
      recordRule: currentProtocol.recordRule || generated.protocol.recordRule,
      paritySurfaces: uniqueStrings([...(generated.protocol.paritySurfaces || []), ...(currentProtocol.paritySurfaces || [])]),
      safeActionPolicy: currentProtocol.safeActionPolicy || generated.protocol.safeActionPolicy,
      questKeeper: {
        ...(currentProtocol.questKeeper || {}),
        nodeId: node.id,
        nodePath: node.path,
        source: node.source,
        consolidatedBy: 'hapa-quest-keeper'
      }
    }
  };
}

function createSeedEvents(projectId, node) {
  const ts = new Date().toISOString();
  const base = {
    project_id: projectId,
    parent_event_id: null,
    visibility: 'project',
    protocol: { truthStatus: 'verified_event', recordOwner: 'hapa-overwatch-kanban', source: 'hapa-quest-keeper-audit' }
  };
  const task = (index, taskId, column, owner, priority, title, description, tags, acceptance) => ({
    ...base,
    id: `${projectId}_seed_${String(index).padStart(3, '0')}`,
    ts,
    actor: 'QuestKeeper',
    type: 'task_created',
    task_id: taskId,
    links: [{ label: 'Node path', href: node.path }, { label: 'Quest Keeper', href: systemPath('control-plane', 'hapa-quest-keeper') }],
    payload: { taskId, title, description, column, owner, priority, node: node.id, lane: 'Protocol', tags, acceptance }
  });
  return [
    {
      ...base,
      id: `${projectId}_seed_001`,
      ts,
      actor: 'QuestKeeper',
      type: 'protocol_note',
      task_id: null,
      links: [{ label: 'Node path', href: node.path }, { label: 'Quest Keeper', href: systemPath('control-plane', 'hapa-quest-keeper') }],
      payload: {
        title: `${node.name} board initialized`,
        body: `Quest Keeper created this app-specific Kanban board from the Hapa inventory. Node status: ${node.status || 'unknown'}. Role: ${node.role || 'unknown'}.`
      }
    },
    task(2, `${projectId}-baseline`, 'done', 'QuestKeeper', 'P0', 'Create app Kanban baseline', 'Create the project config, seed log, source-truth hierarchy, and Quest Keeper linkage for this Hapa app/node.', ['kanban', 'baseline'], ['Project config exists', 'Seed event log exists', 'Quest Keeper can discover this board']),
    task(3, `${projectId}-protocol-audit`, 'ready', 'Overwatch', 'P0', 'Audit Hapa protocol parity', 'Review this app for UI, API, CLI, desktop, tests, docs, auth, runtime files, and board writeback expectations.', ['audit', 'protocol'], ['Protocol gaps are listed', 'Missing surfaces become backlog cards', 'Verification evidence is appended']),
    task(4, `${projectId}-state-snapshot`, 'ready', 'Blue', 'P1', 'Capture current app state', 'Record current README/manifest/test/runtime facts and separate verified source truth from inferred ecosystem role.', ['state', 'source-truth'], ['Live source or docs are inspected', 'Claims are labeled verified/inferred', 'Quest Keeper audit updates']),
    task(5, `${projectId}-roadmap-intake`, 'backlog', 'Human', 'P2', 'Fill intended and could-do backlog', 'Convert known ideas, bugs, future protocol work, and user wishes into board cards with acceptance checks.', ['roadmap', 'intake'], ['At least one intended/scheduled card is added when known', 'Could-do ideas are scoped safely', 'Human priorities are preserved']),
    {
      ...base,
      id: `${projectId}_seed_006`,
      ts,
      actor: 'QuestKeeper',
      type: 'checkpoint',
      task_id: `${projectId}-baseline`,
      links: [{ label: 'Quest Keeper app', href: systemPath('control-plane', 'hapa-quest-keeper') }],
      payload: {
        title: 'Baseline board checkpoint',
        summary: `${node.name} now has an app-specific board connected to Hapa Quest Keeper.`,
        verified: ['Board config generated', 'Seed events generated', 'Quest Keeper linkage recorded'],
        open: ['Human/agent should audit real app parity', 'Roadmap backlog needs app-specific review']
      }
    }
  ];
}

function defaultColumns() {
  return [
    { id: 'backlog', label: 'Backlog', intent: 'Known work not yet ready for an agent.' },
    { id: 'ready', label: 'Ready', intent: 'Scoped work with enough context to start.' },
    { id: 'in_progress', label: 'In Progress', intent: 'Actively owned work.' },
    { id: 'blocked', label: 'Blocked', intent: 'Work that needs a decision, dependency, or external state change.' },
    { id: 'review', label: 'Review', intent: 'Ready for Overwatch/user review and integration check.' },
    { id: 'done', label: 'Done', intent: 'Verified and recorded.' }
  ];
}

function defaultActors() {
  return [
    { id: 'QuestKeeper', label: 'QuestKeeper', role: 'Consolidated audit and board coverage agent.', color: '#37d7ff' },
    { id: 'Overwatch', label: 'Overwatch', role: 'Protocol tracker and integration watcher.', color: '#f5c85c' },
    { id: 'Blue', label: 'Blue', role: 'Source truth, data, manifests, provenance.', color: '#42b7ff' },
    { id: 'Green', label: 'Green', role: 'UI, operator workflow, QA, demo state.', color: '#4be38a' },
    { id: 'Human', label: 'Human', role: 'Project owner, reviewer, and priority authority.', color: '#d6d8ff' }
  ];
}

function projectEventsPath(kanbanRoot, projectId) {
  return path.join(kanbanRoot, 'data', projectId, 'events.ndjson');
}

function summarizeProject(project) {
  return {
    id: project.id,
    name: project.name,
    board_url: project.board_url,
    metrics: project.metrics
  };
}

function coverageCounts(audit) {
  return {
    up_to_protocol: audit.filter((row) => row.coverage === 'up_to_protocol').length,
    partial: audit.filter((row) => row.coverage === 'partial').length,
    missing: audit.filter((row) => row.coverage === 'missing').length,
    total: audit.length
  };
}

function renderAuditMarkdown(report) {
  const rows = report.audit
    .map((row) => `| ${row.node.name} | ${row.coverage} | ${row.expected_project_id} | ${row.node.path} |`)
    .join('\n');
  return `# Hapa Node Kanban Audit\n\nGenerated: ${report.generated_at}\n\nCreated boards: ${report.created_count}\nExisting boards: ${report.existing_count}\nRepaired configs: ${report.repaired_count}\nSeeded logs: ${report.seeded_count}\n\n| Node | Coverage | Project | Path |\n| --- | --- | --- | --- |\n${rows}\n`;
}

function pickDefined(input, keys) {
  const out = {};
  for (const key of keys) if (input[key] !== undefined) out[key] = input[key];
  return out;
}

async function readJson(filePath) {
  return JSON.parse(await fs.readFile(filePath, 'utf8'));
}

async function readNdjson(filePath) {
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    return raw
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => JSON.parse(line));
  } catch {
    return [];
  }
}

async function writeJsonFile(filePath, value) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function nonEmptyArray(value) {
  return Array.isArray(value) && value.length > 0;
}

function mergeById(first, second) {
  const byId = new Map();
  for (const item of [...first, ...second]) {
    if (!item?.id) continue;
    byId.set(item.id, { ...(byId.get(item.id) || {}), ...item });
  }
  return [...byId.values()];
}

function uniqueStrings(values) {
  return [...new Set(values.filter((value) => typeof value === 'string' && value.trim()).map((value) => value.trim()))];
}

function stripMarkdown(value) {
  return String(value || '')
    .replace(/`/g, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .trim();
}

export function slugify(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80) || crypto.randomUUID().slice(0, 8);
}

function priority(node) {
  const status = String(node.status || '').toLowerCase();
  if (status.includes('core')) return `0-${node.id}`;
  if (status.includes('prototype')) return `1-${node.id}`;
  if (status.includes('discovered')) return `2-${node.id}`;
  return `3-${node.id}`;
}

function normalizeTaskColumn(value, fallback) {
  const normalized = String(value || '').trim().toLowerCase().replaceAll('-', '_').replaceAll(' ', '_');
  const aliases = { complete: 'done', completed: 'done', active: 'in_progress', started: 'in_progress' };
  const candidate = aliases[normalized] || normalized;
  return ['backlog', 'ready', 'in_progress', 'blocked', 'review', 'done'].includes(candidate) ? candidate : fallback;
}
