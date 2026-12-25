import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { createQuestServer } from '../src/server.mjs';
import { buildQuestSummary, deriveProjectState, ensureBoardsForInventory, expectedBoardProjectId, readKanbanProjects, slugify } from '../src/quest-core.mjs';
import { classifyWorkstream, estimateStoryPoints } from '../src/historical-backfill.mjs';

test('slugify creates stable protocol ids', () => {
  assert.equal(slugify('Hapa Wiki Viewer'), 'hapa-wiki-viewer');
  assert.equal(slugify('QwenCreativeWriterAgent'), 'qwencreativewriteragent');
});

test('Avatar Builder opens its exact Universal Overcard board and never the Dashboard board', () => {
  assert.equal(expectedBoardProjectId({ id: 'hapa-avatar-builder' }), 'hapa-app-hapa-avatar-builder');
  assert.equal(expectedBoardProjectId({ id: 'hapa-avatar-dashboard' }), 'hapa-app-hapa-avatar-dashboard');
  assert.notEqual(expectedBoardProjectId({ id: 'hapa-avatar-builder' }), expectedBoardProjectId({ id: 'hapa-avatar-dashboard' }));
});

test('historical backfill classifies evidence and maps effort to Fibonacci points', () => {
  assert.equal(classifyWorkstream('src/pages/MasterDashboard.tsx'), 'product_ui');
  assert.equal(classifyWorkstream('electron/persistence.ts'), 'data_protocol');
  assert.equal(classifyWorkstream('tests/persistence.test.mjs'), 'quality');
  assert.equal(classifyWorkstream('docs/OPERATIONS.md'), 'documentation');
  assert.ok([1, 2, 3, 5, 8, 13, 21].includes(estimateStoryPoints({ files: 20, lines: 4000, commits: 8 })));
});

test('buildQuestSummary reads Kanban event logs and audits node coverage', async () => {
  const fixture = await makeFixture();
  await writeProject(fixture, 'hapa-app-demo-node', 'Demo Node Board');
  await writeEvents(fixture, 'hapa-app-demo-node', [
    taskCreated('demo-task-1', 'done', 'Create baseline', 8, true),
    taskCreated('demo-task-2', 'ready', 'Plan next pass')
  ]);

  const summary = await buildQuestSummary(fixture.config);
  const demo = summary.apps.find((row) => row.node.id === 'demo-node');

  assert.equal(summary.ok, true);
  assert.equal(summary.rollup.boards_total, 1);
  assert.equal(summary.rollup.total_tasks, 2);
  assert.equal(summary.rollup.done_tasks, 1);
  assert.equal(summary.rollup.done_estimate_points, 8);
  assert.equal(summary.rollup.historical_backfill_tasks, 1);
  assert.equal(demo.coverage, 'up_to_protocol');
});

test('task_status_changed events update consolidated board columns', async () => {
  const fixture = await makeFixture();
  await writeProject(fixture, 'hapa-app-demo-node', 'Demo Node Board');
  await writeEvents(fixture, 'hapa-app-demo-node', [
    taskCreated('demo-task-1', 'ready', 'Create baseline'),
    {
      type: 'task_status_changed',
      task_id: 'demo-task-1',
      payload: { status: 'done' }
    }
  ]);
  const summary = await buildQuestSummary(fixture.config);
  assert.equal(summary.rollup.done_tasks, 1);
});

