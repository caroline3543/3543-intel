// Shared primitives for the Intelligence workspace.
// Everything here is pure so it can be tested without a browser.
//
// Vocabulary used throughout:
//   unknown  = no value was ever observed (null/undefined; NEVER 0)
//   zero     = a verified observation of exactly 0
//   observed = the provider's own cache time for a value (what "as of" means)
//   retrieved= when we asked the provider (can be much later than observed)
export const SCHEMA='caroline3573.intelligence';
export const VERSION=1;

export const isoOrNull=v=>{const t=Date.parse(v);return Number.isFinite(t)?new Date(t).toISOString():null;};
export const ms=v=>{const t=Date.parse(v);return Number.isFinite(t)?t:null;};
// A score/power is "known" only when it is a finite non-negative number. 0 is known.
export const known=v=>v!==null&&v!==undefined&&v!==''&&Number.isFinite(Number(v))&&Number(v)>=0;
export const num=v=>known(v)?Number(v):null;
export const fid=v=>{const s=String(v??'').trim();return /^[1-9]\d{3,14}$/.test(s)?s:null;};
export const stateId=v=>{const s=String(v??'').trim();return /^[1-9]\d{0,4}$/.test(s)?s:null;};
export const tagKey=v=>String(v??'').trim().toUpperCase();
// Alliance identity is scoped to its state: the same tag in two states is two alliances.
export const allianceKey=(state,tag)=>{const s=stateId(state),t=tagKey(tag);return s&&t?s+':'+t:null;};
export const splitKey=key=>{const i=String(key).indexOf(':');return {state:key.slice(0,i),tag:key.slice(i+1)};};
export const locationLabel=key=>{if(!key)return 'No alliance';const {state,tag}=splitKey(key);return '['+tag+'] S'+state;};

// Furnace ordering. Provider labels are F<n> (below FC1) or FC1..FC10.
export function furnaceRank(label){
 const m=String(label??'').trim().toUpperCase().match(/^(FC|F)(\d{1,2})$/);
 if(!m)return null;
 return m[1]==='FC'?100+Number(m[2]):Number(m[2]);
}
export const furnaceAtLeast=(label,min)=>{const a=furnaceRank(label),b=furnaceRank(min);return a!=null&&b!=null&&a>=b;};

// Deterministic JSON (sorted keys) so equal content always hashes equally.
export function stable(value){
 if(value===undefined)return 'null';
 if(value===null||typeof value!=='object')return JSON.stringify(value);
 if(Array.isArray(value))return '['+value.map(stable).join(',')+']';
 return '{'+Object.keys(value).filter(k=>value[k]!==undefined).sort().map(k=>JSON.stringify(k)+':'+stable(value[k])).join(',')+'}';
}
// FNV-1a 64-bit-ish via two 32-bit lanes. Integrity check, not security.
export function hash(value){
 const text=typeof value==='string'?value:stable(value);
 let a=0x811c9dc5,b=0x01000193^text.length;
 for(let i=0;i<text.length;i++){
  const c=text.charCodeAt(i);
  a^=c;a=Math.imul(a,0x01000193)>>>0;
  b^=c+i;b=Math.imul(b,0x85ebca6b)>>>0;
 }
 return a.toString(16).padStart(8,'0')+b.toString(16).padStart(8,'0');
}
export function deepFreeze(value){
 if(value&&typeof value==='object'&&!Object.isFrozen(value)){Object.freeze(value);for(const v of Object.values(value))deepFreeze(v);}
 return value;
}
export const clone=v=>structuredClone(v);

let counter=0;
export function newId(prefix,now=Date.now()){
 counter=(counter+1)%1296;
 const rand=typeof crypto!=='undefined'&&crypto.getRandomValues?Array.from(crypto.getRandomValues(new Uint8Array(4)),b=>b.toString(16).padStart(2,'0')).join(''):Math.random().toString(16).slice(2,10);
 return prefix+'_'+now.toString(36)+counter.toString(36)+rand;
}
export const utc=v=>{const t=isoOrNull(v);return t?t.slice(0,10)+' '+t.slice(11,16)+' UTC':'Unknown time';};
export function ageLabel(at,now=Date.now()){
 const t=ms(at);if(t==null)return 'never';
 const m=Math.max(0,Math.round((now-t)/60000));
 if(m<1)return 'just now';if(m<60)return m+'m ago';
 const h=Math.round(m/60);if(h<48)return h+'h ago';
 return Math.round(h/24)+'d ago';
}
// Observations older than this are flagged stale in warnings. Purely informational.
export const STALE_MS=6*3600*1000;
export const isStale=(at,now=Date.now(),limit=STALE_MS)=>{const t=ms(at);return t==null||now-t>limit;};
export const exactNumber=v=>known(v)?Number(v).toLocaleString('en-US'):'Unknown';
export const signed=v=>v==null?'—':(v>0?'+':v<0?'−':'')+Math.abs(v).toLocaleString('en-US');
