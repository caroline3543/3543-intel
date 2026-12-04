import {PRESENCE_TTL_SECONDS,visiblePresence} from './organiserPresence.js';
// A single atomic operation removes expired entries, updates presence and returns a bounded snapshot.
export const PRESENCE_SCRIPT=`
local key=KEYS[1]
local now=tonumber(ARGV[1])
local actor=ARGV[2]
local record=ARGV[3]
local ttl=tonumber(ARGV[4])
local budget=KEYS[2]
local count=tonumber(redis.call('GET',budget) or '0')
if count>=tonumber(ARGV[5]) then return redis.error_reply('Presence daily allowance reached') end
-- Reserve worst-case command cost before pruning or writing, and commit the charge
-- immediately -- even a call this reservation ultimately rejects has already spent
-- EVAL+GET+HGETALL, so a retrying client must not get those for free.
local entries=redis.call('HGETALL',key)
local cost=10+#entries/2
redis.call('INCRBY',budget,cost)
if count==0 then redis.call('EXPIRE',budget,172800) end
if count+cost>tonumber(ARGV[5]) then return redis.error_reply('Presence daily allowance reached') end
for i=1,#entries,2 do
 local ok,value=pcall(cjson.decode,entries[i+1])
 if not ok or not value.expiresAt or value.expiresAt<=now then redis.call('HDEL',key,entries[i]) end
end
if redis.call('HEXISTS',key,actor)==1 or redis.call('HLEN',key)<100 then
 redis.call('HSET',key,actor,record)
else
 return redis.error_reply('Presence capacity reached')
end
redis.call('EXPIRE',key,ttl)
return redis.call('HVALS',key)
`;
export async function exchangePresence(evalScript,record,now=Date.now()){
 const key='3573:presence:v1:'+record.kind;
 const day=new Date(now).toISOString().slice(0,10);
 const values=await evalScript(PRESENCE_SCRIPT,[key,'3573:presence:daily:'+day],[String(now),record.actor,JSON.stringify(record),String(PRESENCE_TTL_SECONDS),'3000']);
 if(!Array.isArray(values))throw Error('Live activity unavailable.');
 const records=values.flatMap(value=>{try{return [JSON.parse(value)];}catch{return [];}});
 return visiblePresence(records,record.actor,record.kind,now);
}
