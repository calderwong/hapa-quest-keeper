import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

import { buildQuestSummary } from './quest-core.mjs';

const execFileAsync = promisify(execFile);

export const DEFAULT_PROTOCOL_CUTOFF = '2026-05-29T00:00:00-07:00';
export const ESTIMATE_SCALE = [1, 2, 3, 5, 8, 13, 21];

const MAX_SCAN_FILES = 20000;
const MAX_TEXT_BYTES = 1024 * 1024;
const IGNORE_DIRS = new Set([
  '.git', '.hg', '.svn', '.venv', 'venv', 'node_modules', 'Library', 'Temp',
  'Build', 'build', 'dist', '.next', '.cache', 'DerivedData', 'Pods', 'vendor'
]);
const MEDIA_EXTENSIONS = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.webp', '.avif', '.heic', '.psd', '.exr',
  '.mp3', '.wav', '.m4a', '.flac', '.aac', '.mp4', '.mov', '.mkv', '.webm',
  '.fbx', '.obj', '.glb', '.gltf', '.usdz', '.splat'
]);
const TEXT_EXTENSIONS = new Set([
  '.js', '.mjs', '.cjs', '.ts', '.tsx', '.jsx', '.py', '.swift', '.kt', '.java',
  '.cs', '.cpp', '.c', '.h', '.hpp', '.rs', '.go', '.rb', '.php', '.sh', '.zsh',
  '.html', '.css', '.scss', '.less', '.json', '.jsonl', '.ndjson', '.toml', '.yaml',
  '.yml', '.md', '.mdx', '.txt', '.sql', '.graphql', '.proto', '.uxml', '.uss'
]);

const WORKSTREAMS = {
  bootstrap: { title: 'Bootstrap the application and runtime shell', lane: 'Historical / Bootstrap' },
  product_ui: { title: 'Build the product interface and interaction surfaces', lane: 'Historical / Product UI' },
  data_protocol: { title: 'Implement data, services, and protocol integrations', lane: 'Historical / Data and Protocol' },
  quality: { title: 'Establish tests, validation, and release checks', lane: 'Historical / Quality' },
  documentation: { title: 'Create product documentation and operating guidance', lane: 'Historical / Documentation' },
  media_assets: { title: 'Create and integrate application media assets', lane: 'Historical / Media' },
  core: { title: 'Implement the core application feature set', lane: 'Historical / Core' }
};

export async function backfillHistoricalAppEffort(options = {}) {
  const cutoff = options.cutoff || DEFAULT_PROTOCOL_CUTOFF;
  const cutoffMs = Date.parse(cutoff);
  if (!Number.isFinite(cutoffMs)) throw new Error(`Invalid protocol cutoff: ${cutoff}`);

  const summary = options.summary || await buildQuestSummary(options);
  const report = {
    ok: true,
    generated_at: new Date().toISOString(),
    protocol_cutoff: cutoff,
    estimation_scale: 'Fibonacci story points (1, 2, 3, 5, 8, 13, 21)',
    apps_audited: summary.apps.length,
    pre_protocol_apps: 0,
    post_protocol_apps: 0,
    unavailable_apps: 0,
    tasks_present: 0,
    tasks_appended: 0,
    points_present: 0,
    points_appended: 0,
    dry_run: Boolean(options.dryRun),
    apps: []
  };

  for (const row of summary.apps) {
    const app = await analyzeHistoricalApp(row, cutoff, cutoffMs);
    const eventPath = path.join(options.kanbanRoot || summary.kanban_root, 'data', row.expected_project_id, 'events.ndjson');
    const existingEvents = await readNdjson(eventPath);
    const existingTaskIds = new Set(existingEvents.map((event) => event.task_id || event.payload?.taskId).filter(Boolean));
    const candidates = app.preProtocol ? buildHistoricalTasks(row, app, cutoff) : [];
    const missingTasks = candidates.filter((task) => !existingTaskIds.has(task.taskId));
    const events = missingTasks.map((task) => createHistoricalTaskEvent(row, task, app, cutoff));

    if (events.length) {
      events.push(createCheckpointEvent(row, app, missingTasks, cutoff));
      if (!options.dryRun) {
        await fs.mkdir(path.dirname(eventPath), { recursive: true });
        await fs.appendFile(eventPath, `${events.map((event) => JSON.stringify(event)).join('\n')}\n`, 'utf8');
      }
    }

    const presentPoints = candidates.reduce((sum, task) => sum + task.estimate, 0);
    const appendedPoints = missingTasks.reduce((sum, task) => sum + task.estimate, 0);
    report.pre_protocol_apps += app.preProtocol ? 1 : 0;
    report.post_protocol_apps += app.available && !app.preProtocol ? 1 : 0;
    report.unavailable_apps += app.available ? 0 : 1;
    report.tasks_present += candidates.length;
    report.tasks_appended += missingTasks.length;
    report.points_present += presentPoints;
    report.points_appended += appendedPoints;
    report.apps.push({
      node_id: row.node.id,
      node_name: row.node.name,
      node_path: row.node.path,
      project_id: row.expected_project_id,
      available: app.available,
      pre_protocol: app.preProtocol,
      creation_evidence: app.creationEvidence,
      evidence_mode: app.evidenceMode,
      source_files: app.sourceFileCount,
      historical_commits: app.commitCount,
      tasks_present: candidates.length,
      tasks_appended: missingTasks.length,
      points_present: presentPoints,
      points_appended: appendedPoints,
      task_ids: candidates.map((task) => task.taskId)
    });
  }

  if (options.auditDir && !options.dryRun) {
    await fs.mkdir(options.auditDir, { recursive: true });
    await fs.writeFile(path.join(options.auditDir, 'hapa-historical-app-backfill.json'), `${JSON.stringify(report, null, 2)}\n`, 'utf8');
    await fs.writeFile(path.join(options.auditDir, 'hapa-historical-app-backfill.md'), renderMarkdown(report), 'utf8');
  }
  return report;
}

