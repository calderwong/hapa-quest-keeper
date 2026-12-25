import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const SERVICE_NAME = 'hapa-quest-keeper';
export const DISPLAY_NAME = 'Hapa Quest Keeper';
export const API_VERSION = '0.1.0';
export const DEFAULT_PORT = 8768;
export const DEFAULT_SYSTEM_ROOT = process.env.HAPA_SYSTEM_ROOT || path.join(process.env.HOME || '', 'Documents', 'Hapa', 'hapa-system');
export const DEFAULT_KANBAN_ROOT = path.join(DEFAULT_SYSTEM_ROOT, 'control-plane', 'hapa-overwatch-kanban');
export const DEFAULT_NODE_MAP = path.join(DEFAULT_SYSTEM_ROOT, 'hapa', 'docs', 'NODE_MAP.md');

export function getRepoRoot() {
  return path.resolve(__dirname, '..');
}

export function loadConfig() {
  const repoRoot = getRepoRoot();
  const tokenFilePath = path.join(repoRoot, '.node_token');
  const runtimeDefault = path.join(repoRoot, 'artifacts', 'runtime', 'hapa_quest_keeper_runtime.json');

  return {
    repoRoot,
    host: envString('HAPA_QUEST_KEEPER_HOST', '127.0.0.1'),
    port: envInt('HAPA_QUEST_KEEPER_PORT', DEFAULT_PORT, 1, 65535),
    token: loadOrCreateToken({ tokenFilePath, tokenFromEnv: process.env.HAPA_QUEST_KEEPER_TOKEN }),
    tokenFilePath,
    allowQueryToken: envBool('HAPA_QUEST_KEEPER_ALLOW_QUERY_TOKEN', false),
    kanbanRoot: path.resolve(envString('HAPA_QUEST_KEEPER_KANBAN_ROOT', DEFAULT_KANBAN_ROOT)),
    nodeMapPath: path.resolve(envString('HAPA_QUEST_KEEPER_NODE_MAP', DEFAULT_NODE_MAP)),
    questRoot: path.resolve(envString('HAPA_QUEST_KEEPER_QUEST_ROOT', path.join(process.env.HOME || '', '.hapa-quest-keeper', 'quests'))),
    auditDir: path.join(repoRoot, 'artifacts', 'audit'),
    runtimeFilePath: path.resolve(envString('HAPA_QUEST_KEEPER_RUNTIME_FILE', runtimeDefault))
  };
}

function envString(name, fallback) {
  const value = process.env[name];
  return typeof value === 'string' && value.trim() ? value.trim() : fallback;
}

function envInt(name, fallback, min, max) {
  const parsed = parseInt(String(process.env[name] || ''), 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

function envBool(name, fallback) {
  const value = process.env[name];
  if (value === undefined || value === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(String(value).trim().toLowerCase());
}

function loadOrCreateToken({ tokenFilePath, tokenFromEnv }) {
  if (typeof tokenFromEnv === 'string' && tokenFromEnv.trim()) {
    return tokenFromEnv.trim().replace(/^Bearer\s+/i, '');
  }
  if (fs.existsSync(tokenFilePath)) {
    return fs.readFileSync(tokenFilePath, 'utf8').trim().replace(/^Bearer\s+/i, '');
  }
  fs.mkdirSync(path.dirname(tokenFilePath), { recursive: true });
  const token = crypto.randomBytes(24).toString('hex');
  fs.writeFileSync(tokenFilePath, `${token}\n`, { encoding: 'utf8', mode: 0o600 });
  return token;
}
