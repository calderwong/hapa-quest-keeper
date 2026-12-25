import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

const ID = /^[a-z0-9][a-z0-9-]{2,79}$/;
const KEY = /^[a-zA-Z0-9._:-]{8,120}$/;
const MAX_EVENTS = 256;
const FILE = /^\d{6}\.json$/;
const moves = {
  start: ['open', 'in_progress'], block: ['in_progress', 'blocked'],
  resume: ['blocked', 'in_progress'], submit: ['in_progress', 'in_review'],
  accept: ['in_review', 'completed'], return: ['in_review', 'in_progress'],
  reopen: ['cancelled completed', 'open'], cancel: ['open in_progress blocked in_review', 'cancelled']
};

export class QuestError extends Error {
  constructor(status, code) { super(code); this.status = status; this.code = code; }
}
const fail = (status, code) => { throw new QuestError(status, code); };
const must = (value, max, code) => {
  if (typeof value !== 'string' || !value.trim() || value.length > max) fail(400, code);
  return value.trim();
};
const validId = (id) => { if (!ID.test(id ?? '') || typeof id !== 'string') fail(400, 'invalid_quest_or_board_id'); return id; };
const eventFile = (rev) => String(rev).padStart(6, '0') + '.json';
export const questRoot = (config) => config.questRoot || path.join(config.repoRoot, 'artifacts', 'runtime', 'quest-ledger');

async function eventsFor(root, id) {
  const dir = path.join(root, validId(id));
  let entries;
  try { entries = await fs.readdir(dir); } catch (e) { if (e.code === 'ENOENT') return []; throw e; }
  const files = entries.filter(name => FILE.test(name)).sort();
  if (files.length > MAX_EVENTS) fail(503, 'quest_ledger_invalid');
  const events = [];
  for (const [index, file] of files.entries()) {
    if (file !== eventFile(index + 1)) fail(503, 'quest_ledger_gap');
    const event = JSON.parse(await fs.readFile(path.join(dir, file), 'utf8'));
    if (event.revision !== index + 1 || event.questId !== id || event.contract !== 1) fail(503, 'quest_ledger_invalid');
    events.push(event);
  }
  return events;
}

export function projectQuest(events) {
  if (!events.length) return null;
  const first = events[0];
  const q = { id:first.questId, ...first.data, state:'open', revision:0, evidence:[], awards:[], updatedAt:first.at };
  for (const e of events) {
    if (moves[e.type]) q.state = moves[e.type][1];
    if (e.type === 'submit') q.evidence.push({ revision:e.revision, ...e.data });
    if (e.type === 'award') q.awards.push({ id:e.id, reward:q.reward, ...e.data, issuedAt:e.at, state:'issued' });
    if (e.type === 'revoke') Object.assign(q.awards.find(a => a.state === 'issued'), { state:'revoked', revokedAt:e.at, revocationReason:e.data.note });
    q.revision = e.revision;
    q.updatedAt = e.at;
  }
  return q;
}
export async function getQuest(root, id) {
  const history = await eventsFor(root,id);
  if (!history.length) fail(404, 'quest_not_found');
  return { ok:true, quest:projectQuest(history), history };
}
export async function listQuests(root, state) {
  if (state && !['active','open','in_progress','blocked','in_review','completed','cancelled'].includes(state)) fail(400,'invalid_filter');
  let dirs;
  try { dirs = await fs.readdir(root,{withFileTypes:true}); }
  catch(e) { if(e.code==='ENOENT') dirs=[]; else throw e; }
  const quests=[];
  for(const d of dirs) if(d.isDirectory() && ID.test(d.name)) {
    const q=projectQuest(await eventsFor(root,d.name));
    if (q && (!state || (state==='active' ? !['completed','cancelled'].includes(q.state) : q.state===state))) quests.push(q);
  }
  quests.sort((a,b) => b.updatedAt.localeCompare(a.updatedAt) || a.id.localeCompare(b.id));
  return {ok:true, quests};
}

