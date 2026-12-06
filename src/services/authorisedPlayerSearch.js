import {playerNameFields} from './playerNames.js';
import {normalizeName} from '../utils/normalize.js';

export function searchPlayers(players, input, limit=12) {
  const query=normalizeName(input);
  if(!query)return [];
  const numeric=/^\d+$/.test(query);
  return players.flatMap(player=>{
    const fid=String(player.fid??'');
    if(fid===query)return [{player,rank:0}];
    if(numeric)return [];
    const names=playerNameFields(player).map(normalizeName);
    const rank=names[0]===query?1:names.includes(query)?2:
      names.some(name=>name.startsWith(query))?3:names.some(name=>name.includes(query))?4:null;
    return rank===null?[]:[{player,rank}];
  }).sort((a,b)=>a.rank-b.rank||String(a.player.username??'').localeCompare(String(b.player.username??''))||
    String(a.player.id).localeCompare(String(b.player.id))).slice(0,limit).map(match=>match.player);
}
