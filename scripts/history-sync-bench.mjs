import {createSharedWorkspace} from '../roster-site/src/sharedWorkspace.js'
import {sharedData} from '../roster-site/shared/workspace.js'
import {applyPast} from '../roster-site/src/events/history.js'
const initial=sharedData({players:Array.from({length:500},(_,i)=>({id:String(i+1),username:'Player '+i,notes:'x'.repeat(1500)}))})
const event={id:'test',version:'v1',state:'3573',kind:'foundry',method:'full',date:'2025-01-01',time:'',alliance:'HOT',legion:1,rows:initial.players.slice(0,40).map(({id,username},i)=>({id,name:username,role:i<30?'join':'sub',status:i<30?'attended':'participated'}))}
const wait=t=>new Promise(r=>setTimeout(r,t))
for(const live of [true,false]){
 const rows=[]
 for(let i=0;i<7;i++){
 let writes=0,calls=[],last,resolve,done=new Promise(r=>resolve=r)
 const client=createSharedWorkspace({initial:sharedData({}),cache:{read:async()=>null,write:async value=>{writes++;last=structuredClone(value)}},request:async(m,q)=>{
 if(!q)return {revision:1,data:initial}
 calls.push(m);await wait(80)
 return m==='GET'?{unchanged:true,revision:1}:{revision:2,data:q.data}
 },onStatus:s=>{if(s.revision===2&&!s.syncing)resolve()}})
 await client.initialize();client.inspect(s=>s.live=live);writes=0
 const t=performance.now()
 if(process.argv[2]==='before')await client.update(prev=>applyPast(prev,event));else await client.stageHistory(prev=>applyPast(prev,event))
 const local=performance.now()
 if(process.argv[2]==='before')await client.syncAndWait()
 
 await done
 rows.push([local-t,performance.now()-local,calls.join('+'),writes]);client.dispose()
 }
 console.log(live,rows.sort((a,b)=>a[0]-b[0])[3][0],rows.sort((a,b)=>a[1]-b[1])[3])
}
