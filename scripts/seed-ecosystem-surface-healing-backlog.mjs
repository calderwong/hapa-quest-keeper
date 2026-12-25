#!/usr/bin/env node
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { loadConfig } from '../src/config.mjs';

const SOURCE = 'hapa-ecosystem-surface-healing-backlog-2026-07-11';
const SCHEMA = 'hapa.ecosystem-surface-healing-backlog.v1';
const SURFACES = ['API', 'CLI', 'UI'];
const FALLBACK_PROJECT_ID = 'hapa-ecosystem-packaging-quest';
const ORCHESTRATION_PROJECT_ID = 'hapa-quest-keeper';
const HOME = os.homedir();
const DEFAULT_DASHBOARD_DATA = path.join(HOME, 'Documents', 'Codex', '2026-06-29', 'can', 'work', 'hapa-productivity-metrics-dashboard', 'public', 'data', 'dashboard-data.json');
const DEFAULT_AUDIT_CSV = path.join(HOME, 'Documents', 'Codex', '2026-07-10', 'i-want-you-to-consolidate-metrics-2', 'outputs', 'hapa-kanban-productivity-dashboard', 'public', 'data', 'ecosystem-node-audit.csv');
const SECOND_BRAIN_ROOT = process.env.HAPA_SECOND_BRAIN_ROOT
  || path.join(HOME, 'Documents', 'Codex', '2026-05-25', 'can-you-grab-my-1-amazon', 'hapa_second_brain');

const CONFIRMED_ALIASES = new Map(Object.entries({
  'hapa omnivoice calder twin': 'hapa-app-omnivoice-calder-twin',
  'hapa avatars pose reference sheets for 3d generative ai': 'hapa-app-hapa-avatars-pose-references',
  'hapa drama desktop': 'hapa-app-hapa-drama',
  'hapa living comic book': 'hapa-app-hapa-living-comic',
  'hapa trellis desktop': 'hapa-app-hapa-trellis',
  'hapa video desktop': 'hapa-app-hapa-video',
  'project cymatica vision': 'hapa-app-cymatica',
  'hapa quest keeper': 'hapa-quest-keeper',
  'hapa avatar builder': 'hapa-app-hapa-avatar-builder'
}));

// These inventory rows may be support folders, generated artifacts, backups,
// or aliases. They must be classified before anyone manufactures a triad.
const CLASSIFICATION_FIRST = new Set([
  'Bard-node.rtfd',
  'Consul Node Source Spec from ChatGPT Export',
  'Desktop Repository Demo Coverage',
  'docs',
  'Hapa Exports Staging',
  'Hapa Forge Studio Source Digest',
  'Hapa Lore Intro Video',
  'Hapa Node Registry',
  'Hapa Space Burstdebuginformation Donotship',
  'Hapa Space Ui.App.Backup 20260623 140119',
  'HapaGemy Node Source Digest',
  'hapa-dev-campfire-me-starter.rtfd',
  'hapa-media-snapshot-12-25-2025',
  'MassiveHistory chunks',
  'mtplx',
  'Node Capability Matrix',
  'Node Graph v2',
  'Node Registry Mesh',
  'Red-Seed-Consul-Nodes-Merge-SilconGameEngine-Blue-Architect.rtfd',
  'resources',
  'scripts',
  'src',
  'tests'
]);

const args = new Set(process.argv.slice(2));
const dryRun = args.has('--dry-run');
const config = loadConfig();
const dashboardDataPath = path.resolve(process.env.HAPA_ECOSYSTEM_AUDIT_JSON || DEFAULT_DASHBOARD_DATA);
const auditCsvPath = path.resolve(process.env.HAPA_ECOSYSTEM_AUDIT_CSV || DEFAULT_AUDIT_CSV);
const reportJsonPath = path.join(config.auditDir, 'hapa-ecosystem-surface-healing-backlog.json');
const reportMarkdownPath = path.join(config.auditDir, 'hapa-ecosystem-surface-healing-backlog.md');

const dashboard = JSON.parse(await fs.readFile(dashboardDataPath, 'utf8'));
const audit = dashboard.ecosystem_audit;
if (!audit || !Array.isArray(audit.nodes)) {
  throw new Error(`No ecosystem_audit.nodes array found in ${dashboardDataPath}`);
}

const projectConfigs = await loadProjectConfigs(config.kanbanRoot);
const routableConfigs = projectConfigs.filter((project) => (
  project.protocol?.questKeeper?.nodePath
  && (project.id.startsWith('hapa-app-') || project.id === ORCHESTRATION_PROJECT_ID)
));
const configById = new Map(projectConfigs.map((project) => [project.id, project]));

for (const requiredProject of [FALLBACK_PROJECT_ID, ORCHESTRATION_PROJECT_ID]) {
  if (!configById.has(requiredProject)) throw new Error(`Missing board config: ${requiredProject}`);
}

const existing = await loadExistingBoardRecords(config.kanbanRoot, projectConfigs);
const taskPlans = [];
const entityRows = [];

for (const node of audit.nodes) {
  const mapping = mapEntityToBoard(node, routableConfigs, configById);
  const observed = surfaceStates(node, 'observed');
  const missing = SURFACES.filter((surface) => ['missing', 'planned'].includes(surfaceStatus(node, surface)));
  const entityTasks = [];

  if (observed.length) {
    const plan = buildWaveOneTask(node, observed, missing, mapping);
    taskPlans.push(plan);
    entityTasks.push(plan.taskId);
  }

  if (missing.length) {
    const plan = buildWaveTwoTask(node, observed, missing, mapping);
    taskPlans.push(plan);
    entityTasks.push(plan.taskId);
  }

  if (isDeclaredTriad(node) && !node.explicit_parity) {
    const plan = buildParityHardeningTask(node, mapping);
    taskPlans.push(plan);
    entityTasks.push(plan.taskId);
  } else if (node.compliance_state === 'Full declared surface parity') {
    const plan = buildRuntimeCertificationTask(node, mapping);
    taskPlans.push(plan);
    entityTasks.push(plan.taskId);
  }

  entityRows.push({
    key: node.key,
    name: node.name,
    registry_state: node.registry_state,
    implementation_status: node.implementation_status,
    api_status: node.api_status,
    cli_status: node.cli_status,
    ui_status: node.ui_status,
    project_id: mapping.projectId,
    routing: mapping.method,
    routing_confidence: mapping.confidence,
    fallback: mapping.fallback,
    task_ids: entityTasks
  });
}

