import {createServer} from 'node:http';
import {randomBytes, randomInt, timingSafeEqual} from 'node:crypto';
import {readFile, writeFile, rename, mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {join, extname} from 'node:path';
import {attack, cover, weapons} from './public/rules.mjs';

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
function visible(room,gm) {
  return {...room.state,tokens:room.state.tokens.filter(t=>gm || !t.hidden),role:gm?'gm':'player',
    ...(gm?{playerKey:room.player}:{} )};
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
function apply(state,input,gm) {
  const token = state.tokens.find(t=>t.id===input.id);
  const target = state.tokens.find(t=>t.id===input.target && (gm||!t.hidden));
  const canControl = token && (gm || token.kind==='actor' && token.side==='pc');
  const needGm = () => { if (!gm) throw Error('GM만 사용할 수 있습니다.'); };
  const needToken = () => { if (!canControl) throw Error('조작할 수 있는 토큰을 선택하세요.'); };
  const log = (type,title,detail,fx) => {
    state.log.push({id:id(),type,title,detail,fx,at:Date.now()});
    state.log=state.log.slice(-80);
  };
  switch(input.action) {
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
      position(item,input);
      state.tokens.push(item);
      break;
    }
    case 'edit':
      needToken();
      if (token.kind==='cover') needGm();
      token.name=label(input.name,token.name);
      token.hp=clamp(input.hp,0,400);
      token.max=clamp(input.max,0,400);
      token.hp=Math.min(token.hp,token.max);
      if (token.kind==='cover') token.hidden=Boolean(input.hidden);
      else {
        if (Object.hasOwn(weapons,input.weapon)) token.weapon=input.weapon;
        for (const stat of ['base','autoBase','ref','evasion','sp']) token[stat]=clamp(input[stat],0,40);
        token.poor=Boolean(input.poor);
      }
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
      break;
    case 'attack': {
      needToken();
      if (token.kind!=='actor' || !token.hp || !target || !target.hp || token===target) throw Error('공격자와 유효한 대상을 선택하세요.');
      if (token.jammed) throw Error('먼저 무기 걸림을 해제하세요.');
      const mode=input.mode==='auto'?'auto':'single';
      const r=attack(token,target,mode,Boolean(input.dodge),sides=>randomInt(1,sides+1));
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
      if (target.hidden) state.log.at(-1).private=true;
      break;
    }
    case 'next': {
      needGm();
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
      if (message) log('chat',gm?'GM':'플레이어',message);
      break;
    }
    case 'check': {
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
      const room={id:id(),gm:key(),player:key(),state:seed()};
      await save(room);
      rooms.set(room.id,room);
      return json(res,201,{room:room.id,key:room.gm});
    }
    const match=/^\/api\/rooms\/([0-9a-f]{10})$/.exec(path);
    if (match) {
      const room=await load(match[1]);
      const auth=req.headers.authorization?.replace(/^Bearer /,'');
      const gm=room && equal(auth,room.gm);
      if (!room || (!gm && !equal(auth,room.player))) return json(res,404,{error:'세션 또는 초대 링크를 확인하세요.'});
      if(req.method==='GET') {
        if(req.headers['if-none-match']===String(room.state.revision)) {res.writeHead(304);return res.end();}
        res.setHeader('ETag',String(room.state.revision));
        const view=visible(room,gm);
        if(!gm) view.log=view.log.filter(entry=>!entry.private);
        return json(res,200,view);
      }
      if(req.method==='POST') {
        const input=await body(req);
        const task=(locks.get(room.id) || Promise.resolve()).catch(()=>{}).then(async()=>{
          const next=structuredClone(room.state);
          apply(next,input,gm);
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