function inputFor(id, x) {
  if (!x || typeof x !== 'object' || Array.isArray(x)) fail(400,'invalid_command');
  const {type, expectedRevision:rev, requestId} = x;
  if (typeof requestId !== 'string' || !KEY.test(requestId)) fail(400,'invalid_request_id');
  if (!Number.isInteger(rev) || rev < 0 || rev >= MAX_EVENTS) fail(400,'invalid_revision');
  if (typeof type !== 'string' || !['open','award','revoke',...Object.keys(moves)].includes(type)) fail(400,'invalid_action');
  const actor = must(x.actor,100,'actor_required');
  let data;
  if (type==='open') {
    data={title:must(x.title,160,'title_required'),goal:must(x.goal,2000,'goal_required'),
      acceptance:must(x.acceptance,3500,'acceptance_required'),source:must(x.source,1000,'source_required'),
      boardId: x.boardId ? validId(x.boardId) : null, taskId: x.taskId ? validId(x.taskId): null,
      reward:x.reward ? must(x.reward,160,'invalid_reward'): null };
    if (data.taskId && !data.boardId) fail(400,'task_requires_board');
  } else if (type==='submit') data={evidence:must(x.evidence,3500,'evidence_required')};
  else if (type==='award') data={recipient:must(x.recipient,160,'recipient_required'),evidence:must(x.evidence,2000,'evidence_required')};
  else data={note:must(x.note,1500,'note_required')};
  return {id,type,rev,requestId,actor,data};
}

export async function changeQuest(root,id,x,{dryRun=false}={}) {
  validId(id);
  const c=inputFor(id,x);
  const fingerprint=crypto.createHash('sha256').update(JSON.stringify(c)).digest('hex');
  async function attempt(retried=false) {
    const history=await eventsFor(root,id);
    const existing=history.find(e=>e.requestId===c.requestId);
    if (existing) {
      if (existing.fingerprint!==fingerprint) fail(409,'request_id_reused');
      return {ok:true,replayed:true,event:existing,quest:projectQuest(history)};
    }
    if (history.length!==c.rev) fail(409,'stale_revision');
    const q=projectQuest(history);
    if (c.type==='open' ? q!==null : !q) fail(q ? 409:404,q?'already_opened':'quest_not_found');
    const active=q?.awards.some(a=>a.state==='issued');
    if (Object.hasOwn(moves,c.type) && !moves[c.type][0].split(' ').includes(q.state)) fail(409,'invalid_transition');
    if (c.type==='award' && (!q.reward || q.state!=='completed' || active)) fail(409,'award_not_eligible');
    if (c.type==='revoke' && !active) fail(409,'no_active_award');
    if (c.type==='reopen' && active) fail(409,'revoke_award_before_reopen');
    const event={contract:1,id:crypto.randomUUID(),questId:id,type:c.type,revision:c.rev+1,requestId:c.requestId,
      actor:c.actor,at:new Date().toISOString(),data:c.data,fingerprint};
    if (dryRun) return {ok:true,dryRun:true,quest:projectQuest([...history,event])};
    const dir=path.join(root,id);
    await fs.mkdir(dir,{recursive:true,mode:0o700});
    const temp=path.join(dir,'.pending-'+event.id);
    const handle=await fs.open(temp,'wx',0o600);
    try {
      try { await handle.writeFile(JSON.stringify(event)+'\n'); await handle.sync(); }
      finally { await handle.close(); }
      try { await fs.link(temp,path.join(dir,eventFile(event.revision))); }
      catch(e) { if(e.code==='EEXIST'&&!retried) return await attempt(true); throw e; }
      const directory=await fs.open(dir,'r');
      try { await directory.sync(); } finally { await directory.close(); }
      return {ok:true,replayed:false,event,quest:projectQuest([...history,event])};
    } finally { await fs.rm(temp,{force:true}); }
  }
  return attempt();
}
