import {roles,stats,sheetNotes,maxHP,skillBase,weaponSkill} from './sheet-model.mjs';
import {weapons} from './rules.mjs';

const dialog=document.getElementById('sheet-dialog');
const content=document.getElementById('sheet-content');
function el(tag,text,css) {
  const node=document.createElement(tag);
  if(text)node.textContent=text;
  if(css)node.className=css;
  return node;
}
function button(text,click,css='outline') {
  const node=el('button',text,css);
  node.type='button';
  node.onclick=click;
  return node;
}
function field(title,value,change,options) {
  const label=el('label',title);
  const node=el(options?'select':'input');
  node.setAttribute('aria-label',title);
  if(options) for(const [key,text] of options) node.add(new Option(text,key));
  else node.type=typeof value==='number'?'number':typeof value==='boolean'?'checkbox':'text';
  if(node.type==='checkbox') {node.checked=value; label.className='checkline';}
  else node.value=value??'';
  node.oninput=()=>change(node.type==='checkbox'?node.checked:node.type==='number'?Number(node.value):node.value);
  label.append(node);
  return label;
}
function start(title,subtitle,body,actor='') {
  const head=el('div',null,'sheet-head');
  const text=el('div');text.append(el('div',subtitle,'eyebrow'),el('h2',title));
  const close=button('×',()=>dialog.close(),'icon');
  close.setAttribute('aria-label','시트 창 닫기');
  head.append(text,close);
  content.replaceChildren(head,body);
  dialog.dataset.actor=actor;
  if(!dialog.open)dialog.showModal();
}
const entries=obj=>Object.entries(obj);
function grid(items,style='sheet-grid'){
  const node=el('div',null,style);node.append(...items);return node;
}
export function openSheet({id,gm,getToken,send,toast,showLog}) {
  let token=getToken();
  if(!token?.sheet)return;
  let draft=makeDraft(token), baseline=makeDraft(token), tab='개요', filter='', dirty=false;
  function makeDraft(t){
    return {...structuredClone(t.sheet),name:t.name,hp:t.hp,max:t.max,sp:t.sp,weapon:t.weapon,poor:t.poor,ammo:t.ammo??''};
  }
  const holder=el('div');
  const tabs=el('nav',null,'sheet-tabs');
  tabs.setAttribute('aria-label','시트 페이지');
  const page=el('div',null,'sheet-page');
  const bottom=el('div',null,'sheet-foot');
  holder.append(tabs,page,bottom);
  const editable=(title,key,object=draft,options)=>field(title,object[key],value=>{object[key]=value;dirty=true;},options);
  async function act(action) {
    if(dirty){toast('시트를 저장한 뒤 매크로를 실행하세요.');return;}
    if(await send({id,...action}) && dialog.open && getToken()?.control){
      token=getToken();draft=makeDraft(token);baseline=makeDraft(token);render();
    }
  }
  const roll=(roll,detail={})=>act({action:'sheet-roll',roll,...detail});
  function render(){
    tabs.replaceChildren(...['개요','기술','무기·방어구','소지품','라이프패스','넷러닝','매크로'].map(name=>{
      const node=button(name,()=>{tab=name;render();});
      node.setAttribute('aria-pressed',name===tab);
      return node;
    }));
    page.replaceChildren();
    bottom.replaceChildren(button('시트 저장',async()=>{
      const changes=Object.fromEntries(entries(draft).filter(([key,value])=>JSON.stringify(value)!==JSON.stringify(baseline[key])));
      if(await send({action:'sheet',id,sheet:changes}) && dialog.open && getToken()?.control){
        dirty=false;token=getToken();draft=makeDraft(token);baseline=makeDraft(token);render();toast('시트를 저장했습니다.');
      }
    },'primary'));
    if(gm){
      const remove=button('토큰 삭제',()=>{
        remove.textContent='삭제 확인';
        remove.onclick=async()=>{if(await send({id,action:'delete'}))dialog.close();};
      });
      bottom.prepend(remove);
    }
    function fields(spec,object=draft){return grid(entries(spec).map(([key,title])=>editable(title,key,object)));}
    function note(key){
      const label=el('label',sheetNotes[key],'sheet-note');
      const box=el('textarea');
      box.value=draft.notes[key]??'';box.maxLength=4000;
      box.oninput=()=>{draft.notes[key]=box.value;dirty=true;};
      label.append(box);
      return label;
    }
    if(tab==='개요'){
      const core=grid(stats.map(stat=>{
        const cell=el('div',null,'stat-cell');
        cell.append(editable(stat,stat,draft.stats),button('굴림',()=>roll('stat',{stat}),'quiet'));
        return cell;
      }),'sheet-stats');
      page.append(grid([editable('이름','name'),editable('핸들','handle'),
        editable('역할','role',draft,[['','선택'],...roles.map(role=>[role,role])]),editable('역할 능력 랭크','rank')]),
        core,fields({hp:'현재 HP',max:'최대 HP',luck:'현재 LUCK',humanity:'현재 인간성',maxHumanity:'최대 인간성',ip:'향상점 IP',reputation:'평판',deathPenalty:'사망 내성 페널티',deathBase:'기본 사망 내성 페널티'}),
        grid([button('BODY / WILL로 최대 HP 계산',()=>{draft.max=maxHP(draft);dirty=true;render();}),
          button('중상 기준 '+Math.ceil(draft.max/2)+' HP',()=>toast('최대 HP의 절반 미만이면 주요 판정에 −2가 적용됩니다.')),
          button('우선권 굴림',()=>roll('initiative')),button('사망 내성 굴림',()=>roll('death'))]),
        note('injuries'));
    }
    if(tab==='기술'){
      const query=field('기술 검색',filter,value=>{filter=value;renderSkills();});
      const rows=el('div',null,'skill-list');
      function renderSkills(){
        rows.replaceChildren(...draft.skills.filter(item=>item.name.toLowerCase().includes(filter.toLowerCase())).map(skill=>{
          const row=el('div',null,'skill-row');
          const title=el('strong',skill.name+' · '+skill.stat);
          const base=el('span',String(skillBase(draft,skill.name)),'tag');
          const number=(label,key)=>field(label,skill[key],value=>{skill[key]=value;dirty=true;base.textContent=skillBase(draft,skill.name);});
          row.append(title,number('레벨','level'),number('보정','mod'),base,button('굴림',()=>roll('skill',{skill:skill.name})));
          return row;
        }));
      }
      const add=field('전문화·사용자 기술 이름','',()=>{});
      const stat=field('연동 능력치','INT',()=>{},stats.map(value=>[value,value]));
      page.append(query,grid([add,stat,button('기술 추가',()=>{
        const name=add.lastChild.value.trim().slice(0,48);
        if(!name||draft.skills.some(item=>item.name===name))return toast('중복되지 않는 기술 이름을 입력하세요.');
        draft.skills.push({name,stat:stat.lastChild.value,level:0,mod:0});
        dirty=true;filter=name;render();
      })]),rows);
      renderSkills();
    }
    if(tab==='무기·방어구'){
      page.append(grid([editable('장착 무기','weapon',draft,entries(weapons).map(([key,w])=>[key,w.name])),
        field('장착 탄약 (빈칸이면 추적 안 함)',String(draft.ammo),value=>{draft.ammo=value.trim();dirty=true;}),
        editable('저품질 무기','poor'),editable('원거리 회피 선택 (REF 8 이상)','dodge')]),
        el('p','공격은 '+weaponSkill(draft.weapon)+' / Autofire, 회피는 Evasion 기술에 연동됩니다.','muted'),
        fields({sp:'몸통 SP',headSP:'머리 SP',shieldHP:'방패 HP',armorPenalty:'방어구 페널티'}),
        note('weapons'),button('무기 걸림 해제',()=>act({action:'repair'})));
    }
    if(tab==='소지품')page.append(fields({cash:'현금 (eb)'}),note('gear'),note('cyberware'),note('housing'),note('notes'));
    if(tab==='라이프패스')page.append(note('lifepath'),note('relations'),note('rolepath'));
    if(tab==='넷러닝')page.append(note('netrunning'),button('Interface 굴림',()=>roll('interface')));
    if(tab==='매크로'){
      const name=field('매크로 이름','',()=>{});
      const skill=field('연동 기술',draft.skills[0]?.name,()=>{},draft.skills.map(item=>[item.name,item.name]));
      page.append(grid([name,skill,button('기술 매크로 추가',()=>act({action:'macro-add',name:name.lastChild.value,skill:skill.lastChild.value}))]),
        grid([button('우선권',()=>roll('initiative')),button('사망 내성',()=>roll('death')),
          button('전투 판정으로 이동',()=>{dialog.close();document.getElementById('attacker').value=id;document.getElementById('attacker').dispatchEvent(new Event('change'));document.getElementById('fire').focus();}),
          button('세션 로그 보기',()=>{dialog.close();showLog();})]));
      for(const macro of draft.macros) page.append(grid([el('strong',macro.name),el('span',macro.skill,'muted'),
        button('실행',()=>roll('macro',{macro:macro.id})),button('삭제',()=>act({action:'macro-remove',macro:macro.id}))]));
    }
  }
  start(token.name,'CHARACTER SHEET',holder,id);
  render();
}
export function openPlayers({getState,send,link,toast}) {
  const page=el('div',null,'sheet-page player-page');
  async function act(input){if(await send(input))render();}
  function render(){
    const {players,tokens}=getState();
    const name=field('플레이어 이름','',()=>{});
    const header=grid([name,button('개별 초대 만들기',()=>act({action:'player-add',name:name.lastChild.value}),'primary')]);
    page.replaceChildren(header);
    for(const player of players){
      const input=field(player.name+'의 초대 링크',link(player.key),()=>{});
      input.lastChild.readOnly=true;
      const copy=button('링크 복사',async()=>{
        try{await navigator.clipboard.writeText(link(player.key));toast('개별 초대 링크를 복사했습니다.');}
        catch{input.lastChild.select();}
      });
      const remove=button('권한 회수',()=>{
        remove.textContent='회수 확인';
        remove.onclick=()=>act({action:'player-remove',player:player.id});
      });
      page.append(grid([input,copy,remove],'player-row'));
    }
    page.append(el('h3','토큰 배정'));
    for(const token of tokens.filter(t=>t.kind==='actor')){
      const assignment=field(token.name,token.owner||'',player=>act({action:'assign',id:token.id,player}),
        [['','미배정'],...players.map(p=>[p.id,p.name])]);
      page.append(assignment);
    }
    page.append(el('p','각 링크는 해당 플레이어의 토큰과 시트북을 제어할 수 있는 접속 키입니다. 해당 플레이어에게만 보내세요.','muted'));
  }
  start('플레이어 관리','GM CONTROLS',page);
  render();
}

