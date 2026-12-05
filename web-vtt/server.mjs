import {createServer} from 'node:http';
import {randomBytes, randomInt, timingSafeEqual} from 'node:crypto';
import {readFile, writeFile, rename, mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {join, extname} from 'node:path';
import {stats,skills,roles,sheetNotes,weaponSkill,skillBase,wounded} from './public/sheet-model.mjs';
import {attack, check, cover, weapons} from './public/rules.mjs';

const root = fileURLToPath(new URL('./',import.meta.url));
const data = process.env.VTT_DATA_DIR || join(root,'.data');
const key = () => randomBytes(16).toString('hex');
const id = () => randomBytes(5).toString('hex');
const clamp = (value,min,max) => Math.min(max,Math.max(min,Math.round(Number(value)||0)));
const label = (value,fallback='') => String(value ?? '').trim().slice(0,48) || fallback;
const actor = (name,x,y,side,weapon,base,hp,ref,evasion) => ({
  id:id(),kind:'actor',name,x,y,side,weapon,base,autoBase:base-2,hp,max:hp,ref,evasion,sp:side==='npc'?7:11,poor:false,jammed:false
});
function seed() {
  return {
    name:'네온 부두', round:1, turn:0, revision:0, map:'',
    tokens:[
      actor('Vesper',7,10,'pc','pistol',14,35,8,14),
      actor('Kestrel',9,13,'pc','rifle',13,40,7,12),
      actor('Maelstrom',18,7,'npc','smg',11,30,8,12),
      actor('Sentinel',21,11,'npc','rifle',12,40,7,11),
      {id:id(),kind:'cover',name:'화물 컨테이너',material:'얇은 강철',x:14,y:9,hp:25,max:25,hidden:false}
    ], log:[{id:id(),type:'info',title:'세션 준비 완료',detail:'토큰을 선택하고 대상을 지정하면 전투를 시작할 수 있습니다.',at:Date.now()}]
  };
}
await mkdir(data,{recursive:true});
const rooms = new Map();
const locks = new Map();
async function save(room) {
  const target = join(data,room.id+'.json');
  await writeFile(target+'.tmp',JSON.stringify(room));
  await rename(target+'.tmp',target);
}
async function load(roomId) {
  if (!/^[0-9a-f]{10}$/.test(roomId)) return null;
  if (!rooms.has(roomId)) {
    try {
      const stored=JSON.parse(await readFile(join(data,roomId+'.json'),'utf8'));
      stored.state.players ??= [];
      ensureScenes(stored.state);
      for(const token of stored.state.tokens) ensureSheet(token);
      if (!rooms.has(roomId)) rooms.set(roomId,stored);
    }
    catch (error) { if (error.code==='ENOENT') return null; throw error; }
  }
  return rooms.get(roomId);
}
function equal(a,b) {
  return typeof a==='string' && a.length===b.length && Buffer.byteLength(a)===b.length &&
    timingSafeEqual(Buffer.from(a),Buffer.from(b));
}
function ensureSheet(token) {
  if (token.kind!=='actor' || token.sheet) return;
  const skillRows=skills.map(([name,stat])=>({name,stat,level:0,mod:0}));
  for(const [name,value] of [[weaponSkill(token.weapon),token.base-token.ref],['Autofire',token.autoBase-token.ref],['Evasion',token.evasion-6]]) {
    skillRows.find(skill=>skill.name===name).level=Math.max(0,value);
  }
  token.sheet={stats:Object.fromEntries(stats.map(stat=>[stat,stat==='REF'?token.ref:6])),
    skills:skillRows, macros:[], role:'',rank:0,handle:'',luck:6,humanity:60,maxHumanity:60,ip:0,cash:0,reputation:0,
    headSP:0,shieldHP:0,armorPenalty:0,deathPenalty:0,deathBase:0,dodge:false,notes:{}};
}
const persistentActor = token => token.kind==='actor' && token.side==='pc';
function ensureScenes(state) {
  if (state.scenes) return;
  state.sceneId='initial';
  state.sceneMode='combat';
  state.sceneBackdrop='dock';
  state.scenes=[{id:state.sceneId,name:state.name,mode:'combat',intro:''}];
}
function applyScene(state,next) {
  const current=state.scenes.find(scene=>scene.id===state.sceneId);
  const party=state.tokens.filter(persistentActor);
  current.board={
    map:state.map,backdrop:state.sceneBackdrop,round:state.round,turn:state.turn,
    locals:state.tokens.filter(token=>!persistentActor(token)),
    party:Object.fromEntries(party.map(({id,x,y,initiative,initRef})=>[id,{x,y,initiative,initRef}]))
  };
  const board=next.board;
  for(const [index,actor] of party.entries()) {
    const saved=board?.party[actor.id];
    actor.x=saved?.x ?? 5+index%15;
    actor.y=saved?.y ?? 13-index%4;
    actor.initiative=saved?.initiative;
    actor.initRef=saved?.initRef;
  }
  state.tokens=[...party,...(board?.locals??[])];
  state.sceneId=next.id;
  state.name=next.name;
  state.sceneMode=next.mode;
  state.sceneBackdrop=board?.backdrop??'blank';
  state.map=board?.map??'';
  state.round=board?.round??1;
  state.turn=board?.turn??0;
  delete next.board;
}
function visible(room,gm,player) {
  const {players,scenes,...state}=room.state;
  const tokens=state.tokens.filter(t=>gm || !t.hidden).map(t=>{
    const control=gm || Boolean(player && t.owner===player.id);
    const {sheet,owner,...publicToken}=t;
    if(control) return {...t,control};
    const {base,autoBase,evasion,sp,poor,jammed,ammo,weapon,ref,...mapToken}=publicToken;
    return {...mapToken,control};
  });
  return {...state,tokens,role:gm?'gm':'player',log:state.log.filter(entry=>gm||!entry.private),
    ...(gm?{players,scenes:scenes.map(({id,name,mode,intro})=>({id,name,mode,intro}))}: {playerName:player.name})};
}
function saveSheet(token,input) {
  if (!input || typeof input!=='object' || Array.isArray(input)) throw Error('시트 항목을 확인하세요.');
  input={...token.sheet,name:token.name,max:token.max,hp:token.hp,sp:token.sp,
    weapon:token.weapon,poor:token.poor,ammo:token.ammo,...input};
  const sheet=token.sheet;
  for (const stat of stats) sheet.stats[stat]=clamp(input.stats?.[stat],0,20);
  for(const field of ['rank','luck','humanity','maxHumanity','ip','cash','reputation','headSP','shieldHP','armorPenalty','deathPenalty','deathBase']) {
    sheet[field]=clamp(input[field],0,field==='cash'||field==='ip'?1_000_000:400);
  }
  sheet.role=roles.includes(input.role)?input.role:'';
  sheet.handle=label(input.handle);
  sheet.humanity=Math.min(sheet.humanity,sheet.maxHumanity);
  sheet.luck=Math.min(sheet.luck,sheet.stats.LUCK);
  sheet.dodge=input.dodge===true;
  sheet.notes=Object.fromEntries(Object.keys(sheetNotes).map(name=>[name,String(input.notes?.[name]??'').slice(0,4000)]));
  const levels=Array.isArray(input.skills)?input.skills.slice(0,120):[];
  const standard=new Map(skills);
  const seen=new Set();
  sheet.skills=levels.flatMap(item=>{
    const name=label(item?.name);
    const stat=standard.get(name)??item?.stat;
    if(!name || !stats.includes(stat) || seen.has(name)) return [];
    seen.add(name);
    return [{name,stat,level:clamp(item.level,0,10),mod:clamp(item.mod,-20,20)}];
  });
  for(const [name,stat] of skills) if(!seen.has(name)) sheet.skills.push({name,stat,level:0,mod:0});
  token.name=label(input.name,token.name);
  token.max=clamp(input.max,1,400);
  const hp=Math.min(clamp(input.hp,0,400),token.max);
  if(!token.hp && hp>0) sheet.deathPenalty=sheet.deathBase;
  token.hp=hp;
  token.sp=clamp(input.sp,0,40);
  token.poor=input.poor===true;
  token.ammo=input.ammo===''||input.ammo==null?null:clamp(input.ammo,0,1000);
  if(Object.hasOwn(weapons,input.weapon)) token.weapon=input.weapon;
  token.ref=sheet.stats.REF;
  token.base=skillBase(sheet,weaponSkill(token.weapon));
  token.autoBase=skillBase(sheet,'Autofire');
  token.evasion=skillBase(sheet,'Evasion');
}
async function body(req,limit=4_750_000) {
  let size=0;
  const chunks=[];
  for await (const chunk of req) {
    size+=chunk.length;
    if (size>limit) throw Error('요청이 너무 큽니다.');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString() || '{}');
}
const position = (token,input) => {
  token.x=clamp(input.x,0,27);
  token.y=clamp(input.y,0,17);
};
function apply(state,input,gm,player) {
  if(input.sceneId && input.sceneId!==state.sceneId && ['move','attack','map','cover','add','next','scene-switch'].includes(input.action))
    throw Error('장면이 바뀌었습니다. 화면을 확인한 뒤 다시 시도하세요.');
  const token = state.tokens.find(t=>t.id===input.id);
  const target = state.tokens.find(t=>t.id===input.target && (gm||!t.hidden));
  const canControl = token && (gm || player && token.kind==='actor' && token.owner===player.id && !token.hidden);
  const needGm = () => { if (!gm) throw Error('GM만 사용할 수 있습니다.'); };
  const needToken = () => { if (!canControl) throw Error('조작할 수 있는 토큰을 선택하세요.'); };
  const needSheet=()=>{needToken();if(token.kind!=='actor')throw Error('캐릭터를 선택하세요.');};
  const log = (type,title,detail,fx) => {
    state.log.push({id:id(),type,title,detail,fx,sceneId:state.sceneId,at:Date.now()});
    state.log=state.log.slice(-80);
  };
  switch(input.action) {
    case 'scene-create':
    case 'scene-edit': {
      needGm();
      const name=label(input.name);
      if(!name) throw Error('장면 이름을 입력하세요.');
      const patch={name,mode:input.mode==='story'?'story':'combat',intro:String(input.intro??'').trim().slice(0,300)};
      if(input.action==='scene-create'){
        if(state.scenes.length>=16) throw Error('방당 장면은 최대 16개입니다.');
        state.scenes.push({id:id(),...patch});
      } else {
        const scene=state.scenes.find(item=>item.id===input.scene);
        if(!scene) throw Error('장면을 찾을 수 없습니다.');
        Object.assign(scene,patch);
        if(scene.id===state.sceneId){state.name=scene.name;state.sceneMode=scene.mode;}
      }
      break;
    }
    case 'scene-switch': {
      needGm();
      const scene=state.scenes.find(item=>item.id===input.scene);
      if(!scene) throw Error('장면을 찾을 수 없습니다.');
      if(scene.id!==state.sceneId) {
        applyScene(state,scene);
        log('scene',scene.name,scene.intro || '장면이 전환되었습니다.');
      }
      break;
    }
    case 'player-add':
      needGm();
      if(state.players.length>=40) throw Error('플레이어는 최대 40명입니다.');
      if(!label(input.name)) throw Error('플레이어 이름을 입력하세요.');
      state.players.push({id:id(),name:label(input.name),key:key()});
      break;
    case 'player-remove':
      needGm();
      state.players=state.players.filter(p=>p.id!==input.player);
      for(const tokens of [state.tokens,...state.scenes.flatMap(scene=>scene.board?[scene.board.locals]:[])])
        for(const t of tokens) if(t.owner===input.player) delete t.owner;
      break;
    case 'assign':
      needGm();
      needSheet();
      if(input.player && !state.players.some(p=>p.id===input.player)) throw Error('플레이어를 찾을 수 없습니다.');
      token.owner=input.player || null;
      break;
    case 'sheet':
      needSheet();
      saveSheet(token,input.sheet);
      break;
    case 'macro-add': {
      needSheet();
      const sheet=token.sheet;
      if(sheet.macros.length>=24) throw Error('시트당 매크로는 최대 24개입니다.');
      if(!sheet.skills.some(skill=>skill.name===input.skill)) throw Error('연동할 기술을 선택하세요.');
      sheet.macros.push({id:id(),name:label(input.name,input.skill),skill:input.skill});
      break;
    }
    case 'macro-remove':
      needSheet();
      token.sheet.macros=token.sheet.macros.filter(m=>m.id!==input.macro);
      break;
    case 'sheet-roll': {
      needSheet();
      const sheet=token.sheet;
      const die=randomInt(1,11);
      const result=(name,text)=>log('info',token.name+' · '+name,text);
      if(input.roll==='initiative'){
        token.initRef=Math.max(0,token.ref-sheet.armorPenalty);
        token.initiative=token.initRef+die;
        result('우선권',token.initRef+' REF + '+die+' = '+token.initiative);
      } else if(input.roll==='death'){
        if(token.hp>0) throw Error('HP가 0일 때만 사망 내성을 굴릴 수 있습니다.');
        const total=die+sheet.deathPenalty++;
        result('사망 내성',die+' → '+total+' / BODY '+sheet.stats.BODY+' · '+(die!==10&&total<sheet.stats.BODY?'성공':'실패'));
      } else {
        const name=input.roll==='macro'?sheet.macros.find(m=>m.id===input.macro)?.skill:input.skill;
        const skill=sheet.skills.find(entry=>entry.name===name);
        const stat=input.roll==='stat'&&stats.includes(input.stat)?input.stat:null;
        const penalty=key=>['REF','DEX','MOVE'].includes(key)?sheet.armorPenalty:0;
        let base;
        let rollName;
        if(stat){base=sheet.stats[stat]-penalty(stat);rollName=stat;}
        else if(input.roll==='interface'&&sheet.role==='Netrunner'){base=sheet.rank;rollName='Interface';}
        else if(skill && ['macro','skill'].includes(input.roll)){base=skillBase(sheet,name)-penalty(skill.stat);rollName=name;}
        else throw Error('이 시트에 연동된 판정을 선택하세요.');
        const wound=wounded(token);
        const roll=check(base+wound,sides=>randomInt(1,sides+1));
        result(rollName,'기본 '+base+(wound?' · 부상 −2':'')+' · d10 '+roll.first+
          (roll.extra?' ('+(roll.extra>0?'+':'')+roll.extra+')':'')+' = '+roll.total);
      }
      if(token.hidden) state.log.at(-1).private=true;
      break;
    }
    case 'move':
      needToken();
      position(token,input);
      break;
    case 'cover': {
      needGm();
      if (!(Object.hasOwn(cover,input.material))) throw Error('재질을 선택하세요.');
      const material = input.material;
      const hp = cover[material];
      const item={id:id(),kind:'cover',name:label(input.name,material),material,hp,max:hp,hidden:Boolean(input.hidden)};
      position(item,input);
      state.tokens.push(item);
      break;
    }
    case 'add': {
      needGm();
      const item=actor(label(input.name,'새 캐릭터'),0,0,input.side==='npc'?'npc':'pc','pistol',12,30,8,12);
      ensureSheet(item);
      position(item,input);
      state.tokens.push(item);
      break;
    }
    case 'edit':
      needToken();
      needGm();
      if (token.kind!=='cover') throw Error('캐릭터는 시트북에서 편집하세요.');
      token.name=label(input.name,token.name);
      token.hp=clamp(input.hp,0,400);
      token.max=clamp(input.max,0,400);
      token.hp=Math.min(token.hp,token.max);
      token.hidden=Boolean(input.hidden);
      break;
    case 'delete':
      needGm();
      if (!token) throw Error('토큰을 선택하세요.');
      state.tokens=state.tokens.filter(t=>t.id!==token.id);
      break;
    case 'repair':
      needToken();
      if (token.kind!=='actor') throw Error('캐릭터를 선택하세요.');
      token.jammed=false;
      log('info',token.name+' · 걸림 해제',weapons[token.weapon].name);
      if(token.hidden) state.log.at(-1).private=true;
      break;
    case 'attack': {
      needToken();
      if(state.sceneMode!=='combat') throw Error('전투 장면에서만 공격할 수 있습니다.');
      if (token.kind!=='actor' || !token.hp || !target || !target.hp || token===target) throw Error('공격자와 유효한 대상을 선택하세요.');
      if (token.jammed) throw Error('먼저 무기 걸림을 해제하세요.');
      const mode=input.mode==='auto'?'auto':'single';
      const ammoCost=mode==='auto'?10:1;
      if(token.ammo!=null && token.ammo<ammoCost) throw Error('장착 무기의 탄약이 부족합니다.');
      const attackPenalty=wounded(token)-token.sheet.armorPenalty;
      const dodge=target.sheet?.dodge || gm && Boolean(input.dodge);
      const defense={...target,evasion:target.evasion+wounded(target)-(target.sheet?.armorPenalty??0)};
      const r=attack({...token,base:token.base+attackPenalty,autoBase:token.autoBase+attackPenalty},defense,dodge,sides=>randomInt(1,sides+1));
      if(token.ammo!=null) token.ammo-=ammoCost;
      if (r.jam) token.jammed=true;
      let damageText='';
      if (r.hit) {
        const injury = r.critical && target.kind==='actor';
        const hpLoss=Math.max(0,r.totalDamage-(target.sp ?? 0))+(injury?5:0);
        if (target.sp && r.totalDamage>target.sp) target.sp--;
        target.hp=Math.max(0,target.hp-hpLoss);
        damageText=' · 피해 '+r.totalDamage+' / HP −'+hpLoss+(injury?' · 치명상 표 확인':'');
      }
      const result = r.jam?'무기 걸림':r.hit?'명중':'빗나감';
      const checkLabel = r.evade ? '회피 '+r.evade.total : 'DV '+r.dv;
      log(r.jam?'jam':r.hit?'hit':'miss',token.name+' → '+target.name+' · '+result,
        weapons[token.weapon].name+(mode==='auto'?' 연사':'')+' · 첫 d10 '+r.shot.first+
        (r.shot.extra?' ('+(r.shot.extra>0?'+':'')+r.shot.extra+')':'')+
        ' · '+r.shot.total+' vs '+checkLabel+(r.hit?' · 초과 '+r.margin:'')+damageText,
        {from:{x:token.x,y:token.y},to:{x:target.x,y:target.y},mode,result,hidden:!!target.hidden});
      if (target.hidden || token.hidden) state.log.at(-1).private=true;
      break;
    }
    case 'next': {
      needGm();
      if(state.sceneMode!=='combat') throw Error('전투 장면에서만 턴을 진행할 수 있습니다.');
      const count=state.tokens.filter(t=>t.kind==='actor' && t.hp>0).length;
      if(!count) throw Error('활성 캐릭터가 없습니다.');
      state.turn=(state.turn+1)%count;
      if (!state.turn) state.round++;
      break;
    }
    case 'map':
      needGm();
      if (typeof input.map!=='string' || input.map.length>4_500_000 ||
        (input.map && !/^data:image\/(png|jpeg|webp);base64,[a-zA-Z0-9+/=]+$/.test(input.map))) throw Error('PNG, JPG 또는 WebP 이미지를 선택하세요.');
      state.map=input.map;
      break;
    case 'chat': {
      const message=label(input.text);
      if (message) log('chat',gm?'GM':player.name,message);
      break;
    }
    case 'check': {
      needGm();
      const sides=Number(input.sides);
      if (![6,10].includes(sides)) throw Error('지원하는 주사위는 d6과 d10입니다.');
      log('info',gm?'GM · 주사위':'플레이어 · 주사위','d'+sides+' → '+randomInt(1,sides+1));
      break;
    }
    default: throw Error('지원하지 않는 동작입니다.');
  }
  state.revision++;
}
const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.mjs':'text/javascript; charset=utf-8'};
function json(res,status,value) {
  res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
  res.end(JSON.stringify(value));
}
createServer(async (req,res)=>{
  try {
    const path=new URL(req.url,'http://localhost').pathname;
    if(path==='/api/rooms' && req.method==='POST') {
      const room={id:id(),gm:key(),state:{...seed(),players:[]}};
      ensureScenes(room.state);
      for(const token of room.state.tokens) ensureSheet(token);
      await save(room);
      rooms.set(room.id,room);
      return json(res,201,{room:room.id,key:room.gm});
    }
    const match=/^\/api\/rooms\/([0-9a-f]{10})$/.exec(path);
    if (match) {
      const room=await load(match[1]);
      const auth=req.headers.authorization?.replace(/^Bearer /,'');
      const gm=room && equal(auth,room.gm);
      const player=room?.state.players.find(p=>equal(auth,p.key));
      if (!room || (!gm && !player)) return json(res,404,{error:'세션 또는 초대 링크를 확인하세요.'});
      if(req.method==='GET') {
        if(req.headers['if-none-match']===String(room.state.revision)) {res.writeHead(304);return res.end();}
        res.setHeader('ETag',String(room.state.revision));
        const view=visible(room,gm,player);
        return json(res,200,view);
      }
      if(req.method==='POST') {
        const input=await body(req);
        const task=(locks.get(room.id) || Promise.resolve()).catch(()=>{}).then(async()=>{
          const next=structuredClone(room.state);
          const currentPlayer=next.players.find(p=>p.id===player?.id);
          if(!gm&&!currentPlayer) throw Error('플레이어 초대가 취소되었습니다.');
          apply(next,input,gm,currentPlayer);
          await save({...room,state:next});
          room.state=next;
        });
        locks.set(room.id,task);
        try {await task;} finally {if(locks.get(room.id)===task) locks.delete(room.id);}
        return json(res,200,{ok:true});
      }
    }
    const file = path==='/' ? '/index.html' : path;
    if(req.method!=='GET' || !/^\/[a-z.-]+$/.test(file) || !Object.hasOwn(types,extname(file))) return json(res,404,{error:'페이지를 찾을 수 없습니다.'});
    let content;
    try {content=await readFile(join(root,'public',file));} catch(error) {
      if(error.code==='ENOENT') return json(res,404,{error:'페이지를 찾을 수 없습니다.'});
      throw error;
    }
    res.writeHead(200,{'Content-Type':types[extname(file)],'Referrer-Policy':'no-referrer',
      'Content-Security-Policy':"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'none'"});
    res.end(content);
  } catch(error) {
    if(error.code) console.error(error);
    if(!res.headersSent) json(res,error.code?500:400,{error:error.code?'서버에서 요청을 처리하지 못했습니다.':error.message});
  }
}).listen(Number(process.env.PORT||3000),'0.0.0.0');
