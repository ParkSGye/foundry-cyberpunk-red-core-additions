import {openSheet,openPlayers,openScenes} from './sheet-ui.mjs';
import {initiativeOrder,wounded} from './sheet-model.mjs';
import {weapons,cover,difficulty,meters} from './rules.mjs';
import {paint} from './terrain.mjs';
const $=id=>document.getElementById(id);
const stage=$('stage');
const dialog=$('dialog');
let room, access, state, selected, target, editId;
let mode='single', drag=null, placement={x:12,y:11}, writePending=false;
let sound=false, audio, toastTimer, synced=false, grid=true, loadedMap;
const seen=new Set();
paint($('terrain'));

function toast(message) {
  (document.querySelector('dialog[open]')||document.body).append($('toast'));
  $('toast').textContent=message;
  $('toast').hidden=false;
  clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>$('toast').hidden=true,3200);
}
async function api(url,options={}) {
  const response=await fetch(url,options);
  if(response.status===304) return null;
  const result=await response.json();
  if(!response.ok) {
    const error=Error(result.error || '연결을 확인하세요.');
    error.status=response.status;
    throw error;
  }
  return result;
}
const link=(id,key)=>location.origin+'/#'+id+'.'+key;
async function start() {
  const invite=location.hash.slice(1);
  const saved=localStorage.getItem('redtable-room');
  const session=invite || saved;
  if(session && /^[0-9a-f]{10}\.[0-9a-f]{32}$/.test(session)) {
    [room,access]=session.split('.');
    try { await refresh(); }
    catch(error) {
      if(invite) throw error;
      localStorage.removeItem('redtable-room');
    }
  }
  if(!state) {
    const created=await api('/api/rooms',{method:'POST'});
    room=created.room;
    access=created.key;
    await refresh();
  }
  if(state.role==='gm') localStorage.setItem('redtable-room',room+'.'+access);
  history.replaceState(null,'','#'+room+'.'+access);
  setInterval(()=>{if(!document.hidden && !drag) refresh().catch(()=>{$('connection').textContent='연결 끊김';});},1000);
}
async function refresh() {
  const headers={Authorization:'Bearer '+access};
  if(state) headers['If-None-Match']=String(state.revision);
  let next;
  try {next=await api('/api/rooms/'+room,{headers});}
  catch(error){
    if(error.status===404 && state?.role==='player'){
      state=null;
      document.querySelectorAll('main button, main input, main select').forEach(element=>element.disabled=true);
      if($('sheet-dialog').open) $('sheet-dialog').close();
      $('tokens').replaceChildren();
      $('log').replaceChildren();
      toast('플레이어 초대가 취소되었습니다.');
    }
    throw error;
  }
  if(!next || state && next.revision<=state.revision) return;
  const initial=!synced;
  const changedScene=state?.sceneId!==next.sceneId;
  state=next;
  if(changedScene){
    target='';
    editId='';
    $('dodge').checked=false;
    $('dv-tip').hidden=true;
    $('effects').replaceChildren();
  }
  if(initial){
    selected=state.tokens.find(t=>t.kind==='actor'&&t.side==='pc'&&t.control)?.id;
    target=state.tokens.find(t=>t.kind==='actor'&&t.side==='npc')?.id;
  }
  if(selected && !tokenBy(selected)?.control) selected='';
  if(!selected) selected=state.tokens.find(t=>t.kind==='actor'&&t.control&&t.hp)?.id;
  const sheetDialog=$('sheet-dialog');
  if(sheetDialog.open && sheetDialog.dataset.actor && !tokenBy(sheetDialog.dataset.actor)?.control) sheetDialog.close();
  render();
  for(const entry of state.log) {
    if(!initial && entry.fx && entry.sceneId===state.sceneId && !seen.has(entry.id)) effect(entry);
    seen.add(entry.id);
  }
  synced=true;
}
async function send(input) {
  if(writePending || !state) return false;
  writePending=true;
  try{
    await api('/api/rooms/'+room,{method:'POST',headers:{Authorization:'Bearer '+access,'Content-Type':'application/json'},body:JSON.stringify({sceneId:state.sceneId,...input})});
    await refresh();
    return true;
  } catch(error){toast(error.message);return false;}
  finally{writePending=false; if(!drag && state) render();}
}

