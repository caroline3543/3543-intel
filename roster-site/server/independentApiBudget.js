import {verifiedProviderUsage} from '../../src/services/verifiedPlayerLocation.js';

// Atomic reservation shared by every Vercel instance. Never reset counters on
// transport failure. Provider observations are a lower bound, not a refund.
const RESERVE = `
local site=tonumber(redis.call('GET',KEYS[1]) or '0')
local day=math.max(tonumber(redis.call('GET',KEYS[2]) or '0'),tonumber(ARGV[1]))
local minute=math.max(tonumber(redis.call('GET',KEYS[3]) or '0'),tonumber(ARGV[2]))
if site>=300 or day>=4500 or minute>=50 then return 0 end
redis.call('SET',KEYS[1],site+1,'EX',172800)
redis.call('SET',KEYS[2],day+1,'EX',172800)
redis.call('SET',KEYS[3],minute+1,'EX',180)
return 1
`;
export async function reserveIndependentCredit({usage,env=process.env,fetcher=fetch,now=Date.now()}){
  const {used,minuteUsed}=verifiedProviderUsage(usage);
  const url=new URL(env.KV_REST_API_URL||'');
  if(url.protocol!=='https:'||!url.hostname.endsWith('.upstash.io')||url.username||url.password||url.search||url.hash||url.pathname!=='/'||!env.KV_REST_API_TOKEN)throw Error('API protection unavailable');
  const day=Math.floor(now/86400000),minute=Math.floor(now/60000);
  const response=await fetcher(url.origin,{method:'POST',redirect:'error',signal:AbortSignal.timeout(5000),headers:{Authorization:'Bearer '+env.KV_REST_API_TOKEN,'Content-Type':'application/json'},body:JSON.stringify(['EVAL',RESERVE,3,'3573:site:'+day,'3573:provider:day:'+day,'3573:provider:minute:'+minute,used,minuteUsed])});
  if(!response.ok)throw Error('API protection unavailable');
  const payload=await response.json();
  if(payload.error||![0,1].includes(payload.result))throw Error('API protection unavailable');
  return payload.result===1;
}
