import crypto from 'node:crypto';
import { changeQuest, getQuest, listQuests, QuestError, questRoot } from './quest-ledger.mjs';

const TTL=30*60*1000;
const INTENT='x-hapa-quests';
const cookieName='hapa_quest_ui';
const reject=(status,code)=>{ throw new QuestError(status,code); };
function authEqual(a,b) {
  return typeof b==='string' && b.length>0 && typeof a==='string' &&
    Buffer.byteLength(a)===Buffer.byteLength(b) && crypto.timingSafeEqual(Buffer.from(a),Buffer.from(b));
}
const json=(res,status,payload)=>{
  res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
  res.end(JSON.stringify(payload));
};
async function body(req,max,decode=true) {
  if (Number(req.headers['content-length'])>max) reject(413,'body_too_large');
  let length=0;
  const chunks=[];
  for await (const c of req) { length+=c.length; if(length>max) reject(413,'body_too_large'); chunks.push(c); }
  if(!decode) return;
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { reject(400,'invalid_json'); }
}
export const QUEST_ENDPOINTS={
  quest_ui:'GET /quests',
  quest_session:'POST /v1/quests/session',
  quests:'GET /v1/quests?state=active',
  quest:'GET /v1/quests/:id',
  quest_change:'POST /v1/quests/:id/events'
};
export function createQuestRoutes(config,{now=Date.now}={}) {
  const sessions=new Map();
  return async function route(req,res,url) {
    if (url.pathname!=='/v1/quests' && !url.pathname.startsWith('/v1/quests/')) return false;
    try {
      const local=req.socket.localAddress;
      const peer=req.socket.remoteAddress;
      const authority='127.0.0.1:'+req.socket.localPort;
      if(config.host!=='127.0.0.1'||local!=='127.0.0.1'||peer!=='127.0.0.1'||req.headers.host!==authority) reject(403,'loopback_only');
      const sameSite=req.headers['sec-fetch-site']==='same-origin'&&req.headers[INTENT]==='1';
      const sameOrigin=req.headers.origin==='http://'+authority;
      const browserId=req.headers.cookie?.split(/;\s*/).find(c=>c.startsWith(cookieName+'='))?.slice(cookieName.length+1);
      const time=now();
      for (const [key,expires] of sessions) if(expires<=time) sessions.delete(key);
      if (url.pathname==='/v1/quests/session'&&req.method==='POST') {
        if(!sameSite||!sameOrigin) reject(403,'first_party_required');
        await body(req,0,false);
        let id=browserId;
        if(!sessions.has(id)) {
          if(sessions.size>=128) sessions.delete(sessions.keys().next().value);
          id=crypto.randomBytes(32).toString('hex');
        }
        sessions.set(id,time+TTL);
        res.setHeader('Set-Cookie',cookieName+'='+id+'; HttpOnly; SameSite=Strict; Path=/v1/quests; Max-Age='+TTL/1000);
        json(res,200,{ok:true}); return true;
      }
      const isBrowser=sameSite && (!req.headers.origin || sameOrigin) && (req.method==='GET'||sameOrigin);
      const bearer=!req.headers.origin&&!req.headers['sec-fetch-site']&&authEqual(req.headers.authorization,'Bearer '+config.token)&&!!config.token;
      if(!bearer && (!isBrowser || !sessions.has(browserId))) reject(401,isBrowser?'quest_session_required':'unauthorized');
      const detail=/^\/v1\/quests\/([a-z0-9][a-z0-9-]{2,79})(\/events)?$/.exec(url.pathname);
      const root=questRoot(config);
      if(req.method==='GET'&&url.pathname==='/v1/quests') json(res,200,await listQuests(root,url.searchParams.get('state')));
      else if(req.method==='GET'&&detail&&!detail[2]) json(res,200,await getQuest(root,detail[1]));
      else if(req.method==='POST'&&detail?.[2]) {
        if(!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']??'')) reject(415,'json_required');
        const result=await changeQuest(root,detail[1],await body(req,32768),{dryRun:url.searchParams.get('dryRun')==='1'});
        json(res,result.replayed||result.dryRun?200:201,result);
      } else reject(404,'not_found');
    } catch(e) { json(res,e.status||500,{ok:false,error:e.code&&e instanceof QuestError?e.code:'quest_storage_error'}); }
    return true;
  };
}