const controllable=t=>t.control;
const tokenBy=id=>state?.tokens.find(t=>t.id===id);
const point=(element,position)=>{
  element.style.left=((position.x+.5)/28*100)+'%';
  element.style.top=((position.y+.5)/18*100)+'%';
};
function options(select,empty,items,value) {
  select.replaceChildren(new Option(empty,''));
  for(const t of items) select.add(new Option(t.name,t.id));
  select.value=value??'';
}
function render() {
  const gm=state.role==='gm';
  const combat=state.sceneMode==='combat';
  $('scene-mode').textContent=combat?'전투':'이야기';
  $('scene-caption').textContent=combat?'전술 지도 · 1칸 = 2m':'이야기 장면';
  $('board-title').textContent=combat?'전술 지도':'장면 판면';
  $('scenes').hidden=!gm;
  $('turn-panel').hidden=!combat;
  $('combat-tools').hidden=!combat;
  $('story-tools').hidden=combat;
  $('grid').hidden=!combat;
  $('grid-layer').hidden=!combat||!grid;
  $('terrain').hidden=state.sceneBackdrop!=='dock';
  const active=initiativeOrder(state.tokens);
  const a=tokenBy(selected),b=tokenBy(target);
  $('session-name').textContent=state.name;
  $('role').textContent=gm?'GM':state.playerName;
  $('connection').replaceChildren(document.createElement('i'),active[state.turn%active.length]?.name || '연결됨');
  $('round').textContent=String(state.round).padStart(2,'0');
  for(const id of ['next','add','cover','invite','map-btn','d6','d10']) $(id).hidden=!gm;
  $('cover').hidden=!gm||!combat;
  $('map-reset').hidden=!gm||!state.map;
  if(loadedMap!==state.map){
    $('map-image').style.backgroundImage=state.map?'url("'+state.map+'")':'';
    loadedMap=state.map;
  }
  options($('attacker'),'공격자 선택',active.filter(controllable),selected);
  options($('target'),'대상 선택',state.tokens.filter(t=>t.id!==selected),target);
  const weapon=a?.kind==='actor'?weapons[a.weapon]:null;
  if(!weapon?.auto) mode='single';
  $('single').setAttribute('aria-pressed',mode==='single');
  $('auto').setAttribute('aria-pressed',mode==='auto');
  $('auto').disabled=!weapon?.auto;
  $('weapon').textContent=weapon?.name || a?.material || '—';
  const distance=a&&b?meters(a,b):null;
  const dv=weapon&&distance!=null?difficulty(weapon,distance,mode):null;
  $('distance').textContent=distance==null?'—':distance+'m';
  $('dv').textContent=dv??(distance!=null&&weapon?'범위 밖':'—');
  $('base').textContent=weapon?(mode==='auto'?a.autoBase:a.base)+wounded(a)-a.sheet.armorPenalty:'—';
  $('dodge-row').hidden=!(gm && b?.kind==='actor' && b.ref>=8);
  options($('story-actor'),'캐릭터 선택',state.tokens.filter(t=>t.kind==='actor'&&controllable(t)),selected);
  $('story-sheet').disabled=!a?.control;
  $('edit').disabled=!(tokenBy(editId)&&controllable(tokenBy(editId)) || a&&controllable(a));
  $('fire').disabled=!(weapon && a.hp>0 && b?.hp>0 && dv!=null && !a.jammed && controllable(a));
  $('repair').hidden=!a?.jammed || !controllable(a);
  if(!drag) renderTokens();
  if($('log').dataset.revision!==String(state.revision)){
    $('log').replaceChildren(...state.log.slice(-28).map(entry=>{
      const element=document.createElement('div');
      element.className='entry '+entry.type;
      const title=document.createElement('strong');
      title.textContent=entry.title;
      const detail=document.createElement('p');
      detail.textContent=entry.detail;
      element.append(title,detail);
      return element;
    }));
    $('log').scrollTop=$('log').scrollHeight;
    $('log').dataset.revision=state.revision;
  }
}
function renderTokens() {
  const container=$('tokens');
  container.replaceChildren(...state.tokens.map(t=>{
    const button=document.createElement('button');
    button.type='button';
    button.className=['token',t.kind==='cover'?'cover':t.side,t.id===selected?'selected':'',t.id===target?'target':'',t.hp?'':'down',t.hidden?'secret':''].join(' ');
    button.setAttribute('aria-label',t.name+' HP '+t.hp);
    button.dataset.id=t.id;
    button.textContent=t.kind==='cover'?'▤':t.name.slice(0,2).toUpperCase();
    const name=document.createElement('span');
    name.className='token-name';
    name.textContent=t.name;
    const hp=document.createElement('span');
    hp.className='token-hp';
    const bar=document.createElement('i');
    bar.style.width=(t.max?t.hp/t.max*100:0)+'%';
    hp.append(bar);
    button.append(name,hp);
    point(button,t);
    button.addEventListener('pointerenter',()=>hint(t));
    button.addEventListener('pointerleave',()=>{$('dv-tip').hidden=true;});
    button.addEventListener('pointerdown',event=>{
      if(event.button!==0 || !controllable(t))return;
      drag={id:t.id,sceneId:state.sceneId,x:event.clientX,y:event.clientY,element:button,moved:false,shift:event.shiftKey};
      button.setPointerCapture(event.pointerId);
    });
    button.addEventListener('click',event=>{
      if(event.detail===0 || !controllable(t)) choose(t,event.shiftKey);
    });
    return button;
  }));
}
function hint(t) {
  if(state.sceneMode!=='combat')return;
  const a=tokenBy(selected);
  if(!a || a.kind!=='actor' || a===t || drag)return;
  const distance=meters(a,t);
  const dv=difficulty(weapons[a.weapon],distance,mode);
  const tip=$('dv-tip');
  tip.textContent=t.name+' · '+distance+'m · '+(dv==null?'사거리 밖':'DV '+dv);
  point(tip,{x:Math.min(25,Math.max(2,t.x)),y:Math.max(2,t.y-1)});
  tip.hidden=false;
}
function choose(t,targetOnly) {
  editId=t.id;
  if(t.kind==='actor' && controllable(t) && !targetOnly && (t.side==='pc'||!selected||t.id===selected)) {
    selected=t.id;
    if(target===t.id){target='';$('dodge').checked=false;}
  } else if(t.id!==selected){
    target=t.id;
    $('dodge').checked=false;
  }
  $('dv-tip').hidden=true;
  render();
}
function cell(event) {
  const rect=stage.getBoundingClientRect();
  return {x:Math.max(0,Math.min(27,Math.floor((event.clientX-rect.left)/rect.width*28))),
    y:Math.max(0,Math.min(17,Math.floor((event.clientY-rect.top)/rect.height*18)))};
}
stage.addEventListener('pointermove',event=>{
  if(!drag)return;
  if(Math.hypot(event.clientX-drag.x,event.clientY-drag.y)>5)drag.moved=true;
  if(drag.moved) point(drag.element,cell(event));
});
stage.addEventListener('pointerup',async event=>{
  if(!drag){placement=cell(event);return;}
  const last=drag;
  drag=null;
  if(last.moved){
    placement=cell(event);
    await send({action:'move',id:last.id,sceneId:last.sceneId,...placement});
  } else {
    const t=tokenBy(last.id);
    if(t) choose(t,last.shift);
  }
});
stage.addEventListener('pointercancel',()=>{drag=null;if(state)render();});
$('attacker').addEventListener('change',event=>{
  selected=event.target.value;editId=selected;
  if(selected===target){target='';$('dodge').checked=false;}
  render();
});
$('target').addEventListener('change',event=>{
  target=event.target.value;editId=target||selected;$('dodge').checked=false;render();
});
for(const id of ['single','auto']) $(id).addEventListener('click',()=>{mode=id;render();});
$('fire').addEventListener('click',()=>send({action:'attack',id:selected,target,mode,dodge:!$('dodge-row').hidden&&$('dodge').checked}));
$('repair').addEventListener('click',()=>send({action:'repair',id:selected}));
$('next').addEventListener('click',()=>send({action:'next'}));
for(const sides of [6,10]) $('d'+sides).addEventListener('click',()=>send({action:'check',sides}));
$('chat').addEventListener('submit',async event=>{
  event.preventDefault();
  const input=$('chat-text');
  if(input.value.trim()&&await send({action:'chat',text:input.value}))input.value='';
});
$('grid').addEventListener('click',()=>{
  grid=!grid;$('grid').setAttribute('aria-pressed',grid);$('grid-layer').hidden=!grid;
});
$('map-btn').addEventListener('click',()=>$('map-file').click());
$('map-reset').addEventListener('click',()=>send({action:'map',map:''}));
$('map-file').addEventListener('change',event=>{
  const file=event.target.files[0];
  event.target.value='';
  if(!file)return;
  if (!['image/png','image/jpeg','image/webp'].includes(file.type) || file.size>3_300_000) return toast('3.3 MB 이하의 PNG, JPG 또는 WebP를 선택하세요.');
  const sceneId=state.sceneId;
  const reader=new FileReader();
  reader.onload=()=>send({action:'map',sceneId,map:reader.result});
  reader.readAsDataURL(file);
});
$('story-actor').onchange=event=>{
  selected=event.target.value;
  editId=selected;
  render();
};
$('story-sheet').onclick=()=>$('edit').click();
$('scenes').onclick=()=>openScenes({getState:()=>state,send});
$('invite').addEventListener('click',()=>{
  if(state?.role==='gm') openPlayers({getState:()=>state,send,link:key=>link(room,key),toast});
});