async function analyzeHistoricalApp(row, cutoff, cutoffMs) {
  const root = row.node.path;
  if (!root || !fsSync.existsSync(root)) {
    return { available: false, preProtocol: false, creationEvidence: null, evidenceMode: 'unavailable', groups: new Map(), sourceFileCount: 0, commitCount: 0 };
  }

  const rootStat = await fs.stat(root);
  const birthtimeMs = validBirthtime(rootStat.birthtimeMs) ? rootStat.birthtimeMs : rootStat.ctimeMs;
  const preProtocol = birthtimeMs < cutoffMs;
  const creationEvidence = {
    type: validBirthtime(rootStat.birthtimeMs) ? 'filesystem_birthtime' : 'filesystem_ctime_fallback',
    observed_at: new Date(birthtimeMs).toISOString(),
    cutoff
  };
  if (!preProtocol) {
    return { available: true, preProtocol, creationEvidence, evidenceMode: 'creation-date-only', groups: new Map(), sourceFileCount: 0, commitCount: 0 };
  }

  const gitEvidence = await collectGitEvidence(root, cutoff);
  if (gitEvidence.commitCount > 0 && gitEvidence.groups.size > 0) {
    return { available: true, preProtocol, creationEvidence, evidenceMode: 'git-history', ...gitEvidence };
  }

  const fileEvidence = await collectFilesystemEvidence(root, cutoffMs);
  return { available: true, preProtocol, creationEvidence, evidenceMode: 'filesystem-snapshot', commitCount: 0, ...fileEvidence };
}

async function collectGitEvidence(root, cutoff) {
  try {
    await execFileAsync('git', ['-C', root, 'rev-parse', '--is-inside-work-tree'], { timeout: 10000 });
    const { stdout } = await execFileAsync('git', [
      '-C', root, 'log', '--all', `--before=${cutoff}`, '--reverse',
      '--format=@@COMMIT@@%H%x09%aI%x09%s', '--numstat'
    ], { timeout: 60000, maxBuffer: 64 * 1024 * 1024 });
    const groups = new Map();
    let current = null;
    let commitCount = 0;
    for (const rawLine of stdout.split(/\r?\n/)) {
      if (rawLine.startsWith('@@COMMIT@@')) {
        const [hash, date, ...subjectParts] = rawLine.slice(10).split('\t');
        current = { hash, date, subject: subjectParts.join('\t') };
        commitCount += 1;
        continue;
      }
      const match = /^(\d+|-)\t(\d+|-)\t(.+)$/.exec(rawLine);
      if (!match || !current) continue;
      const filePath = normalizeGitPath(match[3]);
      const group = ensureGroup(groups, classifyWorkstream(filePath));
      group.files.add(filePath);
      group.lines += numberOrZero(match[1]) + numberOrZero(match[2]);
      group.commits.add(current.hash);
      group.start = earlier(group.start, current.date);
      group.end = later(group.end, current.date);
      if (group.subjects.length < 8 && current.subject && !group.subjects.includes(current.subject)) group.subjects.push(current.subject);
    }
    return { groups, sourceFileCount: new Set([...groups.values()].flatMap((group) => [...group.files])).size, commitCount };
  } catch {
    return { groups: new Map(), sourceFileCount: 0, commitCount: 0 };
  }
}

