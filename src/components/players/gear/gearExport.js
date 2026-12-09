import {GROUPS,SLOTS,heroRows,groupTotal,scaleFor,totalLabel,qualityColor} from './gearModel.js';
// Canvas export for Discord. Draws every hero row (never a clipped scroll viewport), the identity,
// the "Arena defence team" label, a legend and the observation time. No navigation UI is drawn.
// Artwork that cannot be loaded (offline, blocked) is replaced by initials so the export never fails because of it.
const BG='#0B1420',SURF='#152638',LINE='#263748',TEXT='#EDF0F5',MUTED='#A5BDCF',GOLD='#D9B477';
const font=(px,w=400)=>`${w} ${px}px system-ui,-apple-system,Segoe UI,Roboto,sans-serif`;
const when=iso=>{const d=iso?new Date(iso):null;return d&&!Number.isNaN(d.getTime())?d.toISOString().replace('T',' ').slice(0,16)+' UTC':null;};
export function loadImage(src,timeoutMs=4000){
 return new Promise(resolve=>{
  if(!src||typeof Image==='undefined')return resolve(null);
  const img=new Image();img.crossOrigin='anonymous';
  const t=setTimeout(()=>resolve(null),timeoutMs);
  img.onload=()=>{clearTimeout(t);resolve(img);};img.onerror=()=>{clearTimeout(t);resolve(null);};
  img.src=src;
 });
}
const fit=(ctx,text,max)=>{if(ctx.measureText(text).width<=max)return text;let s=String(text);while(s.length>1&&ctx.measureText(s+'…').width>max)s=s.slice(0,-1);return s+'…';};
function art(ctx,img,x,y,s,fallback,stroke){
 ctx.save();ctx.beginPath();ctx.roundRect(x,y,s,s,8);ctx.clip();ctx.fillStyle='#192638';ctx.fillRect(x,y,s,s);
 if(img)ctx.drawImage(img,x,y,s,s);else{ctx.fillStyle=GOLD;ctx.font=font(s*.36,700);ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(fallback,x+s/2,y+s/2);}
 ctx.restore();if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=2;ctx.beginPath();ctx.roundRect(x,y,s,s,8);ctx.stroke();}
}
const initials=n=>String(n||'?').split(/\s+/).map(w=>w[0]).join('').slice(0,2).toUpperCase();
// Layout is a pure function of the rows so it can be tested without a canvas.
export function layoutFor(rowCount,view){
 const W=view==='chart'?900:960,head=156,rowH=view==='chart'?118:84,legend=70;
 return {W,head,rowH,legend,H:head+rowCount*rowH+legend+16};
}
export async function renderGearImage({heroes,identity={},observedAt,retrievedAt,view='equipment',metric='enhancement',createCanvas,imageLoader=loadImage}){
 const rows=heroRows(heroes);
 if(!rows.length)throw new Error('No equipment information available to export.');
 const L=layoutFor(rows.length,view),scale=2;
 const canvas=createCanvas?createCanvas(L.W*scale,L.H*scale):Object.assign(document.createElement('canvas'),{width:L.W*scale,height:L.H*scale});
 const ctx=canvas.getContext('2d');ctx.scale(scale,scale);
 const imgs=await Promise.all(rows.map(async r=>({hero:await imageLoader(r.icon),widget:r.widget.present?await imageLoader(r.widget.icon):null,
  slots:await Promise.all(['goggles','boots','gloves','belt'].map(k=>r.slots[k]?imageLoader(r.slots[k].icon):null))})));
 ctx.fillStyle=BG;ctx.fillRect(0,0,L.W,L.H);
 ctx.textBaseline='alphabetic';ctx.textAlign='left';
 ctx.fillStyle=TEXT;ctx.font=font(26,700);ctx.fillText('Hero gear',24,42);
 ctx.fillStyle=GOLD;ctx.font=font(15,600);ctx.fillText('Arena defence team',24,66);
 ctx.fillStyle=TEXT;ctx.font=font(17,600);
 ctx.fillText(fit(ctx,[identity.name,identity.alliance?'['+identity.alliance+']':null,identity.state?'State '+identity.state:null].filter(Boolean).join(' · '),L.W-48),24,92);
 ctx.fillStyle=MUTED;ctx.font=font(13);
 const o=when(observedAt),r=when(retrievedAt);
 ctx.fillText([o?'Observed '+o:'Observation time unknown',r?'Retrieved '+r:null].filter(Boolean).join('  ·  '),24,114);
 let y=L.head;
 if(view==='chart'){
  const sc=scaleFor(rows,metric),bx=180,bw=L.W-bx-190;
  ctx.fillStyle=MUTED;ctx.font=font(11);ctx.textAlign='center';
  for(const t of sc.ticks)ctx.fillText(String(t),bx+t/sc.max*bw,y-6);
  ctx.textAlign='left';
  rows.forEach((row,i)=>{
   const top=y+i*L.rowH;
   ctx.fillStyle=SURF;ctx.beginPath();ctx.roundRect(16,top,L.W-32,L.rowH-8,10);ctx.fill();
   art(ctx,imgs[i].hero,24,top+10,40,initials(row.name),qualityColor(row.rarity));
   ctx.fillStyle=TEXT;ctx.font=font(15,700);ctx.fillText(fit(ctx,row.name,100),72,top+28);
   ctx.fillStyle=MUTED;ctx.font=font(11);ctx.fillText(fit(ctx,[row.troop,row.generation!=null?'Gen '+row.generation:null].filter(Boolean).join(' · '),100),72,top+46);
   GROUPS.forEach((g,gi)=>{
    const t=groupTotal(row,g.key,metric),by=top+14+gi*44;
    ctx.fillStyle='#0F1C2B';ctx.fillRect(bx,by,bw,20);
    let x=bx;
    for(const p of t.parts.filter(p=>p.value>0)){const w=p.value/sc.max*bw;ctx.fillStyle=g.color;ctx.globalAlpha=x===bx?1:.72;ctx.fillRect(x,by,Math.max(1,w-1),20);x+=w;}
    ctx.globalAlpha=1;
    ctx.fillStyle=g.color;ctx.font=font(11,700);ctx.fillText(g.label,bx-60,by+14);
    ctx.fillStyle=TEXT;ctx.font=font(12,700);ctx.fillText(totalLabel(t),bx+bw+10,by+14);
    ctx.fillStyle=MUTED;ctx.font=font(10);ctx.fillText(fit(ctx,t.parts.map(p=>p.label+' '+(p.value==null?'?':p.value)).join(' + '),170),bx+bw+10,by+30);
   });
  });
 }else{
  const cx=[330,448,566,684,802],heads=['Widget','Goggles','Boots','Gloves','Belt'];
  ctx.font=font(12,700);ctx.textAlign='center';
  heads.forEach((h,i)=>{ctx.fillStyle=i===0?MUTED:i<3?GROUPS[0].color:GROUPS[1].color;ctx.fillText(h,cx[i]+54,y-10);});
  ctx.textAlign='left';
  rows.forEach((row,i)=>{
   const top=y+i*L.rowH;
   ctx.fillStyle=SURF;ctx.beginPath();ctx.roundRect(16,top,L.W-32,L.rowH-8,10);ctx.fill();
   art(ctx,imgs[i].hero,24,top+12,52,initials(row.name),qualityColor(row.rarity));
   ctx.fillStyle=TEXT;ctx.font=font(15,700);ctx.fillText(fit(ctx,row.name,230),86,top+30);
   ctx.fillStyle=MUTED;ctx.font=font(12);
   ctx.fillText(fit(ctx,[row.troop,row.generation!=null?'Gen '+row.generation:null,row.rarity].filter(Boolean).join(' · '),230),86,top+48);
   ctx.fillText(fit(ctx,[row.level!=null?'Lv '+row.level:null,row.stars!=null?row.stars+'★':null,row.position!=null?'Arena slot '+row.position:null].filter(Boolean).join(' · '),230),86,top+64);
   const cells=[{present:row.widget.present,top:row.widget.level,bottom:null,img:imgs[i].widget,color:GOLD},
    ...['goggles','boots','gloves','belt'].map((k,j)=>{const s=row.slots[k];return {present:!!s,top:s?.enhancement,bottom:s?.mastery,img:imgs[i].slots[j],color:qualityColor(s?.quality)||LINE};})];
   cells.forEach((c,j)=>{
    const x=cx[j],w=108,cy=top+8;
    ctx.strokeStyle=c.present?c.color:LINE;ctx.lineWidth=1.5;ctx.setLineDash(c.present?[]:[4,3]);ctx.beginPath();ctx.roundRect(x,cy,w,62,8);ctx.stroke();ctx.setLineDash([]);
    if(!c.present){ctx.fillStyle=MUTED;ctx.font=font(16);ctx.textAlign='center';ctx.fillText('—',x+w/2,cy+37);ctx.textAlign='left';return;}
    art(ctx,c.img,x+w/2-14,cy+4,28,'',null);
    ctx.textAlign='center';ctx.fillStyle=TEXT;ctx.font=font(14,700);ctx.fillText(c.top==null?'?':String(c.top),x+w/2,cy+47);
    if(c.bottom!=null){ctx.fillStyle=MUTED;ctx.font=font(10);ctx.fillText('M'+c.bottom,x+w/2,cy+58);}
    ctx.textAlign='left';
   });
  });
 }
 const ly=L.head+rows.length*L.rowH+24;
 ctx.font=font(12);let lx=24;
 for(const g of GROUPS){ctx.fillStyle=g.color;ctx.fillRect(lx,ly-10,12,12);ctx.fillStyle=MUTED;const t=g.label+': '+g.slots.map(s=>SLOTS.find(x=>x.key===s).label).join(' + ');ctx.fillText(t,lx+18,ly);lx+=ctx.measureText(t).width+44;}
 ctx.fillStyle=MUTED;ctx.fillText('Equipment levels as reported. “?” = not reported. Quality colours follow the reported quality.',24,ly+24);
 return {canvas,layout:L,rows:rows.length};
}
export const toBlob=canvas=>new Promise((res,rej)=>canvas.toBlob(b=>b?res(b):rej(new Error('The image could not be created.')),'image/png'));
// Share where the platform supports files, otherwise download. Resolves to 'shared' | 'downloaded'.
export async function shareGearImage(args,{nav=typeof navigator!=='undefined'?navigator:null,doc=typeof document!=='undefined'?document:null,filename='hero-gear.png'}={}){
 const {canvas}=await renderGearImage(args);const blob=await toBlob(canvas);
 const file=typeof File!=='undefined'?new File([blob],filename,{type:'image/png'}):null;
 if(file&&nav?.canShare?.({files:[file]})){
  try{await nav.share({files:[file],title:'Hero gear'});return 'shared';}catch(e){if(e?.name==='AbortError')return 'cancelled';/* fall through to download */}
 }
 const url=URL.createObjectURL(blob),a=doc.createElement('a');a.href=url;a.download=filename;doc.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);
 return 'downloaded';
}
