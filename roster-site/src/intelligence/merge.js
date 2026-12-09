import {ms,hash,deepFreeze,fid as validFid} from './core.js';
import {emptyStore,normalizeStore} from './model.js';
import {deriveLatest,blankPlayer} from './observations.js';
// Non-destructive merge of two stores (another tab, another device, an imported file).
// Rules:
//  * observations are append-only: union by id, never edited or removed
//  * snapshots are immutable: same id with different content is a CONFLICT, kept
//    separately, never overwritten; tampered content (bad integrity hash) is rejected
//  * mutable records (names, archive state, manual notes) resolve last-writer-wins
//    per record, using their own updatedAt
//  * latest-profile caches are recomputed from observations, never merged
//  * nothing is ever deleted by a merge (archiving is a flag, not removal)
const newer=(a,b)=>{const x=ms(a?.updatedAt)??-1,y=ms(b?.updatedAt)??-1;return x===y?(JSON.stringify(a)>=JSON.stringify(b)?a:b):x>y?a:b;};
function lww(a={},b={}){
 const out={...a};
 for(const [k,v] of Object.entries(b))out[k]=k in a?newer(a[k],v):v;
 return out;
}
const byAt=(a,b,field='observedAt')=>!a?b:!b?a:ms(b[field])>ms(a[field])?b:a;

export function mergeStores(local,incoming,{now=new Date().toISOString()}={}){
 const a=normalizeStore(local),b=normalizeStore(incoming);
 const out=emptyStore();
 const report={observationsAdded:0,snapshotsAdded:0,conflicts:[],rejected:[]};
 out.states={...a.states};
 for(const [k,v] of Object.entries(b.states))out.states[k]=k in a.states?{addedAt:ms(v.addedAt)<ms(a.states[k].addedAt)?v.addedAt:a.states[k].addedAt,updatedAt:ms(v.updatedAt)>ms(a.states[k].updatedAt)?v.updatedAt:a.states[k].updatedAt}:v;
 out.alliances=lww(a.alliances,b.alliances);
 // observations
 out.observations={};
 for(const f of new Set([...Object.keys(a.observations),...Object.keys(b.observations)])){
  if(!validFid(f))continue;
  const have=new Map((a.observations[f]||[]).map(o=>[o.id,o]));
  const before=have.size;
  for(const o of b.observations[f]||[]){if(o&&o.id&&!have.has(o.id)&&o.fid===f&&Number.isFinite(ms(o.observedAt)))have.set(o.id,o);}
  report.observationsAdded+=have.size-before;
  out.observations[f]=[...have.values()].sort((x,y)=>(ms(x.observedAt)-ms(y.observedAt))||(x.id<y.id?-1:1));
 }
 // players: manual fields per-field last-writer-wins; "latest" is derived
 const ids=new Set([...Object.keys(a.players),...Object.keys(b.players),...Object.keys(out.observations)]);
 out.players={};
 for(const id of ids){
  const x=a.players[id]||blankPlayer(id),y=b.players[id]||blankPlayer(id);
  const pick=(fieldAt)=>ms(y[fieldAt])>ms(x[fieldAt]);
  const manual={...x.manual};
  for(const [field,at] of [['troops','troopsAt'],['note','noteAt']]){
   if(ms(y.manual?.[at])>ms(x.manual?.[at])||(x.manual?.[at]==null&&y.manual?.[field]!=null)){manual[field]=y.manual[field];manual[at]=y.manual[at];}
  }
  const hist=new Map();for(const h of [...(x.manual?.troopHistory||[]),...(y.manual?.troopHistory||[])])hist.set(h.at+'|'+h.infantry+'|'+h.lancer+'|'+h.marksman,h);
  if(hist.size)manual.troopHistory=[...hist.values()].sort((p,q)=>ms(p.at)-ms(q.at)).slice(-60);
  // hero gear: the observation with the later observation time wins (retrieval time breaks ties); history is the union
  let gear;
  {const gx=x.gear,gy=y.gear;
   if(gx||gy){
    const cx=gx?.current,cy=gy?.current;
    const yWins=cy&&(!cx||ms(cy.observedAt)>ms(cx.observedAt)||(ms(cy.observedAt)===ms(cx.observedAt)&&ms(cy.retrievedAt)>ms(cx.retrievedAt))||(cx.observedAt==null&&cy.observedAt==null&&ms(cy.retrievedAt)>ms(cx.retrievedAt)));
    const cur=yWins?cy:cx,loser=yWins?cx:cy;
    const h=new Map();for(const e of [...(gx?.history||[]),...(gy?.history||[]),...(loser&&loser.hash!==cur?.hash?[loser]:[])])h.set((e.hash||'')+'|'+e.retrievedAt,e);
    gear={current:cur,history:[...h.values()].sort((p,q)=>ms(p.retrievedAt)-ms(q.retrievedAt)).slice(-10)};
   }}
  const watchWins=pick('watchAt');
  out.players[id]={fid:id,watch:watchWins?y.watch:x.watch,watchAt:watchWins?y.watchAt:x.watchAt||null,manual,...(gear?{gear}:{}),
   lookup:byAt(x.lookup,y.lookup,'at')||null,updatedAt:ms(y.updatedAt)>ms(x.updatedAt)?y.updatedAt:x.updatedAt,
   latest:out.observations[id]?deriveLatest(out.observations[id]):null};
 }
 out.boards={};for(const k of new Set([...Object.keys(a.boards),...Object.keys(b.boards)]))out.boards[k]=byAt(a.boards[k],b.boards[k]);
 out.rosters={};for(const k of new Set([...Object.keys(a.rosters),...Object.keys(b.rosters)]))out.rosters[k]=byAt(a.rosters[k],b.rosters[k]);
 // immutable snapshots
 out.snapshots={...a.snapshots};
 for(const [id,s] of Object.entries(b.snapshots)){
  if(!s?.content||hash(s.content)!==s.integrity||s.content.id!==id){report.rejected.push({id,reason:'integrity'});continue;}
  const mine=out.snapshots[id];
  if(!mine){out.snapshots[id]=s;report.snapshotsAdded++;}
  else if(mine.integrity!==s.integrity)report.conflicts.push({id:'conflict:'+id+':'+s.integrity,snapshotId:id,at:now,reason:'Snapshot content differs; the local copy was kept and the other was not applied.'});
 }
 for(const s of Object.values(out.snapshots))deepFreeze(s); // parsed copies are frozen again: immutability survives reload
 out.snapshotMeta=lww(a.snapshotMeta,b.snapshotMeta);
 for(const id of Object.keys(out.snapshotMeta))if(!out.snapshots[id])delete out.snapshotMeta[id];
 out.collections=lww(a.collections,b.collections);
 out.confirmations=lww(a.confirmations,b.confirmations);
 const seen=new Map(a.conflicts.map(c=>[c.id,c]));
 for(const c of [...b.conflicts,...report.conflicts])if(!seen.has(c.id))seen.set(c.id,c);
 out.conflicts=[...seen.values()];
 out.revision=Math.max(a.revision,b.revision)+1;
 return {store:out,report};
}