assertUniquePlans(taskPlans);
const uncovered = entityRows.filter((row) => row.task_ids.length === 0);
if (uncovered.length) {
  throw new Error(`Audit entities without a healing or verification task: ${uncovered.map((row) => row.name).join(', ')}`);
}

const surfaceTaskIds = taskPlans.map((plan) => plan.taskId);
const orchestrationPlan = buildOrchestrationTask(audit, entityRows, surfaceTaskIds);
taskPlans.push(orchestrationPlan);

const phaseOrder = new Map([
  ['wave-1', 1],
  ['wave-2', 2],
  ['parity-hardening', 3],
  ['runtime-certification', 4],
  ['orchestration', 5]
]);
taskPlans.sort((a, b) => (
  (phaseOrder.get(a.phase) || 99) - (phaseOrder.get(b.phase) || 99)
  || a.entityName.localeCompare(b.entityName)
));

const warnings = buildDriftWarnings(audit, entityRows, taskPlans);
const report = {
  schema: SCHEMA,
  generated_at: new Date().toISOString(),
  dry_run: dryRun,
  source: SOURCE,
  source_dashboard_data: dashboardDataPath,
  source_audit_csv: auditCsvPath,
  report_markdown: reportMarkdownPath,
  summary: summarizePlans(audit, entityRows, taskPlans),
  warnings,
  mutation: {
    task_events_appended: 0,
    task_events_already_present: 0,
    task_events_cross_project_conflict: 0,
    task_events_present_after_run: countPresentPlans(taskPlans, existing),
    parent_comments_appended: 0,
    parent_comments_already_present: 0,
    checkpoints_appended: 0
  },
  entities: entityRows,
  tasks: taskPlans.map(publicPlan)
};

await fs.mkdir(config.auditDir, { recursive: true });
await writeReport(report, reportJsonPath, reportMarkdownPath);

if (!dryRun) {
  const coreUrl = pathToFileURL(path.join(config.kanbanRoot, 'src', 'overwatch-core.mjs')).href;
  const { appendEvent } = await import(coreUrl);

  for (const plan of taskPlans) {
    const result = await appendPlan({ plan, appendEvent, existing, report });
    if (result === 'appended') report.mutation.task_events_appended += 1;
    if (result === 'present') report.mutation.task_events_already_present += 1;
    if (result === 'cross-project-conflict') report.mutation.task_events_cross_project_conflict += 1;
  }

  report.mutation.task_events_present_after_run = countPresentPlans(taskPlans, existing);

  for (const parent of buildParentComments(report)) {
    const result = await appendParentComment({ parent, appendEvent, existing });
    if (result === 'appended') report.mutation.parent_comments_appended += 1;
    if (result === 'present') report.mutation.parent_comments_already_present += 1;
  }

  const checkpointResult = await appendCheckpoint({ report, appendEvent, existing });
  if (checkpointResult === 'appended') report.mutation.checkpoints_appended += 1;

  report.generated_at = new Date().toISOString();
  await writeReport(report, reportJsonPath, reportMarkdownPath);
}

console.log(JSON.stringify({
  ok: true,
  dry_run: dryRun,
  ...report.summary,
  mutation: report.mutation,
  warnings,
  report: reportJsonPath,
  markdown: reportMarkdownPath
}, null, 2));

async function loadProjectConfigs(kanbanRoot) {
  const dir = path.join(kanbanRoot, 'config', 'projects');
  const files = (await fs.readdir(dir)).filter((file) => file.endsWith('.json')).sort();
  return Promise.all(files.map(async (file) => JSON.parse(await fs.readFile(path.join(dir, file), 'utf8'))));
}

async function loadExistingBoardRecords(kanbanRoot, projects) {
  const byProject = new Map();
  const taskProjects = new Map();
  for (const project of projects) {
    const eventPath = path.join(kanbanRoot, 'data', project.id, 'events.ndjson');
    const events = await readNdjson(eventPath);
    const eventIds = new Set();
    const taskIds = new Set();
    const dedupeKeys = new Set();
    for (const event of events) {
      if (event.id) eventIds.add(event.id);
      const taskId = event.task_id || event.payload?.taskId;
      if (event.type === 'task_created' && taskId) {
        taskIds.add(taskId);
        if (!taskProjects.has(taskId)) taskProjects.set(taskId, new Set());
        taskProjects.get(taskId).add(project.id);
      }
      if (event.payload?.dedupeKey) dedupeKeys.add(event.payload.dedupeKey);
    }
    byProject.set(project.id, { eventIds, taskIds, dedupeKeys, events });
  }
  return { byProject, taskProjects };
}

async function readNdjson(filePath) {
  if (!fsSync.existsSync(filePath)) return [];
  return (await fs.readFile(filePath, 'utf8'))
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line, index) => {
      try {
        return JSON.parse(line);
      } catch (error) {
        throw new Error(`${filePath}:${index + 1}: ${error.message}`);
      }
    });
}

