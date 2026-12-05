export const stats = ['INT','REF','DEX','TECH','COOL','WILL','LUCK','MOVE','BODY','EMP'];
export const skills = [
  ['Concentration','WILL'],['Perception','INT'],['Lip Reading','INT'],['Tracking','INT'],
  ['Athletics','DEX'],['Contortionist','DEX'],['Dance','DEX'],['Endurance','WILL'],['Resist Torture/Drugs','WILL'],['Stealth','DEX'],
  ['Drive Land Vehicle','REF'],['Pilot Air Vehicle','REF'],['Pilot Sea Vehicle','REF'],['Riding','REF'],
  ['Accounting','INT'],['Animal Handling','INT'],['Bureaucracy','INT'],['Business','INT'],['Composition','INT'],['Criminology','INT'],['Cryptography','INT'],['Deduction','INT'],['Education','INT'],['Gamble','INT'],['Language','INT'],['Library Search','INT'],['Local Expert','INT'],['Science','INT'],['Tactics','INT'],['Wilderness Survival','INT'],
  ['Brawling','DEX'],['Evasion','DEX'],['Martial Arts','DEX'],['Melee Weapon','DEX'],['Acting','COOL'],['Play Instrument','TECH'],
  ['Archery','REF'],['Autofire','REF'],['Handgun','REF'],['Heavy Weapons','REF'],['Shoulder Arms','REF'],
  ['Bribery','COOL'],['Conversation','EMP'],['Human Perception','EMP'],['Interrogation','COOL'],['Persuasion','COOL'],['Personal Grooming','COOL'],['Streetwise','COOL'],['Trading','COOL'],['Wardrobe & Style','COOL'],
  ['Air Vehicle Tech','TECH'],['Basic Tech','TECH'],['Cybertech','TECH'],['Demolitions','TECH'],['Electronics/Security Tech','TECH'],['First Aid','TECH'],['Forgery','TECH'],['Land Vehicle Tech','TECH'],['Paint/Draw/Sculpt','TECH'],['Paramedic','TECH'],['Photography/Film','TECH'],['Pick Lock','TECH'],['Pick Pocket','TECH'],['Sea Vehicle Tech','TECH'],['Weaponstech','TECH'],['Conceal/Reveal Object','INT']
];
export const roles=['Rockerboy','Solo','Netrunner','Tech','Medtech','Media','Exec','Lawman','Fixer','Nomad'];
export const sheetNotes={
  injuries:'치명상 · 중독', weapons:'추가 무기와 탄약', gear:'소지품 · 패션', cyberware:'사이버웨어',
  housing:'주거 · 생활비', lifepath:'배경 · 가치관 · 목표', relations:'친구 · 적 · 관계',
  rolepath:'역할별 라이프패스', netrunning:'사이버덱 · 프로그램 · Black ICE', notes:'기타 메모'
};
export const weaponSkill=weapon=>weapon==='pistol'||weapon==='smg'?'Handgun':'Shoulder Arms';
export const skillBase=(sheet,name)=>{
  const skill=sheet.skills.find(item=>item.name===name);
  return skill ? sheet.stats[skill.stat]+skill.level+skill.mod : 0;
};
export const maxHP=sheet=>10+5*Math.ceil((sheet.stats.BODY+sheet.stats.WILL)/2);
export const wounded=actor=>actor.hp>0&&actor.hp<Math.ceil(actor.max/2)?-2:0;
export const initiativeOrder=tokens=>tokens.filter(t=>t.kind==='actor'&&t.hp>0)
  .sort((a,b)=>(b.initiative??-1)-(a.initiative??-1) || (b.initRef??0)-(a.initRef??0));
