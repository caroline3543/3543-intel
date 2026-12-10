// Runs the real Vercel handlers (api/workspace.js, api/realtime-token.js) locally in front of a real
// Supabase project, and serves the harness page. The browser talks to real Supabase Realtime directly.
import {createReadStream,existsSync} from 'node:fs';
import {createServer} from 'node:http';
import {extname,join} from 'node:path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css'};
export const SESSION_SECRET='live-session-secret-'+'x'.repeat(30);
export async function startLive({dist,page,supabaseUrl,anonKey,siteToken}){
 Object.assign(process.env,{SESSION_SECRET,ACCESS_PASSWORD_HASH:'salt:'+'a'.repeat(64),GAME_API_URL:supabaseUrl,GAME_API_PUBLIC_KEY:anonKey,GAME_SITE_TOKEN:siteToken});
 const {default:workspace}=await import('../../roster-site/api/workspace.js');
 const {default:realtimeToken}=await import('../../roster-site/api/realtime-token.js');
 const {sessionToken}=await import('../../roster-site/server/access.js');
 const flags={apiDown:false},stats={workspaceCalls:0,tokenCalls:0,gets:0,posts:0,getMs:[],postMs:[]};
 const server=createServer(async(req,res)=>{
  const url=new URL(req.url,'http://x');
  if(url.pathname==='/api/workspace'||url.pathname==='/api/realtime-token'){
   if(flags.apiDown){res.writeHead(502,{'content-type':'application/json'}).end('{"error":"Shared storage is unavailable."}');return;}
   const chunks=[];for await(const c of req)chunks.push(c);
   const raw=Buffer.concat(chunks).toString();
   // Vercel terminates TLS; present the same-origin headers the handlers expect.
   req.headers.origin='https://'+req.headers.host;
   // Browsers cannot send the __Host- cookie over plain HTTP, so signed-in test contexts send this header instead.
   if(req.headers['x-test-leader']==='1')req.headers.cookie=process.env.__TEST_COOKIE;
   req.query=Object.fromEntries(url.searchParams);
   req.body=raw?JSON.parse(raw):undefined;
   const out={status:200,headers:{}};
   const response={setHeader:(k,v)=>{out.headers[k]=v;},status:code=>{out.status=code;return response;},
    json:body=>{out.headers['content-type']='application/json';res.writeHead(out.status,out.headers).end(JSON.stringify(body));},
    send:body=>{res.writeHead(out.status,out.headers).end(body);}};
   if(url.pathname==='/api/workspace'){stats.workspaceCalls++;req.method==='GET'?stats.gets++:stats.posts++;const t0=Date.now();await workspace(req,response);(req.method==='GET'?stats.getMs:stats.postMs).push(Date.now()-t0);}
   else{stats.tokenCalls++;await realtimeToken(req,response);}
   return;
  }
  const file=join(dist,url.pathname==='/'?page:url.pathname);
  if(!file.startsWith(dist)||!existsSync(file)){res.writeHead(404).end();return;}
  res.writeHead(200,{'content-type':types[extname(file)]||'application/octet-stream'});createReadStream(file).pipe(res);
 });
 await new Promise(done=>server.listen(0,'127.0.0.1',done));
 return {origin:'http://127.0.0.1:'+server.address().port,flags,stats,
  // The __Host- cookie needs HTTPS, which Vercel provides; locally the header is attached to API calls instead.
  cookieHeader:()=>{process.env.__TEST_COOKIE='__Host-caroline_access='+sessionToken(process.env);return process.env.__TEST_COOKIE;},
  close:()=>new Promise(done=>{server.closeAllConnections?.();server.close(done);})};
}
