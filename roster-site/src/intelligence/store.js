import {normalizeStore,emptyStore,STORE_KEY} from './model.js';
import {mergeStores} from './merge.js';
import {verifySnapshots} from './snapshots.js';
import {deepFreeze} from './core.js';

// Local-first persistence. Every save re-reads what is on disk and MERGES before it
// writes, so two tabs (or a restored session) can never silently overwrite each other.
// Saves are serialised; a failed save keeps the data in memory and reports the failure.

export function memoryAdapter(initial=null){
 let value=initial;const hooks={failNext:false,writes:0};
 return {hooks,async load(){return value==null?null:JSON.parse(value);},async save(data){if(hooks.failNext){hooks.failNext=false;throw new Error('Storage unavailable');}value=JSON.stringify(data);hooks.writes++;},raw:()=>value};
}
export function indexedDbAdapter({name='caroline3573_intelligence',factory=typeof indexedDB!=='undefined'?indexedDB:null}={}){
 const open=()=>new Promise((resolve,reject)=>{
  if(!factory)return reject(new Error('IndexedDB is not available'));
  const r=factory.open(name,1);
  r.onupgradeneeded=()=>r.result.createObjectStore('kv');
  r.onerror=()=>reject(r.error);
  r.onblocked=()=>reject(new Error('Close other tabs of this app, then retry.'));
  r.onsuccess=()=>{const db=r.result;db.onversionchange=()=>db.close();resolve(db);};
 });
 const run=async(mode,work)=>{const db=await open();try{return await new Promise((res,rej)=>{const tx=db.transaction('kv',mode);let out;tx.oncomplete=()=>res(out);tx.onabort=()=>rej(tx.error||new Error('Save was interrupted'));out=work(tx.objectStore('kv'),r=>{out=r;});});}finally{db.close();}};
 return {
  async load(){return new Promise(async(resolve,reject)=>{try{const db=await open();const req=db.transaction('kv','readonly').objectStore('kv').get(STORE_KEY);req.onsuccess=()=>{db.close();resolve(req.result??null);};req.onerror=()=>{db.close();reject(req.error);};}catch(e){reject(e);}});},
  async save(data){await run('readwrite',store=>{store.put(data,STORE_KEY);});},
 };
}

export function createIntelligenceStore({adapter,now=()=>new Date().toISOString(),channel=null}={}){
 let current=emptyStore(),loaded=false,queue=Promise.resolve(),edits=0;
 const listeners=new Set();
 const status={saved:true,pending:0,error:null,lastSavedAt:null,tampered:[]};
 const emit=()=>listeners.forEach(l=>l(current,status));
 async function readDisk(){
  const raw=await adapter.load();
  return raw?normalizeStore(raw):emptyStore();
 }
 async function persist(){
  // Merge with whatever is on disk right now (another tab may have written).
  const disk=await readDisk();
  const {store}=mergeStores(disk,current,{now:now()});
  current=store;
  await adapter.save(current);
  status.lastSavedAt=now();
 }
 const api={
  get:()=>current,
  status:()=>({...status}),
  subscribe(fn){listeners.add(fn);return()=>listeners.delete(fn);},
  async load(){
   try{current=await readDisk();for(const s of Object.values(current.snapshots))deepFreeze(s);status.error=null;}
   catch(e){status.error=e.message;throw e;}
   status.tampered=verifySnapshots(current);loaded=true;emit();return current;
  },
  // update(fn): fn receives the current store and returns a new one (pure functions from this package).
  // The in-memory store changes immediately; the returned promise resolves when it is durably saved.
  update(fn){
   const next=fn(current);
   if(next===current)return Promise.resolve(current);
   current={...next,revision:current.revision+1};edits++;
   status.saved=false;status.pending++;emit();
   const done=queue.catch(()=>{}).then(persist).then(()=>{status.error=null;},e=>{status.error=e.message;throw e;}).finally(()=>{status.pending--;status.saved=status.pending===0&&!status.error;emit();channel?.postMessage?.({type:'saved'});});
   queue=done;done.catch(()=>{});
   return done.then(()=>current);
  },
  // Like update(), but if saving fails the in-memory change is rolled back (unless something else
  // changed the store in the meantime), so the screen never shows a value that was not saved.
  async updateConfirmed(fn){
   const before=current,n=edits;
   try{return await api.update(fn);}
   catch(e){
    if(edits===n+1){current={...before,revision:current.revision+1};emit();}
    throw e;
   }
  },
  // Merge an external store (another tab, a file). Returns the merge report.
  async absorb(incoming){
   const {store,report}=mergeStores(current,incoming,{now:now()});
   current=store;edits++;status.pending++;status.saved=false;emit();
   try{await queue.catch(()=>{});await persist();status.error=null;}catch(e){status.error=e.message;throw e;}finally{status.pending--;status.saved=status.pending===0&&!status.error;emit();}
   return report;
  },
  async reloadFromDisk(){
   const disk=await readDisk();const {store}=mergeStores(current,disk,{now:now()});current=store;emit();
  },
  flush:()=>queue.catch(e=>{throw e;}),
  isLoaded:()=>loaded,
 };
 if(channel)channel.onmessage=()=>{api.reloadFromDisk().catch(()=>{});};
 return api;
}