function mapEntityToBoard(node, projects, configMap) {
  const normalizedName = normalizeIdentity(node.name);
  const aliasProject = CONFIRMED_ALIASES.get(normalizedName);
  if (aliasProject) {
    if (!configMap.has(aliasProject)) throw new Error(`Confirmed alias board missing: ${node.name} -> ${aliasProject}`);
    return { projectId: aliasProject, method: 'confirmed alias', confidence: 'identity-safe', fallback: false };
  }

  const evidencePaths = new Set([
    ...(node.implementation_paths || []),
    ...(node.manifest_paths || []).map((manifestPath) => path.dirname(manifestPath))
  ].map(normalizePath));
  const exactPath = projects.filter((project) => evidencePaths.has(normalizePath(project.protocol.questKeeper.nodePath)));
  if (exactPath.length === 1) {
    return { projectId: exactPath[0].id, method: 'exact source path', confidence: 'identity-safe', fallback: false };
  }

  const entityIds = new Set([
    node.name,
    ...(node.manifest_ids || [])
  ].map(normalizeIdentity));
  const exactId = projects.filter((project) => {
    const ids = [
      project.protocol.questKeeper.nodeId,
      project.id.replace(/^hapa-app-/, ''),
      String(project.name || '').replace(/ App Kanban$/, '')
    ].map(normalizeIdentity);
    return ids.some((id) => entityIds.has(id));
  });
  if (exactId.length === 1) {
    return { projectId: exactId[0].id, method: 'exact canonical id', confidence: 'identity-safe', fallback: false };
  }

  return {
    projectId: FALLBACK_PROJECT_ID,
    method: exactPath.length > 1 || exactId.length > 1 ? 'identity ambiguity intake' : 'unboarded identity intake',
    confidence: 'classification required',
    fallback: true,
    proposedProjectId: `hapa-app-${slugify(node.name)}`
  };
}

function buildWaveOneTask(node, observed, missing, mapping) {
  const slug = slugify(node.name);
  const surfaceKey = observed.map((surface) => surface.toLowerCase()).join('-');
  const taskId = `surface-docs-${slug}-${surfaceKey}-v1`;
  const fallbackPrefix = mapping.fallback ? 'Resolve identity, then verify and document' : 'Verify and document';
  const acceptance = [];
  if (mapping.fallback) {
    acceptance.push('Resolve the canonical entity ID, aliases, owning source root, and whether this row is an app/node, packaged shell, artifact, or alias; if it is an alias, heal the canonical node and record the relationship instead of inventing another app.');
    acceptance.push(`Create or route to the canonical app board through Quest Keeper once identity is verified; suggested board ID ${mapping.proposedProjectId} is provisional only.`);
  }
  acceptance.push(`Inspect or run the real ${formatList(observed)} entrypoint and attach source path plus command, route, screenshot, or other reproducible evidence; disprove false-positive heuristics explicitly.`);
  acceptance.push('Create or update hapa-node.json so it declares only verified surfaces, canonical ID, aliases, owner, capabilities, use case, implementation root, auth/port when applicable, and documentation links.');
  acceptance.push(...surfaceDocumentationAcceptance(observed));
  acceptance.push('Register the canonical ID and aliases in the Second Brain node registry/wiki, Quest Keeper, and the Hapa Dash/Node Space discovery path so entry through API, CLI, or UI resolves to the same entity.');
  acceptance.push(`Declare API/CLI/UI parity truthfully, record a dated runtime status, and hand the still-missing ${missing.length ? formatList(missing) : 'no'} surfaces to the linked Wave 2 or verification gate.`);

  return makePlan({
    node,
    mapping,
    phase: 'wave-1',
    taskId,
    title: `${fallbackPrefix} ${formatList(observed)} ${plural(observed.length, 'surface', 'surfaces')} for ${node.name}`,
    description: `The ecosystem audit observed ${formatList(observed)} implementation evidence but found no matched declaration for those surfaces. This is inventory evidence, not runtime certification. Current API/CLI/UI states: ${node.api_status}/${node.cli_status}/${node.ui_status}.`,
    column: 'ready',
    owner: 'Blue',
    priority: 'P0',
    lane: 'Wave 1 / Existing Surface Documentation',
    tags: ['wave-1', 'surface-docs', 'hapa-compliance', 'source-truth', ...observed.map((surface) => surface.toLowerCase())],
    acceptance,
    evidenceRequirements: [
      'Source path and reproducible entrypoint evidence for every claimed observed surface',
      'Updated manifest and operator documentation linked on the board',
      'Registry/findability writeback with canonical ID and aliases',
      'Dated smoke/runtime result or an explicit not-yet-tested status'
    ],
    estimate: pokerForSurfaceCount(observed.length, [3, 5, 8]),
    dedupeKey: `hapa-compliance/${slug}/wave-1/${surfaceKey}/v1`,
    observed,
    missing
  });
}

