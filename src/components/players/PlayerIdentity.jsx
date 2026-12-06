import {PlayerAvatar} from './PlayerAvatar.jsx';
import {verifiedMembershipTime} from '../../services/rosterViewService.js';

export function PlayerIdentityName({player,name,as:Tag='strong',...props}) {
  return <Tag {...props}>{name||player.username||player.alias||'Unknown player'}</Tag>;
}

export function PlayerIdentityAvatar({player,variant='standard'}) {
  return <span aria-hidden="true" style={{flexShrink:0}}><PlayerAvatar player={player}
    size={variant==='battle'?34:variant==='compact'?38:40}/></span>;
}

export function PlayerIdentity({player,variant='compact',name,children}) {
  const alliance=player.allianceTag || (verifiedMembershipTime(player)?'No Alliance':'Alliance unknown');
  return <span className="player-identity">
    <PlayerIdentityAvatar player={player} variant={variant}/>
    <span className="player-identity-text">
      <PlayerIdentityName player={player} name={name}/>
      <small>{alliance}{player.allianceTag&&/^R[1-5]$/.test(player.allianceRank||'')?' · '+player.allianceRank:''}
        {' · '}{player.fid?'ID '+player.fid:'ID not recorded'}</small>
      {children}
    </span>
  </span>;
}
