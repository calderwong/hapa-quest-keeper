import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { createQuestServer } from '../src/server.mjs';
import { buildQuestSummary, ensureBoardsForInventory, readKanbanProjects, slugify } from '../src/quest-core.mjs';

test('slugify creates stable protocol ids', () => {
  assert.equal(slugify('Hapa Wiki Viewer'), 'hapa-wiki-viewer');
  assert.equal(slugify('QwenCreativeWriterAgent'), 'qwencreativewriteragent');
});

test('buildQuestSummary reads Kanban event logs and audits node coverage', async () => {
  const fixture = await makeFixture();
  await writeProject(fixture, 'hapa-app-demo-node', 'Demo Node Board');
  await writeEvents(fixture, 'hapa-app-demo-node', [
    taskCreated('demo-task-1', 'done', 'Create baseline'),
    taskCreated('demo-task-2', 'ready', 'Plan next pass')
  ]);

  const summary = await buildQuestSummary(fixture.config);
  const demo = summary.apps.find((row) => row.node.id === 'demo-node');

  assert.equal(summary.ok, true);
  assert.equal(summary.rollup.boards_total, 1);
  assert.equal(summary.rollup.total_tasks, 2);
  assert.equal(summary.rollup.done_tasks, 1);
  assert.equal(demo.coverage, 'up_to_protocol');
});

test('ensureBoardsForInventory creates protocol boards for supplied inventory', async () => {
  const fixture = await makeFixture();
  const report = await ensureBoardsForInventory({
    ...fixture.config,
    nodes: [
      {
        id: 'hapa-test-node',
        name: 'hapa-test-node',
        path: path.join(fixture.root, 'hapa-test-node'),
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
  await writeEvents(fixture, 'hapa-app-demo-node', [
    taskCreated('demo-task-1', 'done', 'Create baseline'),
    {
      type: 'task_demo_capture_attached',
      task_id: 'demo-task-1',
      payload: { asset: { path: '/private/synthetic-memorial-canary' } },
      links: ['/private/synthetic-memorial-canary']
    }
  ]);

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
    assert.equal(summary.lanes.done[0].completion_memorial.demo_capture.status, 'captured');
    assert.equal(summary.lanes.done[0].completion_memorial.demo_capture.clip_count, 1);
    for (const resource of [
      summary,
      await fetchJson(`${baseUrl}/v1/projects`),
      await fetchJson(`${baseUrl}/v1/audit`)
    ]) {
      assert.doesNotMatch(JSON.stringify(resource), /synthetic-memorial-canary/);
    }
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
      '| Demo Node | `' + path.join(root, 'demo-node') + '` | Prototype | Fixture app | Verifies Quest Keeper audit. |',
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

function taskCreated(taskId, column, title) {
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
      acceptance: ['Passes']
    }
  };
}

async function fetchJson(url, options) {
  const response = await fetch(url, options);
  assert.equal(response.ok, true);
  return response.json();
}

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