function buildWaveTwoTask(node, observed, missing, mapping) {
  const slug = slugify(node.name);
  const gapKey = missing.map((surface) => surface.toLowerCase()).join('-');
  const proposed = node.registry_state === 'Proposed';
  const knowledgeOnly = /knowledge/i.test(node.implementation_status || '');
  const classification = !proposed && (knowledgeOnly || mapping.fallback || CLASSIFICATION_FIRST.has(node.name));
  const dependsOn = observed.length ? [`surface-docs-${slug}-${observed.map((surface) => surface.toLowerCase()).join('-')}-v1`] : [];

  if (proposed) {
    return makePlan({
      node,
      mapping,
      phase: 'wave-2',
      taskId: `surface-architecture-${slug}-v1`,
      title: `Decide promotion and specify ${formatList(missing)} contract for ${node.name}`,
      description: `This is a proposed node with no verified ${formatList(missing)} surface evidence. Decide whether to promote, consolidate, defer, or retire it before implementation is claimed.`,
      column: 'backlog',
      owner: 'Overwatch',
      priority: 'P2',
      lane: 'Wave 2 / Proposed Surface Architecture',
      tags: ['wave-2', 'surface-architecture', 'proposal', 'hapa-compliance', ...missing.map((surface) => surface.toLowerCase())],
      acceptance: [
        'Record a promote, consolidate, defer, or retire decision with owner, rationale, dependencies, and canonical identity/aliases.',
        `If promoted, specify the minimum usable ${formatList(missing)} operations over one shared capability and entity identity contract.`,
        'Define manifest, registry, Quest Keeper board, auth, documentation, smoke-test, and cross-entry findability requirements before build work starts.',
        'If consolidated or retired, point every known alias/source record at the canonical parent and preserve provenance.'
      ],
      evidenceRequirements: ['Human/owner disposition', 'Surface contract or canonical-parent link', 'Registry and board writeback'],
      estimate: 8,
      dedupeKey: `hapa-compliance/${slug}/wave-2/architecture-${gapKey}/v1`,
      dependsOn,
      observed,
      missing
    });
  }

  if (classification) {
    return makePlan({
      node,
      mapping,
      phase: 'wave-2',
      taskId: `registry-discovery-${slug}-v1`,
      title: `Locate and classify implementation; define ${formatList(missing)} path for ${node.name}`,
      description: `The audit cannot safely prove an owning implementation for this entity or must first classify it as an app/node, alias, support folder, dataset, build artifact, backup, or specification. Missing surface states: ${formatList(missing)}.`,
      column: 'backlog',
      owner: 'Blue',
      priority: mapping.fallback && !knowledgeOnly ? 'P0' : 'P1',
      lane: 'Wave 2 / Identity and Implementation Discovery',
      tags: ['wave-2', 'identity-resolution', 'implementation-discovery', 'registry', 'hapa-compliance'],
      acceptance: [
        'Resolve canonical identity, aliases, owner, source root, and evidence lineage; record explicitly when no implementation can be found.',
        'Classify the record as app/node, alias, specification, node map, support folder, dataset/media asset, generated artifact, backup, or stale duplicate.',
        `For a real app/node, create or update its hapa-node.json and Quest Keeper board, then add concrete ${formatList(missing)} implementation/documentation children.`,
        'For a non-app or alias, link it to the canonical parent, document the exemption rationale, and remove it from independent app compliance denominators without deleting provenance.',
        'Update Second Brain, Quest Keeper, and Hapa Dash/Node Space registry aliases so every entry path resolves to the same canonical entity.'
      ],
      evidenceRequirements: ['Canonical source root or explicit not-found result', 'Entity classification and alias disposition', 'Registry and board routing evidence'],
      estimate: 5,
      dedupeKey: `hapa-compliance/${slug}/wave-2/discovery-${gapKey}/v1`,
      dependsOn,
      observed,
      missing
    });
  }

  const acceptance = [
    `Investigate each missing ${formatList(missing)} surface first; if it already exists, route it through the Wave 1 evidence-and-documentation gate instead of rebuilding it.`,
    `If absent, implement a minimum usable ${formatList(missing)} surface over the node's existing capability and entity identity contract.`,
    'Keep canonical entity IDs, aliases, capability names, auth expectations, inputs, outputs, and error semantics consistent across API, CLI, and UI.',
    'Update hapa-node.json, README/AGENTS documentation, surface-specific operator docs, Second Brain registry/wiki, Quest Keeper, and Hapa Dash/Node Space discovery records.',
    'Add API contract/health checks, CLI help and exit-code checks, and UI launch/operator-flow checks that apply; attach dated evidence before moving the card to done.'
  ];
  acceptance.push(...surfaceDocumentationAcceptance(missing));

  return makePlan({
    node,
    mapping,
    phase: 'wave-2',
    taskId: `surface-build-${slug}-${gapKey}-v1`,
    title: `Resolve missing ${formatList(missing)} compliance for ${node.name}`,
    description: `The ecosystem audit found no declaration or shallow implementation evidence for ${formatList(missing)}. Missing means not found by this inventory; investigate before implementing. Current API/CLI/UI states: ${node.api_status}/${node.cli_status}/${node.ui_status}.`,
    column: 'backlog',
    owner: 'Overwatch',
    priority: 'P1',
    lane: 'Wave 2 / Missing Surface Delivery',
    tags: ['wave-2', 'surface-build', 'hapa-compliance', ...missing.map((surface) => surface.toLowerCase())],
    acceptance,
    evidenceRequirements: ['Before-state investigation', 'Implementation and documentation links', 'Cross-surface contract checks', 'Dated smoke/test evidence', 'Registry/findability writeback'],
    estimate: pokerForSurfaceCount(missing.length, [5, 8, 13]),
    dedupeKey: `hapa-compliance/${slug}/wave-2/build-${gapKey}/v1`,
    dependsOn,
    observed,
    missing
  });
}

function buildParityHardeningTask(node, mapping) {
  const slug = slugify(node.name);
  return makePlan({
    node,
    mapping,
    phase: 'parity-hardening',
    taskId: `surface-parity-${slug}-v1`,
    title: `Declare and verify API/CLI/UI parity for ${node.name}`,
    description: 'All three surfaces are declared, but the manifest does not yet make an explicit, evidence-backed parity claim.',
    column: 'ready',
    owner: 'Overwatch',
    priority: 'P1',
    lane: 'Surface Compliance / Parity Hardening',
    tags: ['surface-parity', 'runtime-verification', 'hapa-compliance'],
    acceptance: [
      'Map the same canonical entity ID, capabilities, inputs, outputs, auth, and errors across API, CLI, and UI documentation.',
      'Run the smallest API health/capabilities, CLI help/capabilities, and UI launch/operator-flow checks and attach dated evidence.',
      'Set explicit parity true only for verified surfaces; otherwise record the exact divergence and create a scoped repair child.',
      'Confirm Second Brain, Quest Keeper, and Hapa Dash/Node Space can resolve the canonical ID and aliases from every supported entry surface.'
    ],
    evidenceRequirements: ['API/CLI/UI contract map', 'Dated runtime evidence', 'Manifest parity declaration or scoped divergence'],
    estimate: 3,
    dedupeKey: `hapa-compliance/${slug}/parity-hardening/api-cli-ui/v1`,
    observed: [],
    missing: []
  });
}

