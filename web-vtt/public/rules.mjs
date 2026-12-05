// Cover HP and first-d10 poor weapon behavior adapted from Diwako's Core Additions.
// The original MIT notice is in the repository LICENSE.
export const cover = {
  '얇은 목재': 5, '두꺼운 목재': 20, '얇은 콘크리트': 10,
  '두꺼운 콘크리트': 25, '얇은 강철': 25, '두꺼운 강철': 50,
  '얇은 석재': 20, '두꺼운 석재': 40, '얇은 방탄유리': 15,
  '두꺼운 방탄유리': 30, '얇은 플라스틱': 0, '두꺼운 플라스틱': 15
};
const bands = [6, 12, 25, 50, 100, 200, 400, 800];
export const weapons = {
  pistol: {name:'중권총', en:'HEAVY PISTOL', dv:[13,15,20,25,30,30], dice:3},
  smg: {name:'기관단총', en:'SMG', dv:[15,13,15,20,25,25,30], auto:[20,17,20,25,30], mult:3, dice:2},
  rifle: {name:'돌격소총', en:'ASSAULT RIFLE', dv:[17,16,15,13,15,20,25,30], auto:[22,20,17,20,25], mult:4, dice:5},
  shotgun: {name:'산탄총 (슬러그)', en:'SHOTGUN', dv:[13,15,20,25,30,35], dice:5},
  sniper: {name:'저격소총', en:'SNIPER RIFLE', dv:[30,25,25,20,15,16,17,20], dice:5}
};
export const meters = (a,b) => Math.round(2 * Math.hypot(a.x-b.x, a.y-b.y));
export const difficulty = (weapon, distance, mode) =>
  (mode === 'auto' ? weapon.auto : weapon.dv)?.[bands.findIndex(edge => distance <= edge)] ?? null;
export function check(base, roll) {
  const first = roll(10);
  const extra = first === 1 ? -roll(10) : first === 10 ? roll(10) : 0;
  return {first, extra, total:base+first+extra};
}
export function attack(a,b,mode,dodge,roll) {
  const weapon = weapons[a.weapon];
  const distance = meters(a,b);
  const dv = difficulty(weapon,distance,mode);
  if (dv == null) throw Error('이 무기의 사거리 밖입니다.');
  const shot = check(mode === 'auto' ? a.autoBase : a.base, roll);
  const evade = dodge && b.kind === 'actor' && b.ref >= 8 ? check(b.evasion,roll) : null;
  const threshold = evade?.total ?? dv;
  const jam = a.poor && shot.first === 1;
  const hit = !jam && shot.total > threshold;
  const margin = shot.total - threshold;
  const multiplier = mode === 'auto' && hit ? Math.min(margin,weapon.mult) : 1;
  const damage = hit ? Array.from({length:mode === 'auto' ? 2 : weapon.dice},()=>roll(6)) : [];
  return {shot,evade,dv,threshold,hit,jam,margin,damage,multiplier,
    totalDamage:damage.reduce((sum,die)=>sum+die,0)*multiplier,
    critical:damage.filter(die=>die===6).length>=2};
}
