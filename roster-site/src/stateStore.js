import {normalizeStateId} from '../../src/services/stateWorkspaceService.js';

// No access to the shared workspace, its drafts or its sync queue.
export function stateStore(preview=false){
  const db=new Promise((resolve,reject)=>{
    const req=indexedDB.open(preview?'caroline-state-demo':'caroline-local-states',1);
    req.onupgradeneeded=()=>req.result.createObjectStore('states',{keyPath:'id'});
    req.onsuccess=()=>resolve(req.result);
    req.onerror=()=>reject(req.error);
  });
  async function run(mode,work){
    const connection=await db;
    return new Promise((resolve,reject)=>{
      const tx=connection.transaction('states',mode);
      let result,error;
      tx.oncomplete=()=>resolve(result);
      tx.onabort=()=>reject(error||tx.error||Error('Storage unavailable'));
      work(tx.objectStore('states'),value=>{result=value},reason=>{error=reason;tx.abort()});
    });
  }
  function key(value){
    const id=normalizeStateId(value);
    if(id==='3573'&&!preview)throw Error('3573 uses the shared workspace.');
    return id;
  }
  return {
    list:()=>run('readonly',(store,done)=>{store.getAllKeys().onsuccess=e=>done(e.target.result)}),
    read(value){
      const id=key(value);
      return run('readonly',(store,done)=>{store.get(id).onsuccess=e=>done(e.target.result)});
    },
    save(record){
      const id=key(record.id);
      return run('readwrite',(store,done,fail)=>{
        store.get(id).onsuccess=e=>{
          if((e.target.result?.revision??0)!==record.revision)return fail(Error('This state changed in another tab. Reload before editing.'));
          const next={...record,id,revision:record.revision+1};
          store.put(next);
          done(next);
        };
      });
    }
  };
}