function field(name,text,value,type='text',choices) {
  const label=document.createElement('label');
  label.textContent=text;
  const input=document.createElement(choices?'select':'input');
  input.name=name;
  if(choices) for(const [key,display] of Object.entries(choices)) input.add(new Option(display,key));
  else input.type=type;
  if(type==='checkbox'){label.className='checkline';input.checked=Boolean(value);}
  else input.value=value??'';
  if(type==='number'){input.min='0';input.max='400';}
  label.append(input);
  return label;
}
function openDialog(title,fields,action,id) {
  $('dialog-title').textContent=title;
  $('dialog-fields').replaceChildren(...fields);
  $('save').hidden=!action;
  $('delete').hidden=!(action==='edit'&&state.role==='gm');
  dialog.returnValue='';
  dialog.showModal();
  $('delete').onclick=async()=>{
    if($('delete').textContent==='삭제'){
      $('delete').textContent='한 번 더 눌러 삭제';
      return;
    }
    if(await send({action:'delete',id}))dialog.close();
  };
  $('delete').textContent='삭제';
  $('dialog-form').onsubmit=async event=>{
    event.preventDefault();
    if(!action)return;
    const values=Object.fromEntries(new FormData(event.target));
    if(await send({...values,...placement,action,id}))dialog.close();
  };
}
$('dismiss').onclick=()=>dialog.close();
$('add').onclick=()=>openDialog('토큰 추가',[
  field('name','이름','새 캐릭터'),field('side','진영','pc','text',{pc:'아군',npc:'적'})
],'add');
$('cover').onclick=()=>openDialog('엄폐물 추가',[
  field('name','이름',''),field('material','재질과 HP','얇은 강철','text',
    Object.fromEntries(Object.entries(cover).map(([name,hp])=>[name,name+' · '+hp+' HP']))),
  field('hidden','GM에게만 표시',false,'checkbox')
],'cover');
$('edit').onclick=()=>{
  const candidate=tokenBy(editId);
  const t=candidate&&controllable(candidate)?candidate:tokenBy(selected);
  if(!t)return;
  if(t.kind==='actor'){
    openSheet({id:t.id,gm:state.role==='gm',getToken:()=>tokenBy(t.id),send,toast,showLog:()=>$('log').scrollIntoView({block:'nearest'})});
    return;
  }
  const fields=[field('name','이름',t.name)];
  const stats=document.createElement('div');stats.className='form-grid';
  stats.append(field('hp','현재 HP',t.hp,'number'),field('max','최대 HP',t.max,'number'));
  fields.push(stats,field('hidden','GM에게만 표시',t.hidden,'checkbox'));
  openDialog(t.name+' 편집',fields,'edit',t.id);
};
$('sound').onclick=async()=>{
  const next=!sound;
  if(next){
    try {audio ||= new AudioContext();await audio.resume();}
    catch {return toast('이 브라우저에서 소리를 켤 수 없습니다.');}
  }
  sound=next;
  const label=sound?'소리 끄기':'소리 켜기';
  $('sound').setAttribute('aria-pressed',sound);
  $('sound').setAttribute('aria-label',label);
  $('sound').title=label;
};
function hitSound(){
  if(!sound||audio?.state!=='running')return;
  const tone=audio.createOscillator(),gain=audio.createGain();
  const time=audio.currentTime;
  tone.type='triangle';
  tone.frequency.setValueAtTime(340,time);
  tone.frequency.exponentialRampToValueAtTime(78,time+.18);
  gain.gain.setValueAtTime(.18,time);
  gain.gain.exponentialRampToValueAtTime(.001,time+.2);
  tone.connect(gain).connect(audio.destination);
  tone.start(time);tone.stop(time+.2);
}
function effect(entry) {
  const {from,to,mode,result}=entry.fx;
  function add(className,p,text) {
    const element=document.createElement('div');
    element.className=className;
    if(text)element.textContent=text;
    point(element,p);
    $('effects').append(element);
    setTimeout(()=>element.remove(),850);
    return element;
  }
  if(entry.type!=='jam'){
    const scene=state.sceneId;
    const shots=mode==='auto'?3:1;
    const dx=(to.x-from.x)*stage.clientWidth/28;
    const dy=(to.y-from.y)*stage.clientHeight/18;
    for(let i=0;i<shots;i++)setTimeout(()=>{
      if(state?.sceneId!==scene)return;
      add('flash',from);
      const beam=add('tracer',from);
      beam.style.width=Math.hypot(dx,dy)+'px';
      beam.style.transform='rotate('+Math.atan2(dy,dx)+'rad)';
    },i*110);
  }
  if(entry.type==='hit'){add('burst',to);hitSound();}
  add('fx-pop',entry.type==='jam'?from:to,result);
}
start().catch(error=>{toast(error.message);$('connection').textContent='연결 실패';});
