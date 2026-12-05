export function paint(canvas) {
  const c=canvas.getContext('2d');
  let seed=2349;
  const random=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};
  const fill=(color,x,y,w,h)=>{c.fillStyle=color;c.fillRect(x,y,w,h);};
  const line=(color,width,points)=>{
    c.strokeStyle=color;c.lineWidth=width;c.beginPath();
    points.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.stroke();
  };
  fill('#262932',0,0,1120,720);
  fill('#102a32',0,0,1120,166);
  for(let i=0;i<1700;i++){
    const x=random()*1120,y=random()*172;
    line(i%3?'#557e7b34':'#83bbb347',1,[[x,y],[x+random()*55,y+random()*3]]);
  }
  fill('#15151b',0,165,1120,13);
  fill('#565358',0,176,1120,10);
  fill('#32333b',0,187,1120,39);
  fill('#161922',0,226,1120,24);
  fill('#424049',0,255,1120,7);
  fill('#414049',0,632,1120,8);
  fill('#171820',0,640,1120,80);
  c.setLineDash([20,18]);
  line('#b39d6474',2,[[0,673],[1120,673]]);
  c.setLineDash([]);
  for(let i=0;i<2600;i++){
    const x=random()*1120,y=180+random()*540;
    fill(i%2?'#b5b3b611':'#00000028',x,y,random()*6+1,random()*3+1);
  }
  for(let x=22;x<1120;x+=91){
    fill('#131519',x,154,21,46);fill('#57525a',x+3,158,15,33);
    fill('#ad8860',x+5,165,11,3);
  }
  function building(x,y,w,h,color) {
    fill('#090a10a0',x+12,y+14,w,h);
    fill('#171720',x,y,w,h);
    fill('#62616c',x+4,y+4,w-8,h-8);
    fill(color,x+9,y+9,w-18,h-18);
    for(let yy=y+16;yy<y+h-10;yy+=11) fill('#9b9da51a',x+12,yy,w-24,1);
    line('#11141a',4,[[x+w*.49,y+10],[x+w*.49,y+h-10]]);
    fill('#17191e',x+w-48,y+20,26,33);
    for(let j=0;j<5;j++) fill('#52515b',x+w-45,y+23+j*5,20,2);
  }
  building(-20,281,205,258,'#373443');
  building(937,403,198,225,'#3c3b49');
  building(738,263,167,95,'#3b3543');
  function freight(x,y,w,h,color) {
    fill('#101017a8',x+7,y+9,w,h);
    fill('#17151d',x,y,w,h);
    fill(color,x+3,y+3,w-6,h-6);
    if(w>h) for(let i=7;i<w-4;i+=6) fill('#12121c72',x+i,y+4,2,h-8);
    else for(let i=7;i<h-4;i+=6) fill('#12121c72',x+4,y+i,w-8,2);
    line('#ddd8c65a',1,[[x+3,y+h-3],[x+3,y+3],[x+w-3,y+3]]);
  }
  freight(215,274,124,39,'#655253');freight(215,323,124,38,'#4e625a');
  freight(400,274,43,120,'#4f536c');freight(453,274,44,119,'#745441');
  freight(530,359,126,37,'#785b48');freight(530,403,126,37,'#4d5c61');
  freight(213,550,139,42,'#54546b');freight(405,573,128,36,'#68574d');
  freight(717,544,41,70,'#4d5958');freight(770,544,53,70,'#71534e');
  freight(983,262,129,36,'#526069');freight(983,310,129,36,'#68534e');
  c.setLineDash([12,7]);
  for(const [x,y,w,h] of [[207,267,142,107],[393,265,113,138],[521,349,145,102],[704,533,129,88],[969,255,156,103]]){
    c.strokeStyle='#b69b6666';c.lineWidth=2;c.strokeRect(x,y,w,h);
  }
  c.setLineDash([]);
  for(const [x,y,color] of [[124,258,'#a75cff'],[294,221,'#75eded'],[692,235,'#fd7a67'],[983,375,'#ff557d'],[700,615,'#59c9dc'],[166,566,'#f765a5']]){
    const glow=c.createRadialGradient(x,y,0,x,y,87);
    glow.addColorStop(0,color+'53');glow.addColorStop(1,color+'00');
    fill(glow,x-87,y-87,174,174);fill(color,x-5,y-2,13,3);
  }
  const shade=c.createLinearGradient(0,0,0,720);
  shade.addColorStop(0,'#10101e18');shade.addColorStop(.6,'#10101e00');shade.addColorStop(1,'#0b091b75');
  fill(shade,0,0,1120,720);
  c.font='600 14px monospace';c.fillStyle='#bfd4d181';c.letterSpacing='5px';
  c.fillText('PIER 07',31,130);
  c.fillStyle='#d0c0a75c';
  c.fillText('CARGO TRANSFER',474,510);
  c.fillText('SERVICE ROAD',839,697);
}
