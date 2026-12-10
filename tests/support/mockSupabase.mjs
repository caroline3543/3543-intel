// A local stand-in for the leader API and a Supabase Realtime server speaking the Phoenix v2 protocol.
// It enforces what the database policy enforces (valid signed token, workspace claim, exact topic,
// receive-only) so tests can prove which clients can and cannot hear the revision bell.
import {createHash,createHmac,timingSafeEqual} from 'node:crypto';
import {createReadStream,existsSync} from 'node:fs';
import {createServer} from 'node:http';
import {gunzipSync} from 'node:zlib';
import {extname,join} from 'node:path';
export const REALTIME_TOPIC='workspace:3573-leaders';
export function mintTestToken(secret,{workspace='3573-leaders',now=Date.now()}={}){
 const unsigned=Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url')+'.'+Buffer.from(JSON.stringify({aud:'authenticated',role:'authenticated',app_metadata:{workspace},iat:Math.floor(now/1000),exp:Math.floor(now/1000)+600})).toString('base64url');
 return unsigned+'.'+createHmac('sha256',secret).update(unsigned).digest('base64url');
}
import {workspaceServer} from './workspaceServer.js';
export const SECRET='t'.repeat(48);
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css'};
const b64=v=>JSON.parse(Buffer.from(v,'base64url'));
export function verifyToken(token,now=Date.now()){
 try{
  const [h,p,sig]=String(token).split('.');
  const expected=createHmac('sha256',SECRET).update(h+'.'+p).digest('base64url');
  if(sig?.length!==expected.length||!timingSafeEqual(Buffer.from(sig),Buffer.from(expected)))return null;
  const claims=b64(p);
  return claims.exp*1000>now&&claims.role==='authenticated'?claims:null;
 }catch{return null;}
}
function accept(key){return createHash('sha1').update(key+'258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');}
function frame(opcode,payload=Buffer.alloc(0)){
 const n=payload.length,head=n<126?Buffer.from([0x80|opcode,n]):n<65536?Buffer.from([0x80|opcode,126,n>>8,n&255]):null;
 return Buffer.concat([head,payload]);
}
function parser(onFrame){
 let buffer=Buffer.alloc(0);
 return chunk=>{
  buffer=Buffer.concat([buffer,chunk]);
  for(;;){
   if(buffer.length<2)return;
   const opcode=buffer[0]&15;let length=buffer[1]&127,offset=2;
   if(length===126){if(buffer.length<4)return;length=buffer.readUInt16BE(2);offset=4;}
   else if(length===127){if(buffer.length<10)return;length=Number(buffer.readBigUInt64BE(2));offset=10;}
   const masked=Boolean(buffer[1]&128);
   if(buffer.length<offset+(masked?4:0)+length)return;
   const mask=masked?buffer.subarray(offset,offset+4):null;if(masked)offset+=4;
   const payload=Buffer.from(buffer.subarray(offset,offset+length));
   if(mask)for(let i=0;i<payload.length;i++)payload[i]^=mask[i%4];
   buffer=buffer.subarray(offset+length);
   onFrame(opcode,payload);
  }
 };
}
export async function startMock({dist,page,seed,latencyMs=0}){
 const store=workspaceServer(seed);
 const flags={apiDown:false,realtimeDown:false};
 const stats={joins:0,rejected:0,activeSockets:0,maxSockets:0,tokensIssued:0,broadcasts:0,frames:[]};
 const sockets=new Set();
 const server=createServer(async(req,res)=>{
  const url=new URL(req.url,'http://x'),cookie=req.headers.cookie||'';
  const leader=/(?:^|; )leader=([\w-]+)/.exec(cookie)?.[1];
  const json=(status,body)=>{res.writeHead(status,{'content-type':'application/json','cache-control':'no-store'});res.end(JSON.stringify(body));};
  if(url.pathname==='/api/workspace'){
   if(!leader)return json(401,{error:'Sign in again.'});
   if(flags.apiDown)return json(502,{error:'Shared storage is unavailable.'});
   if(latencyMs)await new Promise(done=>setTimeout(done,latencyMs));
   let body={};if(req.method==='POST'){const chunks=[];for await(const c of req)chunks.push(c);body=JSON.parse(Buffer.concat(chunks).toString()||'{}');}
   if(req.method==='GET'){const since=/^\d+$/.test(url.searchParams.get('revision')||'')?{revision:Number(url.searchParams.get('revision'))}:undefined;return json(200,await store.request('GET',since));}
   let result;
   try{result=await store.request('POST',{revision:body.revision,data:body.encoded?JSON.parse(gunzipSync(Buffer.from(body.encoded,'base64')).toString()):body.data});}
   catch(error){return json(400,{error:error.message});}
   if(!result.conflict)broadcast(result.revision);
   return json(result.conflict?409:200,result);
  }
  if(url.pathname==='/api/realtime-token'&&req.method==='POST'){
   if(!leader)return json(401,{error:'Sign in again.'});
   stats.tokensIssued++;
   const token=mintTestToken(SECRET),expiresAt=Date.now()+600000;
   return json(200,{url:'http://127.0.0.1:'+server.address().port,anonKey:'anon-public',token,expiresAt,topic:REALTIME_TOPIC});
  }
  const file=join(dist,url.pathname==='/'?page:url.pathname);
  if(!file.startsWith(dist)||!existsSync(file)){res.writeHead(404).end();return;}
  res.writeHead(200,{'content-type':types[extname(file)]||'application/octet-stream'});createReadStream(file).pipe(res);
 });
 // The database trigger: revision number only.
 function broadcast(revision){
  const payload={type:'broadcast',event:'revision',payload:{revision}};
  for(const s of sockets)for(const [topic,join_ref] of s.joined){
   stats.broadcasts++;
   const text=JSON.stringify([join_ref,null,topic,'broadcast',payload]);
   setTimeout(()=>s.send(text),latencyMs);
  }
 }
 server.on('upgrade',(req,socket)=>{
  const key=req.headers['sec-websocket-key'];
  if(!key||flags.realtimeDown||!req.url.startsWith('/realtime/v1/websocket')){socket.destroy();return;}
  socket.write(['HTTP/1.1 101 Switching Protocols','Upgrade: websocket','Connection: Upgrade','Sec-WebSocket-Accept: '+accept(key),'',''].join('\r\n'));
  const s={kill:()=>socket.destroy(),joined:new Map(),send:text=>{if(!socket.destroyed)socket.write(frame(1,Buffer.from(text)));}};
  sockets.add(s);stats.activeSockets++;stats.maxSockets=Math.max(stats.maxSockets,stats.activeSockets);
  const reply=(join_ref,ref,topic,status,response={})=>s.send(JSON.stringify([join_ref,ref,topic,'phx_reply',{status,response}]));
  socket.on('data',parser((opcode,payload)=>{
   if(opcode===8){socket.end(frame(8));return;}
   if(opcode===9){socket.write(frame(10,payload));return;}
   if(opcode!==1)return;
   const [join_ref,ref,topic,event,body]=JSON.parse(payload.toString());
   stats.frames.push({event,topic});
   if(event==='heartbeat')return reply(null,ref,'phoenix','ok');
   if(event==='phx_join'){
    const claims=verifyToken(body?.access_token);
    const allowed=claims&&claims.app_metadata?.workspace==='3573-leaders'&&topic==='realtime:'+REALTIME_TOPIC&&body?.config?.private===true;
    if(!allowed){stats.rejected++;return reply(join_ref,ref,topic,'error',{reason:'Unauthorized: You do not have permissions to read from this Channel topic'});}
    stats.joins++;s.joined.set(topic,join_ref);return reply(join_ref,ref,topic,'ok',{postgres_changes:[]});
   }
   if(event==='access_token'){return reply(join_ref,ref,topic,verifyToken(body?.access_token)?'ok':'error');}
   if(event==='phx_leave'){s.joined.delete(topic);reply(join_ref,ref,topic,'ok');return;}
   // Clients have no INSERT policy: any publish attempt is refused.
   if(event==='broadcast')return reply(join_ref,ref,topic,'error',{reason:'publish not permitted'});
  }));
  const gone=()=>{if(sockets.delete(s))stats.activeSockets--;};
  socket.on('close',gone);socket.on('error',gone);
 });
 await new Promise(done=>server.listen(0,'127.0.0.1',done));
 return {origin:'http://127.0.0.1:'+server.address().port,store,stats,sockets,
  flags,dropSockets(){for(const s of [...sockets])s.kill();},
  async close(){server.closeAllConnections?.();await new Promise(done=>server.close(done));}};
}
