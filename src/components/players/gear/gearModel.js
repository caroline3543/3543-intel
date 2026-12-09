import {interpretHero,interpretedStars} from '../../../services/equipmentCatalogService.js';
// Pure model for the Hero gear views. It only re-labels what the provider reported:
// nothing is estimated, and a missing value is never turned into zero.

// Goggles + Boots = Lethality, Gloves + Belt = Health (mapping verified against
// interpretHeroGear: equipment ids 10<slot><troop><quality>NN with slot 1 Goggles, 2 Gloves, 3 Belt, 4 Boots).
export const SLOTS=[
 {key:'goggles',label:'Goggles',group:'lethality'},
 {key:'boots',label:'Boots',group:'lethality'},
 {key:'gloves',label:'Gloves',group:'health'},
 {key:'belt',label:'Belt',group:'health'},
];
export const GROUPS=[
 {key:'lethality',label:'Lethality',color:'#E5A08A',slots:['goggles','boots']},
 {key:'health',label:'Health',color:'#83B8A5',slots:['gloves','belt']},
];
const SLOT_KEY={Goggles:'goggles',Helmet:'goggles',Boots:'boots',Gloves:'gloves',Belt:'belt',Armor:'belt'};
// Equipment quality colours (the app has no shared palette for hero gear; these follow the game's rarity tiers).
export const QUALITY_COLORS={Common:'#9AA7B2',Uncommon:'#7FBF7A',Rare:'#5E9BE0',Epic:'#B07AD8',Mythic:'#E2B34F',Legendary:'#E5774B',Red:'#E0524A'};
export const qualityColor=q=>QUALITY_COLORS[q]||null;
export const RARITY_COLORS=QUALITY_COLORS;
const num=v=>['string','number'].includes(typeof v)&&String(v).trim()!==''&&Number.isFinite(Number(v))?Number(v):null;

export function slotInfo(item){
 const enhancementRaw=num(item.enhancement_level ?? item.gear_level ?? item.slv);
 return {present:true,key:SLOT_KEY[item.slotLabel]||null,name:item.name,icon:item.icon,quality:item.quality||null,red:!!item.red,
  enhancement:item.enhancement==null?null:num(item.enhancement),enhancementRaw,mastery:num(item.mastery),
  eid:item.eid!=null?String(item.eid):null,troop:item.troop||null,raw:item};
}
export function heroRow(raw,index=0){
 const h=interpretHero(raw);
 const slots={goggles:null,boots:null,gloves:null,belt:null},other=[];
 for(const item of h.gear){
  const key=SLOT_KEY[item.slotLabel];
  if(key&&!slots[key])slots[key]=slotInfo(item);else other.push(slotInfo(item));
 }
 const level=num(h.widgetLevel);
 return {index,id:h.id!=null?String(h.id):null,name:h.name,catalogued:h.catalogued,icon:h.icon,troop:h.troop||null,generation:h.generation??null,rarity:h.rarity||null,
  level:num(h.level),stars:interpretedStars(h),position:num(h.position),
  widget:{present:!!h.hasWidget,level,name:h.widgetName,icon:h.widgetIcon},
  slots,otherGear:other,skills:Array.isArray(h.skill_levels)?h.skill_levels.filter(Boolean):[],raw};
}
export const heroRows=heroes=>(Array.isArray(heroes)?heroes:[]).map((h,i)=>heroRow(h,i));

// Value of one equipment slot for a metric: a number, or why there is none.
export function slotValue(slot,metric){
 if(!slot)return {value:null,status:'missing-slot'};
 const v=metric==='mastery'?slot.mastery:slot.enhancement;
 return v==null?{value:null,status:'missing-value'}:{value:v,status:'value'};
}
// Combined level of one attribute group (two slots). `confirmed` only when both are known.
export function groupTotal(row,group,metric){
 const g=GROUPS.find(x=>x.key===group);
 const parts=g.slots.map(key=>({key,label:SLOTS.find(s=>s.key===key).label,...slotValue(row.slots[key],metric)}));
 const known=parts.filter(p=>p.value!=null);
 const total=known.reduce((a,p)=>a+p.value,0);
 return {group,parts,known:known.length,total:known.length?total:null,status:known.length===2?'confirmed':known.length===1?'partial':'unknown'};
}
// One scale for every hero in the view so bars are comparable. Never smaller than the largest total.
export function scaleFor(rows,metric){
 let max=0;
 for(const r of rows)for(const g of GROUPS){const t=groupTotal(r,g.key,metric).total;if(t!=null&&t>max)max=t;}
 const step=max<=40?10:max<=100?20:max<=250?50:100;
 const top=Math.max(step,Math.ceil(max/step)*step);
 const ticks=[];for(let v=0;v<=top;v+=step)ticks.push(v);
 return {max:top,dataMax:max,step,ticks};
}
export const totalLabel=t=>t.status==='unknown'?'Unknown':t.status==='partial'?'≥ '+t.total+' known':String(t.total);
export const slotText=(slot,metric)=>{const v=slotValue(slot,metric);return v.status==='missing-slot'?'No slot reported':v.status==='missing-value'?'Not reported':String(v.value);};
export const VIEW_KEY='caroline3573_gear_view';
export function readView(storage=typeof localStorage!=='undefined'?localStorage:null){try{const v=storage?.getItem(VIEW_KEY);return v==='chart'?'chart':'equipment';}catch{return 'equipment';}}
export function writeView(view,storage=typeof localStorage!=='undefined'?localStorage:null){try{storage?.setItem(VIEW_KEY,view==='chart'?'chart':'equipment');}catch{/* preference only */}}