test('Quest Keeper projects Build Week memorial receipts and audits bare Done tasks', () => {
  const projectConfig = {
    id: 'memorial-fixture',
    name: 'Memorial Fixture',
    columns: [
      { id: 'backlog' },
      { id: 'in_progress' },
      { id: 'done' }
    ],
    protocol: {
      sourceTruthHierarchy: ['fixture'],
      recordRule: 'append only',
      completionMemorialPolicy: {
        enabled: true,
        exemptActors: ['Human'],
        grandfatheredTaskIds: ['grandfathered'],
        requireDemoCapturePlan: true,
        requireDemoCaptureDisposition: true,
        demoCaptureRequiredTaskIds: ['visual']
      }
    }
  };
  const base = (sequence, type, taskId, payload, actor = 'Codex') => ({
    id: `evt-${sequence}`,
    sequence,
    ts: `2026-07-18T22:00:${String(sequence).padStart(2, '0')}.000Z`,
    actor,
    type,
    task_id: taskId,
    payload
  });
  const events = [
    base(1, 'task_created', 'complete', { taskId: 'complete', title: 'Complete', column: 'in_progress' }),
    base(2, 'task_demo_capture_planned', 'complete', {
      taskId: 'complete',
      captureId: 'capture-complete',
      eligibility: 'not_applicable',
      viewerEmotion: 'Confidence in the audit trail.',
      proofMoment: 'The protocol tests and state projection pass.',
      hyperframes: { role: 'documentation-only' }
    }),
    base(3, 'task_demo_capture_disposition', 'complete', {
      taskId: 'complete',
      captureId: 'capture-complete',
      status: 'not_applicable',
      reason: 'No user-visible product surface changed.'
    }),
    base(4, 'task_completion_memorial_requested', 'complete', {
      taskId: 'complete',
      requestId: 'req-1',
      completion: { summary: 'Verified.', evidence: ['test'] },
      attribution: { closer: { id: 'Codex' } },
      gptImageRequest: { prompt: 'Task memorial.' },
      krea2OpenQuest: { questId: 'quest-1', prompt: 'Local task memorial.' }
    }),
    base(5, 'task_completion_memorial_failed', 'complete', {
      taskId: 'complete',
      requestId: 'req-1',
      failure: { message: 'Provider unavailable.' }
    }),
    base(6, 'task_moved', 'complete', { to: 'done' }),
    base(7, 'task_created', 'bare-done', { taskId: 'bare-done', title: 'Bare Done', column: 'done' }),
    base(8, 'task_created', 'visual', { taskId: 'visual', title: 'Visual', column: 'in_progress', tags: ['demo-capture-required'] }),
    base(9, 'task_demo_capture_planned', 'visual', {
      taskId: 'visual',
      captureId: 'capture-visual',
      eligibility: 'required',
      viewerEmotion: 'Delight at seeing the product become real.',
      proofMoment: 'The card crosses the Stargate.',
      hyperframes: { role: 'hero-proof' }
    }),
    base(10, 'task_demo_capture_attached', 'visual', {
      taskId: 'visual',
      captureId: 'capture-visual',
      asset: { href: '/media/demo.mp4', mediaType: 'video/mp4', sha256: 'demo-sha' },
      demo: { durationSeconds: 12, heroStartSeconds: 4, heroEndSeconds: 9 }
    })
  ];
  const project = deriveProjectState(projectConfig, events);
  const completed = project.tasks.find((task) => task.id === 'complete');
  const bareDone = project.tasks.find((task) => task.id === 'bare-done');
  const visual = project.tasks.find((task) => task.id === 'visual');

  assert.equal(completed.completion_memorial.gpt_image.status, 'failed');
  assert.equal(completed.completion_memorial.krea2_quest.status, 'open');
  assert.equal(completed.completion_memorial.done_gate_satisfied, true);
  assert.equal(completed.completion_memorial.demo_capture.status, 'not_applicable');
  assert.equal(visual.completion_memorial.demo_capture.status, 'captured');
  assert.equal(visual.completion_memorial.demo_capture.clips.length, 1);
  assert.equal(bareDone.completion_memorial.done_gate_satisfied, false);
  assert.equal(project.metrics.completion_memorial_requested, 1);
  assert.equal(project.metrics.completion_memorial_gpt_failed, 1);
  assert.equal(project.metrics.completion_memorial_krea_open, 1);
  assert.equal(project.metrics.completion_memorial_demo_planned, 2);
  assert.equal(project.metrics.completion_memorial_demo_clips, 1);
  assert.equal(project.metrics.completion_memorial_demo_not_applicable, 1);
  assert.equal(project.metrics.completion_memorial_demo_required_open, 0);
  assert.equal(project.metrics.completion_memorial_done_gate_violations, 1);
});

test('ensureBoardsForInventory creates protocol boards for supplied inventory', async () => {
  const fixture = await makeFixture();
  const report = await ensureBoardsForInventory({
    ...fixture.config,
    nodes: [
      {
        id: 'hapa-test-node',
        name: 'hapa-test-node',
        path: '/tmp/hapa-test-node',
        status: 'Prototype',
        role: 'Test node',
        source: 'self-test'
      }
    ]
  });
  const projects = await readKanbanProjects(fixture.config);
  const project = projects.find((item) => item.id === 'hapa-app-hapa-test-node');

  assert.equal(report.created_count, 1);
  assert.equal(report.coverage.up_to_protocol, 1);
  assert.ok(project);
  assert.equal(project.metrics.total_tasks, 4);
  assert.equal(project.protocol.questKeeper.nodeId, 'hapa-test-node');
});

