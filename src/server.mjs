import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import http from 'node:http';
import path from 'node:path';

import { API_VERSION, DISPLAY_NAME, SERVICE_NAME, loadConfig } from './config.mjs';
import { buildQuestSummary, discoverHapaNodes, ensureBoardsForInventory, readKanbanProjects } from './quest-core.mjs';

import { createQuestRoutes, QUEST_ENDPOINTS } from './quest-http.mjs';

const PUBLIC_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml; charset=utf-8'
};

export function createQuestServer(config = loadConfig()) {
  const webDir = path.join(config.repoRoot, 'web');

  const questRoutes = createQuestRoutes(config);
  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', `http://${req.headers.host || `${config.host}:${config.port}`}`);

      if (await questRoutes(req, res, url)) return;

      if (req.method === 'GET' && url.pathname === '/health') {
        return sendJson(res, {
          ok: true,
          service: SERVICE_NAME,
          display_name: DISPLAY_NAME,
          api_version: API_VERSION,
          status: 'healthy',
          time: new Date().toISOString(),
          kanban_root: config.kanbanRoot
        });
      }

      if (req.method === 'GET' && url.pathname === '/v1/capabilities') {
        return sendJson(res, capabilities(config));
      }

      if (req.method === 'GET' && url.pathname === '/v1/summary') {
        return sendJson(res, await buildQuestSummary(config));
      }

      if (req.method === 'GET' && url.pathname === '/v1/apps') {
        return sendJson(res, { ok: true, apps: await discoverHapaNodes(config) });
      }

      if (req.method === 'GET' && url.pathname === '/v1/projects') {
        return sendJson(res, { ok: true, projects: await readKanbanProjects(config) });
      }

      if (req.method === 'GET' && url.pathname === '/v1/audit') {
        const summary = await buildQuestSummary(config);
        return sendJson(res, { ok: true, generated_at: summary.generated_at, audit: summary.apps, rollup: summary.rollup });
      }

      if (req.method === 'POST' && url.pathname === '/v1/audit/ensure-boards') {
        if (!isAuthorized(req, url, config)) return sendJson(res, { ok: false, error: 'unauthorized' }, 401);
        return sendJson(res, await ensureBoardsForInventory(config), 201);
      }

      if (req.method === 'GET') return serveStatic(webDir, url.pathname === '/quests' ? '/quests.html' : url.pathname, res);

      sendJson(res, { ok: false, error: 'not_found' }, 404);
    } catch (error) {
      sendJson(res, { ok: false, error: String(error?.message || error) }, 500);
    }
  });

  return {
    server,
    config,
    listen: () =>
      new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(config.port, config.host, () => {
          server.off('error', reject);
          writeRuntime(config).catch(() => {});
          resolve(server);
        });
      }),
    close: () =>
      new Promise((resolve, reject) => {
        server.close((error) => {
          removeRuntime(config).catch(() => {});
          error ? reject(error) : resolve();
        });
      })
  };
}

function capabilities(config) {
  return {
    ok: true,
    service: SERVICE_NAME,
    display_name: DISPLAY_NAME,
    api_version: API_VERSION,
    auth: {
      read_routes: 'public-loopback',
      write_routes: 'bearer'
    },
    kanban_root: config.kanbanRoot,
    node_map_path: config.nodeMapPath,
    endpoints: {
      health: 'GET /health',
      capabilities: 'GET /v1/capabilities',
      summary: 'GET /v1/summary',
      apps: 'GET /v1/apps',
      projects: 'GET /v1/projects',
      audit: 'GET /v1/audit',
      ensure_boards: 'POST /v1/audit/ensure-boards',
      ...QUEST_ENDPOINTS
    },
    surfaces: ['UI', 'API', 'CLI', 'DATA', 'DESKTOP', 'TESTS']
  };
}

async function serveStatic(webDir, requestPath, res) {
  const safePath = requestPath === '/' ? '/index.html' : requestPath;
  const filePath = path.normalize(path.join(webDir, safePath));
  if (!filePath.startsWith(webDir)) return sendJson(res, { ok: false, error: 'invalid_path' }, 400);
  try {
    const stat = await fs.stat(filePath);
    if (!stat.isFile()) throw new Error('not_file');
    const ext = path.extname(filePath);
    res.writeHead(200, {
      'Content-Type': PUBLIC_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': 'no-store'
    });
    res.end(await fs.readFile(filePath));
  } catch {
    sendJson(res, { ok: false, error: 'not_found' }, 404);
  }
}

function isAuthorized(req, url, config) {
  const auth = req.headers.authorization || '';
  const headerToken = String(auth).replace(/^Bearer\s+/i, '').trim();
  const queryToken = config.allowQueryToken ? url.searchParams.get('token') : '';
  return headerToken === config.token || queryToken === config.token;
}

function projectBoardResponse(key, value) {
  if (key === 'completion_memorial' && value) {
    return {
      policy_enabled: value.policy_enabled,
      done_gate_satisfied: value.done_gate_satisfied,
      done_gate_missing: value.done_gate_missing,
      gpt_image: { status: value.gpt_image.status },
      krea2_quest: { status: value.krea2_quest.status },
      demo_capture: {
        required: value.demo_capture.required,
        status: ['unplanned', 'planned', 'captured', 'failed', 'not_applicable'].includes(value.demo_capture.status)
          ? value.demo_capture.status : 'unplanned',
        clip_count: value.demo_capture.clips.length
      }
    };
  }
  if (key === 'last_event' && (/^task_(completion_memorial|demo_capture)_/).test(value?.type || '')) {
    return { type: value.type, ts: value.ts, sequence: value.sequence };
  }
  return value;
}

function sendJson(res, data, status = 200) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': 'http://127.0.0.1'
  });
  res.end(JSON.stringify(data, projectBoardResponse, 2));
}

async function writeRuntime(config) {
  await fs.mkdir(path.dirname(config.runtimeFilePath), { recursive: true });
  await fs.writeFile(
    config.runtimeFilePath,
    `${JSON.stringify(
      {
        service: SERVICE_NAME,
        api_version: API_VERSION,
        base_url: `http://${config.host}:${config.port}`,
        host: config.host,
        port: config.port,
        pid: process.pid,
        token_path: config.tokenFilePath,
        kanban_root: config.kanbanRoot,
        started_at: new Date().toISOString()
      },
      null,
      2
    )}\n`,
    'utf8'
  );
}

async function removeRuntime(config) {
  if (fsSync.existsSync(config.runtimeFilePath)) await fs.unlink(config.runtimeFilePath);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const app = createQuestServer(loadConfig());
  app.listen().then(() => {
    console.log(`${SERVICE_NAME} listening at http://${app.config.host}:${app.config.port}`);
  });

  const shutdown = async () => {
    try {
      await app.close();
    } finally {
      process.exit(0);
    }
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