async function collectFilesystemEvidence(root, cutoffMs) {
  const groups = new Map();
  const queue = [root];
  let scanned = 0;
  while (queue.length && scanned < MAX_SCAN_FILES) {
    const dir = queue.shift();
    let entries = [];
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (scanned >= MAX_SCAN_FILES) break;
      if (entry.isSymbolicLink()) continue;
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (!IGNORE_DIRS.has(entry.name)) queue.push(fullPath);
        continue;
      }
      if (!entry.isFile()) continue;
      scanned += 1;
      let stat;
      try {
        stat = await fs.stat(fullPath);
      } catch {
        continue;
      }
      const observedMs = validBirthtime(stat.birthtimeMs) ? stat.birthtimeMs : stat.mtimeMs;
      if (observedMs >= cutoffMs) continue;
      const relativePath = path.relative(root, fullPath);
      const group = ensureGroup(groups, classifyWorkstream(relativePath));
      group.files.add(relativePath);
      group.bytes += stat.size;
      group.start = earlier(group.start, new Date(observedMs).toISOString());
      group.end = later(group.end, new Date(observedMs).toISOString());
      if (stat.size <= MAX_TEXT_BYTES && TEXT_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) {
        try {
          const content = await fs.readFile(fullPath, 'utf8');
          group.lines += content.split(/\r?\n/).length;
        } catch {
          // File counts and byte evidence remain valid when text cannot be decoded.
        }
      }
    }
  }
  return { groups, sourceFileCount: [...groups.values()].reduce((sum, group) => sum + group.files.size, 0) };
}

export function classifyWorkstream(filePath) {
  const value = String(filePath || '').replaceAll('\\', '/').toLowerCase();
  const base = path.posix.basename(value);
  const extension = path.posix.extname(base);
  if (/(^|\/)(test|tests|spec|specs|__tests__|qa)(\/|$)/.test(value) || /\.(test|spec)\./.test(base)) return 'quality';
  if (base === 'readme.md' || base === 'agents.md' || /(^|\/)(docs?|documentation|operations)(\/|$)/.test(value) || extension === '.md') return 'documentation';
  if (MEDIA_EXTENSIONS.has(extension) || /(^|\/)(assets?|media|images?|audio|video|textures?|models?)(\/|$)/.test(value)) return 'media_assets';
  if (/(^|\/)(components?|pages?|views?|ui|styles?|renderer|web)(\/|$)/.test(value) || ['.html', '.css', '.scss', '.tsx', '.jsx'].includes(extension)) return 'product_ui';
  if (/(^|\/)(api|server|backend|electron|database|db|data|protocol|scripts?|services?)(\/|$)/.test(value) || /(^|\/)(hapa-node|manifest|package|pyproject|cargo)\./.test(value)) return 'data_protocol';
  if (/(^|\/)(src|app|lib|core|runtime|main)(\/|$)/.test(value) || TEXT_EXTENSIONS.has(extension)) return 'core';
  return 'bootstrap';
}

export function estimateStoryPoints({ files = 0, lines = 0, commits = 0, bytes = 0 }) {
  const effectiveLines = lines || Math.ceil(bytes / 80);
  const score = Math.log2(1 + effectiveLines / 40) * 2 + Math.sqrt(files) + Math.log2(1 + commits) * 2;
  if (score <= 3) return 1;
  if (score <= 5) return 2;
  if (score <= 8) return 3;
  if (score <= 12) return 5;
  if (score <= 18) return 8;
  if (score <= 26) return 13;
  return 21;
}

function buildHistoricalTasks(row, app, cutoff) {
  return [...app.groups.entries()]
    .filter(([, group]) => group.files.size > 0)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([workstream, group]) => {
      const definition = WORKSTREAMS[workstream] || WORKSTREAMS.core;
      const estimate = estimateStoryPoints({ files: group.files.size, lines: group.lines, commits: group.commits.size, bytes: group.bytes });
      const examples = [...group.files].sort().slice(0, 6);
      return {
        taskId: `${row.expected_project_id}-historical-${workstream}`,
        title: definition.title,
        description: `Historical reconstruction from ${app.evidenceMode}: ${group.files.size} files, ${group.lines} changed/source lines, ${group.commits.size} commits, and ${group.bytes} bytes observed before the Kanban protocol cutoff.`,
        lane: definition.lane,
        estimate,
        workstream,
        start: group.start || app.creationEvidence.observed_at,
        end: group.end || cutoff,
        examples,
        subjects: group.subjects.slice(0, 5),
        basis: { files: group.files.size, lines: group.lines, commits: group.commits.size, bytes: group.bytes, formula: 'log-scaled change volume mapped to Fibonacci 1/2/3/5/8/13/21' }
      };
    });
}

