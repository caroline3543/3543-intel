import {RealtimeClient} from '@supabase/realtime-js';
// Thin adapter over the official client: one socket, one private receive-only channel.
export function openRealtimeChannel({url,anonKey,topic,getToken,onRevision,onStatus}){
 const client=new RealtimeClient(url.replace(/^http/,'ws').replace(/\/$/,'')+'/realtime/v1',{
  params:{apikey:anonKey},accessToken:getToken,
  reconnectAfterMs:tries=>[1000,2000,5000,10000,30000][Math.min(tries-1,4)],
 });
 const channel=client.channel(topic,{config:{private:true,broadcast:{self:false,ack:false}}});
 channel.on('broadcast',{event:'revision'},message=>onRevision(message?.payload?.revision));
 void client.setAuth().then(()=>channel.subscribe((status)=>onStatus(status)),()=>onStatus('CHANNEL_ERROR'));
 return {close(){void channel.unsubscribe();void client.disconnect();}};
}