function buildRuntimeCertificationTask(node, mapping) {
  const slug = slugify(node.name);
  return makePlan({
    node,
    mapping,
    phase: 'runtime-certification',
    taskId: `surface-runtime-cert-${slug}-v1`,
    title: `Runtime-certify declared API/CLI/UI parity for ${node.name}`,
    description: 'The inventory records full declared surface parity, but it has not runtime-tested those declarations.',
    column: 'backlog',
    owner: 'Overwatch',
    priority: 'P2',
    lane: 'Surface Compliance / Runtime Certification',
    tags: ['runtime-certification', 'surface-parity', 'hapa-compliance'],
    acceptance: [
      'Run and record dated API health/capabilities checks, CLI help/capabilities checks, and UI launch plus one key operator flow.',
      'Verify consistent canonical ID, capability naming, auth, inputs, outputs, and error behavior across the three surfaces.',
      'Record reachable, failing, offline, or not-applicable truth without converting temporary unreachability into missing implementation.',
      'Write the certification result and evidence links back to the manifest/docs, board, Second Brain, and discovery registry.'
    ],
    evidenceRequirements: ['Dated API, CLI, and UI smoke evidence', 'Parity comparison', 'Registry/runtime-status writeback'],
    estimate: 5,
    dedupeKey: `hapa-compliance/${slug}/runtime-certification/api-cli-ui/v1`,
    observed: [],
    missing: []
  });
}

function buildOrchestrationTask(auditData, entities, childTaskIds) {
  const node = auditData.nodes.find((candidate) => candidate.name === 'Hapa Quest Keeper') || {
    key: 'orchestration:hapa-quest-keeper',
    name: 'Hapa Quest Keeper',
    registry_state: 'Local-only',
    implementation_status: 'Manifest-backed local implementation',
    implementation_paths: [config.repoRoot],
    manifest_paths: [],
    registry_source_paths: [],
    api_status: 'declared',
    cli_status: 'declared',
    ui_status: 'declared'
  };
  const mapping = { projectId: ORCHESTRATION_PROJECT_ID, method: 'orchestration owner', confidence: 'identity-safe', fallback: false };
  const fallbackCount = entities.filter((entity) => entity.fallback).length;
  return makePlan({
    node,
    mapping,
    phase: 'orchestration',
    taskId: 'hapa-quest-keeper-ecosystem-surface-reconciliation-v1',
    title: `Reconcile all ${entities.length} ecosystem entities to API/CLI/UI boards and registries`,
    description: `Quest Keeper owns the cross-board release gate for ${childTaskIds.length} entity-level surface tasks. ${fallbackCount} entities are temporarily staged on the packaging board until canonical identity and ownership are verified.`,
    column: 'ready',
    owner: 'QuestKeeper',
    priority: 'P0',
    lane: 'Ecosystem Surface Compliance / Reconciliation',
    tags: ['orchestration', 'quest-keeper', 'surface-compliance', 'registry', 'release-gate'],
    acceptance: [
      `Every one of the ${entities.length} audited entities has a canonical app board, a canonical-parent/alias link, or a documented non-app exemption with provenance.`,
      'Every true app/node has documented API, CLI, and UI contracts, or explicit approved surface work remaining; IDs and aliases resolve consistently from every entry path.',
      'Temporary packaging-board intake cards are moved or linked to canonical boards after identity resolution; no entity is left unowned.',
      'Rerun the ecosystem compliance audit and attach the updated matrix, task counts, runtime statuses, and residual gaps before release-gate completion.'
    ],
    evidenceRequirements: ['Updated 122-entity reconciliation matrix', 'Board ownership or exemption for every entity', 'Registry cross-entry resolution evidence', 'Final dashboard/audit refresh'],
    estimate: 13,
    dedupeKey: 'hapa-compliance/ecosystem/orchestration/reconciliation-v1',
    observed: [],
    missing: [],
    extra: { childTaskIds }
  });
}

function makePlan({ node, mapping, phase, taskId, title, description, column, owner, priority, lane, tags, acceptance, evidenceRequirements, estimate, dedupeKey, dependsOn = [], observed, missing, extra = {} }) {
  const relatedTaskIds = genericRelatedTaskIds(mapping.projectId);
  return {
    projectId: mapping.projectId,
    mapping,
    phase,
    entityKey: node.key,
    entityName: node.name,
    taskId,
    title,
    description,
    column,
    owner,
    priority,
    node: node.manifest_ids?.[0] || slugify(node.name),
    lane,
    tags,
    acceptance,
    evidenceRequirements,
    estimate,
    estimateScale: 'fibonacci_story_points',
    milestone: 'Hapa Ecosystem Surface Compliance',
    epic: phase === 'wave-1' ? 'Wave 1 · Existing Surface Documentation' : phase === 'wave-2' ? 'Wave 2 · Missing Surface Delivery' : 'API/CLI/UI Compliance Release Gate',
    dependsOn,
    dedupeKey,
    relatedTaskIds,
    observedSurfaces: observed,
    missingSurfaces: missing,
    links: evidenceLinks(node),
    auditSnapshot: {
      registryState: node.registry_state,
      implementationStatus: node.implementation_status,
      apiStatus: node.api_status,
      cliStatus: node.cli_status,
      uiStatus: node.ui_status,
      manifestPresent: Boolean(node.manifest_present),
      explicitParity: Boolean(node.explicit_parity),
      runtimeStatus: node.runtime_status,
      implementationPaths: node.implementation_paths || [],
      manifestPaths: node.manifest_paths || [],
      registrySourcePaths: node.registry_source_paths || []
    },
    ...extra
  };
}