test('API serves health and consolidated summary', async () => {
  const fixture = await makeFixture();
  await writeProject(fixture, 'hapa-app-demo-node', 'Demo Node Board');
  await writeEvents(fixture, 'hapa-app-demo-node', [taskCreated('demo-task-1', 'done', 'Create baseline')]);

  const app = createQuestServer({
    ...fixture.config,
    repoRoot: path.resolve('.'),
    host: '127.0.0.1',
    port: 0,
    token: 'test-token',
    tokenFilePath: path.join(fixture.root, '.token'),
    allowQueryToken: false,
    runtimeFilePath: path.join(fixture.root, 'runtime.json')
  });

  await app.listen();
  try {
    const address = app.server.address();
    const baseUrl = `http://127.0.0.1:${address.port}`;
    const health = await fetchJson(`${baseUrl}/health`);
    const summary = await fetchJson(`${baseUrl}/v1/summary`);

    assert.equal(health.service, 'hapa-quest-keeper');
    assert.equal(summary.ok, true);
    assert.equal(summary.rollup.total_tasks, 1);
  } finally {
    await app.close();
  }
});

async function makeFixture() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'hapa-quest-keeper-'));
  const kanbanRoot = path.join(root, 'kanban');
  const nodeMapPath = path.join(root, 'NODE_MAP.md');
  const auditDir = path.join(root, 'audit');
  await fs.mkdir(path.join(kanbanRoot, 'config', 'projects'), { recursive: true });
  await fs.mkdir(path.join(kanbanRoot, 'data'), { recursive: true });
  await fs.mkdir(path.join(kanbanRoot, 'seed'), { recursive: true });
  await fs.writeFile(
    nodeMapPath,
    [
      '# Node Map',
      '',
      '## Core',
      '| Node | Local path | Status | Role | Meaning |',
      '| --- | --- | --- | --- | --- |',
      '| Demo Node | `/tmp/demo-node` | Prototype | Fixture app | Verifies Quest Keeper audit. |',
      ''
    ].join('\n'),
    'utf8'
  );
  return {
    root,
    kanbanRoot,
    config: { kanbanRoot, nodeMapPath, auditDir }
  };
}

async function writeProject(fixture, projectId, name) {
  const configPath = path.join(fixture.kanbanRoot, 'config', 'projects', `${projectId}.json`);
  const config = {
    id: projectId,
    name,
    summary: 'Fixture board',
    active: true,
    protocolVersion: 'hapa-overwatch-kanban/0.1.0',
    seedEventsPath: `seed/${projectId}.events.ndjson`,
    protocol: {
      sourceTruthHierarchy: ['Fixture app', 'Fixture Kanban log'],
      recordRule: 'Append every test event.'
    }
  };
  await fs.writeFile(configPath, `${JSON.stringify(config, null, 2)}\n`, 'utf8');
}

async function writeEvents(fixture, projectId, events) {
  const dataDir = path.join(fixture.kanbanRoot, 'data', projectId);
  await fs.mkdir(dataDir, { recursive: true });
  const withBase = events.map((event, index) => ({
    id: `${projectId}-event-${index + 1}`,
    ts: '2026-05-30T12:00:00.000Z',
    actor: 'SelfTest',
    type: 'task_created',
    project_id: projectId,
    parent_event_id: null,
    visibility: 'project',
    protocol: { truthStatus: 'verified_event' },
    links: [],
    ...event
  }));
  await fs.writeFile(path.join(dataDir, 'events.ndjson'), withBase.map((event) => JSON.stringify(event)).join('\n') + '\n', 'utf8');
}

function taskCreated(taskId, column, title, estimate = null, historical = false) {
  return {
    task_id: taskId,
    payload: {
      taskId,
      title,
      description: `${title} description`,
      column,
      owner: 'SelfTest',
      priority: 'P1',
      tags: ['test'],
      acceptance: ['Passes'],
      estimate,
      estimateScale: estimate === null ? null : 'fibonacci_story_points',
      historical: historical ? { backfill: true } : null
    }
  };
}

async function fetchJson(url, options) {
  const response = await fetch(url, options);
  assert.equal(response.ok, true);
  return response.json();
}