export function openScenes({getState,send}) {
  const page=el('div',null,'sheet-page');
  const modes=[['story','이야기'],['combat','전투']];
  let editing=null;
  function render(){
    const state=getState();
    const rows=state.scenes.map(scene=>{
      const active=scene.id===state.sceneId;
      const title=el('div');
      title.append(el('strong',scene.name),el('small',(scene.mode==='story'?'이야기':'전투')+(active?' · 진행 중':'')));
      const activate=button('전환',async()=>{
        if(await send({action:'scene-switch',scene:scene.id}))render();
      },active?'outline':'primary');
      activate.disabled=active;
      activate.setAttribute('aria-label',scene.name+' 장면 전환');
      const edit=button('설정',()=>{editing=scene;render();});
      edit.setAttribute('aria-label',scene.name+' 장면 설정');
      return grid([title,edit,activate],'scene-row');
    });
    const draft={name:editing?.name??'',mode:editing?.mode??'story',intro:editing?.intro??''};
    const form=el('form',null,'scene-form');
    form.append(el('h3',editing?'장면 설정':'새 장면'),
      grid([field('장면 이름',draft.name,value=>draft.name=value),
        field('장면 유형',draft.mode,value=>draft.mode=value,modes)]),
      field('전환 시 전체 채팅 메시지',draft.intro,value=>draft.intro=value));
    const submit=el('button',editing?'변경 저장':'장면 만들기','primary');
    const actions=el('div',null,'scene-actions');
    if(editing)actions.append(button('취소',()=>{editing=null;render();}));
    actions.append(submit);
    form.append(actions);
    form.onsubmit=async event=>{
      event.preventDefault();
      if(await send({action:editing?'scene-edit':'scene-create',scene:editing?.id,...draft})){
        editing=null;
        render();
      }
    };
    page.replaceChildren(...rows,form);
  }
  start('장면 관리','SESSION',page);
  render();
}