function surfaceDocumentationAcceptance(surfaces) {
  const out = [];
  if (surfaces.includes('API')) out.push('API docs name transport/base URL, routes or operations, auth, request/response shapes, errors, examples, and health/capabilities discovery.');
  if (surfaces.includes('CLI')) out.push('CLI docs name invocation, help entrypoint, subcommands, flags, inputs/outputs, exit codes, examples, and machine-readable discovery where supported.');
  if (surfaces.includes('UI')) out.push('UI docs name platform and launch path, primary operator flows, state/error behavior, and deep-link or canonical lookup behavior where supported.');
  return out;
}

function evidenceLinks(node) {
  const links = [
    { label: 'Ecosystem compliance audit CSV', href: auditCsvPath },
    { label: 'Surface healing backlog', href: reportMarkdownPath }
  ];
  for (const manifestPath of node.manifest_paths || []) links.push({ label: 'Node manifest', href: manifestPath });
  for (const implementationPath of (node.implementation_paths || []).slice(0, 4)) links.push({ label: 'Implementation evidence', href: implementationPath });
  for (const sourcePath of (node.registry_source_paths || []).slice(0, 4)) {
    links.push({ label: 'Second Brain registry source', href: path.isAbsolute(sourcePath) ? sourcePath : path.join(SECOND_BRAIN_ROOT, sourcePath) });
  }
  return uniqueLinks(links);
}

async function appendPlan({ plan, appendEvent, existing, report: currentReport }) {
  const project = existing.byProject.get(plan.projectId);
  if (!project) throw new Error(`No loaded board records for ${plan.projectId}`);
  if (project.taskIds.has(plan.taskId) || project.dedupeKeys.has(plan.dedupeKey)) return 'present';
  const otherProjects = existing.taskProjects.get(plan.taskId);
  if (otherProjects && !otherProjects.has(plan.projectId)) {
    currentReport.warnings.push(`Cross-project task ID conflict skipped: ${plan.taskId} already exists on ${Array.from(otherProjects).join(', ')}`);
    return 'cross-project-conflict';
  }

  const eventId = `ecosurface_${hash(`${plan.projectId}:${plan.taskId}`).slice(0, 18)}`;
  if (project.eventIds.has(eventId)) return 'present';
  const event = await appendEvent(plan.projectId, {
    id: eventId,
    type: 'task_created',
    actor: 'Overwatch',
    task_id: plan.taskId,
    protocol: {
      truthStatus: 'verified_local_inventory_not_runtime_certified',
      recordOwner: 'hapa-quest-keeper',
      source: SOURCE
    },
    links: plan.links,
    payload: {
      taskId: plan.taskId,
      title: plan.title,
      description: plan.description,
      column: plan.column,
      owner: plan.owner,
      priority: plan.priority,
      node: plan.node,
      lane: plan.lane,
      tags: plan.tags,
      acceptance: plan.acceptance,
      milestone: plan.milestone,
      epic: plan.epic,
      dependsOn: plan.dependsOn,
      estimate: plan.estimate,
      estimateScale: plan.estimateScale,
      evidenceRequirements: plan.evidenceRequirements,
      dedupeKey: plan.dedupeKey,
      phase: plan.phase,
      canonicalEntityKey: plan.entityKey,
      canonicalEntityName: plan.entityName,
      routing: plan.mapping,
      relatedTaskIds: plan.relatedTaskIds,
      observedSurfaces: plan.observedSurfaces,
      missingSurfaces: plan.missingSurfaces,
      sourceAudit: plan.auditSnapshot,
      childTaskIds: plan.childTaskIds || undefined
    }
  });
  project.eventIds.add(event.id);
  project.taskIds.add(plan.taskId);
  project.dedupeKeys.add(plan.dedupeKey);
  existing.taskProjects.set(plan.taskId, new Set([plan.projectId]));
  return 'appended';
}

function buildParentComments(reportData) {
  const links = [
    { label: 'Surface healing backlog', href: reportMarkdownPath },
    { label: 'Entity audit CSV', href: auditCsvPath }
  ];
  return [
    {
      projectId: FALLBACK_PROJECT_ID,
      taskId: 'node-modularity-contract',
      eventId: `ecosurface_parent_${hash('node-modularity-contract-v1').slice(0, 16)}`,
      body: `API/CLI/UI healing initiative linked: ${reportData.summary.surface_tasks} entity-level tasks across ${reportData.summary.known_entities} audited entities. Use this card as the contract parent; child cards preserve per-entity evidence and classification safeguards.`,
      links
    },
    {
      projectId: FALLBACK_PROJECT_ID,
      taskId: 'repo-linkage-doc-pass',
      eventId: `ecosurface_parent_${hash('repo-linkage-doc-pass-v1').slice(0, 16)}`,
      body: `Cross-entry findability work linked: ${reportData.summary.fallback_entities} identity/classification-required entities are staged here until Second Brain, Quest Keeper, and Hapa Dash/Node Space resolve one canonical ID and board.`,
      links
    },
    {
      projectId: ORCHESTRATION_PROJECT_ID,
      taskId: 'hapa-quest-keeper-deep-roadmap-enrichment',
      eventId: `ecosurface_parent_${hash('hapa-quest-keeper-deep-roadmap-enrichment-v1').slice(0, 16)}`,
      body: `The ecosystem surface reconciliation release gate now tracks ${reportData.summary.surface_tasks} concrete API/CLI/UI documentation, delivery, discovery, parity, and certification tasks.`,
      links
    }
  ];
}

async function appendParentComment({ parent, appendEvent, existing }) {
  const project = existing.byProject.get(parent.projectId);
  if (!project || project.eventIds.has(parent.eventId)) return 'present';
  if (!project.taskIds.has(parent.taskId)) return 'present';
  const event = await appendEvent(parent.projectId, {
    id: parent.eventId,
    type: 'task_comment',
    actor: 'Overwatch',
    task_id: parent.taskId,
    protocol: {
      truthStatus: 'verified_local_inventory_not_runtime_certified',
      recordOwner: 'hapa-quest-keeper',
      source: SOURCE
    },
    links: parent.links,
    payload: { taskId: parent.taskId, body: parent.body, dedupeKey: `${SOURCE}/parent/${parent.taskId}` }
  });
  project.eventIds.add(event.id);
  return 'appended';
}

