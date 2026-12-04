import {PRESENCE_TTL_SECONDS,visiblePresence} from './organiserPresence.js';
// A single atomic operation removes expired entries, updates presence and returns a bounded snapshot.
export const PRESENCE_SCRIPT=`
local key=KEYS[1]
local now=tonumber(ARGV[1])
local actor=ARGV[2]
local record=ARGV[3]
local ttl=tonumber(ARGV[4])
local entries=redis.call('HGETALL',key)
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
 const values=await evalScript(PRESENCE_SCRIPT,[key],[String(now),record.actor,JSON.stringify(record),String(PRESENCE_TTL_SECONDS)]);
 if(!Array.isArray(values))throw Error('Live activity unavailable.');
 const records=values.flatMap(value=>{try{return [JSON.parse(value)];}catch{return [];}});
 return visiblePresence(records,record.actor,record.kind,now);
}
