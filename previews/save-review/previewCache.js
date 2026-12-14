const plain=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
export function sameWorkspaceValue(a,b){
 if(a===b)return true;
 if(Array.isArray(a)||Array.isArray(b))return Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&a.every((v,i)=>sameWorkspaceValue(v,b[i]));
 if(plain(a)&&plain(b)){const ak=Object.keys(a).filter(k=>a[k]!==undefined).sort(),bk=Object.keys(b).filter(k=>b[k]!==undefined).sort();return ak.length===bk.length&&ak.every((k,i)=>k===bk[i]&&sameWorkspaceValue(a[k],b[k]));}return false;
}
const equal=sameWorkspaceValue;
export function workspaceCache(){
 const db=new Promise((resolve,reject)=>{const request=indexedDB.open('letter-demo-'+(location.pathname.includes('checks')?'checks':location.search||'review'),1);request.onupgradeneeded=()=>request.result.createObjectStore('workspace');request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);});
 return {
  async read(){const database=await db;return new Promise((resolve,reject)=>{const tx=database.transaction('workspace'),r=tx.objectStore('workspace').get('3573-leaders');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});},
  async write(value,expectedTransferGeneration,expectedLocal,expectedHistory){
   const database=await db;
   return new Promise((resolve,reject)=>{
    const tx=database.transaction('workspace','readwrite'),table=tx.objectStore('workspace');
    const cached=table.get('3573-leaders');
    let stale=false;
    cached.onsuccess=()=>{
     stale=cached.result?.transfers?.generation!==expectedTransferGeneration ||
       (expectedLocal !== undefined && !equal(cached.result?.local ?? null,expectedLocal));
     // A second tab must never replace a newer, possibly unsent attendance record.
     if(expectedHistory!==undefined){
      const onDisk=cached.result?.local?.foundry?.pastEvents??null;
      if(!equal(onDisk,expectedHistory)&&!equal(onDisk,value.local?.foundry?.pastEvents??null))stale=true;
     }
     if(stale)tx.abort();
     else table.put(value,'3573-leaders');
    };
    tx.oncomplete=()=>resolve();
    tx.onerror=()=>reject(tx.error);
    tx.onabort=()=>reject(stale?Object.assign(Error('Workspace changed in another tab. Reload before saving.'),{code:'stale-device-data'}):tx.error||Error('Device save interrupted'));
   });
  },
 };
}