async function appendCheckpoint({ report: reportData, appendEvent, existing }) {
  const project = existing.byProject.get(ORCHESTRATION_PROJECT_ID);
  const eventId = 'ecosurface_checkpoint_reconciliation_v1';
  if (project.eventIds.has(eventId)) return 'present';
  const event = await appendEvent(ORCHESTRATION_PROJECT_ID, {
    id: eventId,
    type: 'checkpoint',
    actor: 'QuestKeeper',
    protocol: {
      truthStatus: 'verified_local_inventory_not_runtime_certified',
      recordOwner: 'hapa-quest-keeper',
      source: SOURCE
    },
    links: [
      { label: 'Surface healing backlog', href: reportMarkdownPath },
      { label: 'Entity audit CSV', href: auditCsvPath }
    ],
    payload: {
      title: 'Hapa ecosystem API/CLI/UI healing backlog seeded',
      summary: `${reportData.summary.surface_tasks} surface tasks plus one reconciliation gate cover ${reportData.summary.known_entities} audited entities across ${reportData.summary.routed_boards} boards.`,
      verified: [
        `${reportData.summary.wave_1_tasks} Wave 1 observed-surface documentation tasks`,
        `${reportData.summary.wave_2_tasks} Wave 2 missing-surface/discovery/architecture tasks`,
        `${reportData.summary.parity_hardening_tasks} parity-hardening tasks`,
        `${reportData.summary.runtime_certification_tasks} runtime-certification tasks`
      ],
      open: [`${reportData.summary.fallback_entities} entities still require canonical board/identity resolution`]
    }
  });
  project.eventIds.add(event.id);
  return 'appended';
}

function summarizePlans(auditData, entities, plans) {
  const surfacePlans = plans.filter((plan) => plan.phase !== 'orchestration');
  const mapped = entities.filter((entity) => !entity.fallback);
  const points = (phase) => plans.filter((plan) => !phase || plan.phase === phase).reduce((sum, plan) => sum + Number(plan.estimate || 0), 0);
  return {
    known_entities: auditData.nodes.length,
    identity_safe_entities: mapped.length,
    identity_safe_boards: new Set(mapped.map((entity) => entity.project_id)).size,
    fallback_entities: entities.filter((entity) => entity.fallback).length,
    routed_boards: new Set(plans.map((plan) => plan.projectId)).size,
    wave_1_tasks: plans.filter((plan) => plan.phase === 'wave-1').length,
    wave_2_tasks: plans.filter((plan) => plan.phase === 'wave-2').length,
    parity_hardening_tasks: plans.filter((plan) => plan.phase === 'parity-hardening').length,
    runtime_certification_tasks: plans.filter((plan) => plan.phase === 'runtime-certification').length,
    surface_tasks: surfacePlans.length,
    orchestration_tasks: plans.filter((plan) => plan.phase === 'orchestration').length,
    task_events_planned: plans.length,
    surface_story_points: surfacePlans.reduce((sum, plan) => sum + Number(plan.estimate || 0), 0),
    orchestration_story_points: points('orchestration'),
    total_story_points: points()
  };
}

function buildDriftWarnings(auditData, entities, plans) {
  const checks = [
    ['known entities', auditData.nodes.length, 122],
    ['Wave 1 tasks', plans.filter((plan) => plan.phase === 'wave-1').length, 48],
    ['Wave 2 tasks', plans.filter((plan) => plan.phase === 'wave-2').length, 108],
    ['parity hardening tasks', plans.filter((plan) => plan.phase === 'parity-hardening').length, 6],
    ['runtime certification tasks', plans.filter((plan) => plan.phase === 'runtime-certification').length, 4],
    ['identity-safe routed entities', entities.filter((entity) => !entity.fallback).length, 70]
  ];
  return checks.filter(([, actual, expected]) => actual !== expected).map(([label, actual, expected]) => `Audit drift: ${label} is ${actual}; prior verified baseline was ${expected}.`);
}

async function writeReport(reportData, jsonPath, markdownPath) {
  await fs.writeFile(jsonPath, `${JSON.stringify(reportData, null, 2)}\n`, 'utf8');
  await fs.writeFile(markdownPath, renderMarkdown(reportData), 'utf8');
}

