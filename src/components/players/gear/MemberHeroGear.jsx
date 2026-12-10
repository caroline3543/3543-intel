import {HeroGearView} from './HeroGearView.jsx';
import {usePlayerDetails} from '../../../hooks/usePlayerDetails.js';
import {activeStateId} from '../../../services/stateWorkspaceService.js';
// Members Hero gear subview: reuses the stored providerDetails and the existing player_details refresh.
export function MemberHeroGear({player,onSave,onBack}){
 const stateId=activeStateId(),{busy,message,error,refresh}=usePlayerDetails(player,onSave,stateId);
 const details=player.providerDetails&&String(player.providerDetails.stateId)===stateId?player.providerDetails:null;
 const heroes=details?.heroes?.items||[];
 const status=error?{kind:'bad',text:'Unable to refresh: '+error+' Showing saved data.'}
  :message?{kind:'ok',text:'Successfully updated.'}
  :details?.heroes&&!heroes.length?{kind:'info',text:'No equipment information available.'}:null;
 return <HeroGearView heroes={heroes} identity={{name:player.username||player.alias||'Unknown',alliance:player.allianceTag||'',state:stateId}}
  observedAt={details?.cachedAt||null} retrievedAt={details?.heroes?.retrievedAt||null} status={status} busy={busy}
  onRefresh={onSave?refresh:null} onBack={onBack} backLabel="Back to player profile"/>;
}
export function HeroGearRow({subtitle,onOpen,label='Hero gear'}){
 return <button type="button" className="hg-row-btn" onClick={onOpen} data-testid="hero-gear-row" aria-label={label+'. '+subtitle}>
  <span className="hg-row-ico" aria-hidden="true">⚙</span><span className="hg-row-txt"><b>{label}</b><small>{subtitle}</small></span><span aria-hidden="true">›</span>
 </button>;
}
export const gearSubtitle=(count,observedAt)=>count?count+' Arena defence hero'+(count===1?'':'es')+(observedAt?' · observed '+new Date(observedAt).toLocaleDateString():''):'Not retrieved yet';
