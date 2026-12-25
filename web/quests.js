
'use strict';
const $=s=>document.querySelector(s);
const INTENT={'x-hapa-quests':'1'};
const states={open:'Open',in_progress:'In progress',blocked:'Blocked',in_review:'In review',completed:'Completed',cancelled:'Cancelled'};
const labels={open:'Open quest',start:'Start work',block:'Mark blocked',resume:'Resume work',submit:'Submit evidence',accept:'Accept evidence',return:'Return for changes',award:'Record award',revoke:'Revoke award',reopen:'Reopen quest',cancel:'Cancel quest'};
const actions={open:['start','cancel'],in_progress:['submit','block','cancel'],blocked:['resume','cancel'],in_review:['accept','return','cancel'],completed:[],cancelled:['reopen']};
const errors={stale_revision:'Someone changed this quest. Refresh before trying again.',award_not_eligible:'This quest is not eligible for an award.',quest_session_required:'The local session expired. Refresh and try again.',loopback_only:'Open the Journal on the Silicon Nexus using 127.0.0.1.'};
let selected=null, pendingSession, busy=false, listEpoch=0, detailEpoch=0;
function message(text,error=false){ $('#notice').textContent=text; $('#notice').dataset.error=String(error); }
async function session(){
  if(!pendingSession) pendingSession=fetch('/v1/quests/session',{method:'POST',headers:INTENT}).then(r=>{if(!r.ok)throw Error('Local session could not be established. Use the 127.0.0.1 page.');}).finally(()=>{pendingSession=null;});
  return pendingSession;
}
async function api(path,payload,retry=true){
  let r;
  try{r=await fetch('/v1/quests'+path,{headers:payload?{...INTENT,'content-type':'application/json'}:INTENT,method:payload?'POST':'GET',body:payload?JSON.stringify(payload):undefined});}
  catch {throw Error(payload?'No response. Refresh to see whether the change was saved; it was not retried.':'Could not read the local journal.');}
  const data=await r.json().catch(()=>({}));
  if(r.status===401&&data.error==='quest_session_required'&&retry){await session();return api(path,payload,false);}
  if(!r.ok){throw Error(errors[data.error]??(data.error?.replaceAll('_',' ')||'Could not confirm the result. Refresh before retrying.'));}
  return data;
}
function el(tag,text,cls){
  const node=document.createElement(tag);if(text!==undefined)node.textContent=text;if(cls)node.className=cls;return node;
}
function link(s){
  try{const url=new URL(s);if(url.protocol==='https:'&&!url.username&&!url.password){const a=el('a','Open source');a.href=url.href;a.rel='noreferrer noopener';a.target='_blank';return a;}}catch{}
  return el('span',s);
}
function pair(root,heading,value){root.append(el('h3',heading),typeof value==='string'?el('p',value,'text'):value);}
function render({quest:q,history}){
  const d=$('#detail');d.replaceChildren(el('h2',q.title),el('span',states[q.state]+' · Rev '+q.revision,'tag'));
  pair(d,'Goal',q.goal);pair(d,'Acceptance criteria',q.acceptance);pair(d,'Source',link(q.source));
  if(q.boardId)pair(d,'Kanban reference',q.boardId+(q.taskId?' / '+q.taskId:''));
  const award=el('div');
  award.append(el('p',q.reward?'Proposed: '+q.reward:'No award defined.'));
  q.awards.forEach(a=>award.append(el('p',a.reward+' · '+a.recipient+' · '+a.state+(a.revocationReason?' ('+a.revocationReason+')':'')+' · '+a.evidence,'text')));
  pair(d,'Awards',award);
  const choices=[...actions[q.state]];
  if(q.state==='completed'){
    if(q.awards.some(a=>a.state==='issued'))choices.push('revoke');
    else {if(q.reward)choices.push('award');choices.push('reopen');}
  }
  if(choices.length){
    const form=el('form'), choice=el('select');
    for(const a of choices){const o=el('option',labels[a]);o.value=a;choice.append(o);}
    const field=el('div'), btn=el('button','Save quest update');btn.type='submit';
    const add=(parent,name,title,max,tag='input')=>{const l=el('label',title);const f=el(tag);f.name=name;f.maxLength=max;f.required=true;l.append(f);parent.append(l);};
    const actionLabel=el('label','Action');actionLabel.append(choice);
    form.append(actionLabel,field);add(form,'actor','Recorded by',100);form.append(btn);
    const setFields=()=>{field.replaceChildren();const type=choice.value;
      if(type==='award'){add(field,'recipient','Recipient',160);add(field,'evidence','Award evidence or reference',2000,'textarea');}
      else if(type==='submit')add(field,'evidence','Completion evidence',3500,'textarea');
      else add(field,'note','Reason or note',1500,'textarea');};
    setFields();choice.addEventListener('change',setFields);
    form.addEventListener('submit',e=>{e.preventDefault();const x=Object.fromEntries(new FormData(form));write(q.id,{...x,type:choice.value,expectedRevision:q.revision},form);});
    pair(d,'Update quest',form);
  }
  const details=el('details'), list=el('ol');
  details.append(el('summary','History ('+history.length+')'),list);
  history.forEach(x=>{
    const row=el('li',labels[x.type]+' · '+x.actor+' · '+new Date(x.at).toLocaleString());
    if(x.data.note||x.data.evidence)row.append(el('p',x.data.note||x.data.evidence,'text'));
    list.append(row);
  });d.append(details);
}
async function show(id){
  const epoch=++detailEpoch;selected=id;message('Reading quest…');
  for(const b of $('#list').querySelectorAll('button'))b.setAttribute('aria-current',String(b.dataset.id===id));
  try{const q=await api('/'+id);if(epoch!==detailEpoch)return;render(q);message('Quest loaded.');}catch(e){if(epoch===detailEpoch)message(e.message,true);}
}
async function refresh(){
  const epoch=++listEpoch;message('Loading quests…');
  try{
    const data=await api('?state='+encodeURIComponent($('#filter').value));
    if(epoch!==listEpoch)return;
    const list=$('#list');list.replaceChildren();
    for(const q of data.quests){const li=el('li');const b=el('button',q.title+' · '+states[q.state]);b.type='button';b.dataset.id=q.id;b.setAttribute('aria-current',String(q.id===selected));b.onclick=()=>show(q.id);li.append(b);list.append(li);}
    message(data.quests.length?data.quests.length+' quest'+(data.quests.length===1?'':'s')+'.':'No quests in this view.');
  }catch(e){if(epoch===listEpoch)message(e.message,true);}
}
async function write(id,x,form){
  if(busy)return;busy=true;
  const btn=form.querySelector('button');btn.disabled=true;
  try{
    message('Saving quest…');await api('/'+id+'/events',{...x,requestId:crypto.randomUUID()});
    if(x.type==='open'){form.reset();$('#openSection').open=false;$('#filter').value='active';}
    selected=id;await refresh();await show(id);if(!$('#notice').dataset.error||$('#notice').dataset.error==='false')message('Quest updated.');
  }catch(e){message(e.message,true);}
  finally{busy=false;btn.disabled=false;}
}
$('#openForm').addEventListener('submit',e=>{
  e.preventDefault();const d=Object.fromEntries(new FormData(e.currentTarget));const {id,...fields}=d;
  write(id,{...fields,type:'open',expectedRevision:0},e.currentTarget);
});
$('#refresh').onclick=()=>{refresh();if(selected)show(selected);};
$('#filter').onchange=refresh;
refresh().then(()=>{const id=new URLSearchParams(location.search).get('quest');if(/^[a-z0-9][a-z0-9-]{2,79}$/.test(id??''))show(id);});
