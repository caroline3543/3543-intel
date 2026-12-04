// Runtime-neutral shared account guard. All callers must use the same Redis
// instance and namespace before independent retrieval can be enabled.
const SCRIPT=`
local d=tonumber(redis.call('GET',KEYS[1]) or '0')
local m=tonumber(redis.call('GET',KEYS[2]) or '0')
local n=tonumber(ARGV[1])
if d+n>4000 or m+n>50 then return 0 end
redis.call('SET',KEYS[1],d+n,'EX',172800)
redis.call('SET',KEYS[2],m+n,'EX',180)
return 1
`;
export async function reserveSharedProviderCredits({env,credits,fetcher=fetch,now=Date.now()}){
 if(!Number.isSafeInteger(credits)||credits<1||credits>50)throw Error('Invalid credit count');
 const url=new URL(env.KV_REST_API_URL||'');
 if(url.protocol!=='https:'||!url.hostname.endsWith('.upstash.io')||url.username||url.password||url.search||url.hash||url.pathname!=='/'||!env.KV_REST_API_TOKEN)throw Error('Shared API protection unavailable');
 const response=await fetcher(url.origin,{method:'POST',redirect:'error',signal:AbortSignal.timeout(5000),headers:{Authorization:'Bearer '+env.KV_REST_API_TOKEN,'Content-Type':'application/json'},body:JSON.stringify(['EVAL',SCRIPT,2,'3573:account:day:'+Math.floor(now/86400000),'3573:account:minute:'+Math.floor(now/60000),credits])});
 if(!response.ok)throw Error('Shared API protection unavailable');
 const payload=await response.json();
 if(payload.error||![0,1].includes(payload.result))throw Error('Shared API protection unavailable');
 return payload.result===1;
}