function renderMarkdown(reportData) {
  const s = reportData.summary;
  const lines = [
    '# Hapa Ecosystem API / CLI / UI Surface Healing Backlog',
    '',
    `Generated: ${reportData.generated_at}`,
    '',
    'This is an evidence-backed, repeatable two-wave backlog. It does not treat board requirements as proof of implementation and it does not force app surfaces onto aliases, folders, backups, datasets, maps, or proposals before classification.',
    '',
    '## Coverage',
    '',
    '| Measure | Count |',
    '| --- | ---: |',
    `| Audited entities | ${s.known_entities} |`,
    `| Identity-safe existing-board routes | ${s.identity_safe_entities} entities / ${s.identity_safe_boards} boards |`,
    `| Temporary packaging-board intake | ${s.fallback_entities} |`,
    `| Wave 1: observed surfaces to verify/document | ${s.wave_1_tasks} |`,
    `| Wave 2: missing surfaces / identity / architecture | ${s.wave_2_tasks} |`,
    `| Declared-triad parity hardening | ${s.parity_hardening_tasks} |`,
    `| Full-parity runtime certification | ${s.runtime_certification_tasks} |`,
    `| Entity-level surface tasks | ${s.surface_tasks} |`,
    `| Surface story points | ${s.surface_story_points} |`,
    `| Reconciliation gate | ${s.orchestration_tasks} task / ${s.orchestration_story_points} points |`,
    '',
    '## Mutation result',
    '',
    '| Result | Count |',
    '| --- | ---: |',
    `| Task events appended | ${reportData.mutation.task_events_appended} |`,
    `| Task events already present | ${reportData.mutation.task_events_already_present} |`,
    `| Cross-project conflicts skipped | ${reportData.mutation.task_events_cross_project_conflict} |`,
    `| Planned task events present after run | ${reportData.mutation.task_events_present_after_run} |`,
    `| Existing initiative-parent comments appended | ${reportData.mutation.parent_comments_appended} |`,
    `| Checkpoints appended | ${reportData.mutation.checkpoints_appended} |`,
    '',
    '## Operating order',
    '',
    '1. Wave 1 P0: verify real entrypoints, disprove scan false positives, document existing API/CLI/UI surfaces, declare only verified truth, and fix registry aliases/findability.',
    '2. Wave 2: investigate missing evidence; build minimum usable missing surfaces only for confirmed apps/nodes; classify or consolidate uncertain records first.',
    '3. Parity/runtime gates: prove consistent identities and capabilities across surfaces, then write dated evidence back to the manifest, docs, board, Second Brain, and discovery registry.',
    '4. Quest Keeper reconciliation: every audited row ends with a canonical board, canonical-parent/alias link, or explicit non-app exemption.',
    '',
    '## Entity routing',
    '',
    '| Entity | API / CLI / UI | Board | Route | Tasks |',
    '| --- | --- | --- | --- | --- |'
  ];
  for (const entity of reportData.entities) {
    lines.push(`| ${escapeCell(entity.name)} | ${entity.api_status} / ${entity.cli_status} / ${entity.ui_status} | ${escapeCell(entity.project_id)} | ${escapeCell(entity.routing)} | ${escapeCell(entity.task_ids.join(', '))} |`);
  }
  if (reportData.warnings.length) {
    lines.push('', '## Warnings', '');
    for (const warning of reportData.warnings) lines.push(`- ${warning}`);
  }
  lines.push('', '## Sources', '', `- Dashboard audit: ${reportData.source_dashboard_data}`, `- Flat audit: ${reportData.source_audit_csv}`, `- Board record owner: ${SOURCE}`, '');
  return lines.join('\n');
}

function publicPlan(plan) {
  return {
    project_id: plan.projectId,
    phase: plan.phase,
    entity_key: plan.entityKey,
    entity_name: plan.entityName,
    task_id: plan.taskId,
    title: plan.title,
    column: plan.column,
    owner: plan.owner,
    priority: plan.priority,
    lane: plan.lane,
    estimate: plan.estimate,
    estimate_scale: plan.estimateScale,
    depends_on: plan.dependsOn,
    dedupe_key: plan.dedupeKey,
    routing: plan.mapping,
    observed_surfaces: plan.observedSurfaces,
    missing_surfaces: plan.missingSurfaces,
    related_task_ids: plan.relatedTaskIds,
    acceptance: plan.acceptance,
    evidence_requirements: plan.evidenceRequirements,
    links: plan.links
  };
}

function assertUniquePlans(plans) {
  const ids = new Set();
  const keys = new Set();
  for (const plan of plans) {
    if (ids.has(plan.taskId)) throw new Error(`Duplicate planned task ID: ${plan.taskId}`);
    if (keys.has(`${plan.projectId}:${plan.dedupeKey}`)) throw new Error(`Duplicate planned dedupe key: ${plan.projectId}:${plan.dedupeKey}`);
    ids.add(plan.taskId);
    keys.add(`${plan.projectId}:${plan.dedupeKey}`);
  }
}

function countPresentPlans(plans, existingRecords) {
  return plans.filter((plan) => {
    const project = existingRecords.byProject.get(plan.projectId);
    return project?.taskIds.has(plan.taskId) || project?.dedupeKeys.has(plan.dedupeKey);
  }).length;
}

function genericRelatedTaskIds(projectId) {
  if (!projectId.startsWith('hapa-app-') && projectId !== ORCHESTRATION_PROJECT_ID) return [];
  return [
    `${projectId}-protocol-audit`,
    `${projectId}-docs-manifest-gaps`,
    `${projectId}-stack-parity-check`,
    `${projectId}-runtime-test-audit`
  ].filter((taskId) => existing.byProject.get(projectId)?.taskIds.has(taskId));
}

function isDeclaredTriad(node) {
  return SURFACES.every((surface) => surfaceStatus(node, surface) === 'declared');
}

function surfaceStates(node, status) {
  return SURFACES.filter((surface) => surfaceStatus(node, surface) === status);
}

function surfaceStatus(node, surface) {
  return String(node[`${surface.toLowerCase()}_status`] || '').toLowerCase();
}

function pokerForSurfaceCount(count, values) {
  if (count <= 1) return values[0];
  if (count === 2) return values[1];
  return values[2];
}

function normalizeIdentity(value) {
  return String(value || '')
    .normalize('NFKD')
    .toLowerCase()
    .replace(/\.app$/i, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function normalizePath(value) {
  return path.resolve(String(value || '')).replace(/\.app$/i, '').toLowerCase();
}

function slugify(value) {
  return normalizeIdentity(value).replaceAll(' ', '-').replace(/^-+|-+$/g, '') || `entity-${hash(String(value)).slice(0, 8)}`;
}

function hash(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex');
}

function formatList(values) {
  if (!values.length) return 'no';
  if (values.length === 1) return values[0];
  if (values.length === 2) return `${values[0]} and ${values[1]}`;
  return `${values.slice(0, -1).join(', ')}, and ${values.at(-1)}`;
}

function plural(count, singular, pluralValue) {
  return count === 1 ? singular : pluralValue;
}

function uniqueLinks(links) {
  const seen = new Set();
  return links.filter((link) => {
    const key = `${link.label}:${link.href}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function escapeCell(value) {
  return String(value ?? '').replaceAll('|', '\\|').replaceAll('\n', ' ');
}