function createHistoricalTaskEvent(row, task, app, cutoff) {
  const projectId = row.expected_project_id;
  return {
    id: `${projectId}_historical_${hash(task.taskId).slice(0, 12)}`,
    ts: new Date().toISOString(),
    actor: 'QuestKeeper',
    type: 'task_created',
    project_id: projectId,
    task_id: task.taskId,
    parent_event_id: null,
    visibility: 'project',
    protocol: {
      truthStatus: 'inferred_historical_backfill',
      recordOwner: 'hapa-quest-keeper',
      source: 'pre-kanban-repository-evidence'
    },
    links: task.examples.map((relativePath) => ({ label: relativePath, href: path.join(row.node.path, relativePath) })),
    payload: {
      taskId: task.taskId,
      title: task.title,
      description: task.description,
      column: 'done',
      owner: 'Historical',
      priority: 'P2',
      node: row.node.id,
      lane: task.lane,
      tags: ['historical-backfill', 'pre-kanban', 'sprint-poker', task.workstream],
      acceptance: ['Repository evidence predates the protocol cutoff', 'Estimate basis is recorded', 'Backfill remains labeled inferred rather than contemporaneous board truth'],
      estimate: task.estimate,
      estimateScale: 'fibonacci_story_points',
      historical: {
        backfill: true,
        protocolCutoff: cutoff,
        periodStart: task.start,
        periodEnd: task.end,
        creationEvidence: app.creationEvidence,
        evidenceMode: app.evidenceMode,
        representativeFiles: task.examples,
        commitSubjects: task.subjects,
        estimateBasis: task.basis
      }
    }
  };
}

function createCheckpointEvent(row, app, tasks, cutoff) {
  const points = tasks.reduce((sum, task) => sum + task.estimate, 0);
  return {
    id: `${row.expected_project_id}_historical_checkpoint_${hash(row.expected_project_id).slice(0, 10)}`,
    ts: new Date().toISOString(),
    actor: 'QuestKeeper',
    type: 'checkpoint',
    project_id: row.expected_project_id,
    task_id: null,
    parent_event_id: null,
    visibility: 'project',
    protocol: { truthStatus: 'inferred_historical_backfill', recordOwner: 'hapa-quest-keeper', source: 'pre-kanban-repository-evidence' },
    links: [{ label: 'App source', href: row.node.path }],
    payload: {
      title: `${row.node.name} pre-Kanban effort backfilled`,
      summary: `Added ${tasks.length} historical build tasks totaling ${points} Sprint Poker points from ${app.evidenceMode}.`,
      verified: [`App root predates ${cutoff}`, `${app.sourceFileCount} source/evidence files were classified`],
      inferred: ['Task boundaries and estimates were reconstructed after the work occurred'],
      estimateScale: 'fibonacci_story_points'
    }
  };
}

function ensureGroup(groups, key) {
  if (!groups.has(key)) groups.set(key, { files: new Set(), commits: new Set(), lines: 0, bytes: 0, start: null, end: null, subjects: [] });
  return groups.get(key);
}

function validBirthtime(value) {
  return Number.isFinite(value) && value > 0;
}

function normalizeGitPath(value) {
  const renameMatch = /^(.*)\{(.+) => (.+)\}(.*)$/.exec(value);
  return renameMatch ? `${renameMatch[1]}${renameMatch[3]}${renameMatch[4]}` : value;
}

function numberOrZero(value) {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : 0;
}

function earlier(current, candidate) {
  if (!candidate) return current;
  return !current || candidate < current ? candidate : current;
}

function later(current, candidate) {
  if (!candidate) return current;
  return !current || candidate > current ? candidate : current;
}

function hash(value) {
  return crypto.createHash('sha1').update(String(value)).digest('hex');
}

async function readNdjson(filePath) {
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    return raw.split(/\r?\n/).map((line) => line.trim()).filter(Boolean).map((line) => JSON.parse(line));
  } catch {
    return [];
  }
}

function renderMarkdown(report) {
  const rows = report.apps.map((app) => `| ${escapeCell(app.node_name)} | ${app.pre_protocol ? 'yes' : 'no'} | ${escapeCell(app.evidence_mode)} | ${app.tasks_present} | ${app.points_present} | ${app.tasks_appended} |`).join('\n');
  return `# Hapa Historical App Effort Backfill\n\nGenerated: ${report.generated_at}\nProtocol cutoff: ${report.protocol_cutoff}\n\nApps audited: ${report.apps_audited}\nPre-protocol apps: ${report.pre_protocol_apps}\nHistorical tasks represented: ${report.tasks_present}\nHistorical Sprint Poker points represented: ${report.points_present}\nTasks appended this run: ${report.tasks_appended}\nPoints appended this run: ${report.points_appended}\n\n| App | Pre-protocol | Evidence | Tasks | Points | Appended |\n| --- | --- | --- | ---: | ---: | ---: |\n${rows}\n`;
}

function escapeCell(value) {
  return String(value || '').replaceAll('|', '\\|').replaceAll('\n', ' ');
}
