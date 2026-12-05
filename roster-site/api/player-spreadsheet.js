import {leadershipAppsScriptConfig} from '../server/leadershipAppsScript.js';
import {accessContext,respond,sameOrigin} from '../server/access.js';
import {authorizedSheetCron,readLeadershipChanges,spreadsheetConfig,spreadsheetStatus,syncSpreadsheet} from '../server/playerSpreadsheet.js';
import {failureKind,systemMessage} from '../shared/systemMessages.js';

export default async function handler(req,res){
  const cron=req.method==='GET'&&req.query?.scheduled==='1'&&authorizedSheetCron(req);
  const access=cron?{actor:'scheduled-spreadsheet-sync'}:accessContext(req);
  if(!access)return respond(res,401,{error:systemMessage('expired').description});
  if(!cron&&access.role!=='leader')return respond(res,403,{error:systemMessage('denied').description});
  if(!['GET','POST'].includes(req.method))return respond(res,405,{error:systemMessage('unknown').description});
  if(req.method==='POST'&&!sameOrigin(req))return respond(res,403,{error:systemMessage('denied').description});
  const config=spreadsheetConfig();
  const fallback=req.query?.fallback==='1';
  try{
    if(cron&&!config?.writesEnabled)return respond(res,200,{enabled:false});
    if(req.method==='GET'&&req.query?.leadership==='1'){
      const appsScript=leadershipAppsScriptConfig();
      if(!appsScript&&(!config?.email||!config.privateKey))return respond(res,503,{error:'Google Sheets credentials are missing.'});
      return respond(res,200,await readLeadershipChanges(config,appsScript));
    }
    if(req.method==='GET'&&!cron)return respond(res,200,await spreadsheetStatus(config,{fallback}));
    if(!config)return respond(res,503,{error:systemMessage('sheet').description});
    return respond(res,200,await syncSpreadsheet(config,access.actor));
  }catch(error){
    if(error.status===422)return respond(res,422,{error:error.message});
    console.warn('player_spreadsheet_operation_failed',{status:error.status||null,operation:cron?'scheduled':req.method});
    // An upstream 401/403 is a connection problem, independent of the local leader session.
    const status=error.status===402?402:error.status===429?429:error.status===409?409:error.status===423?423:502;
    return respond(res,status,{...(status===402&&{code:'storage_restricted'}),
      error:status===423?'Spreadsheet sync is already running. Check again in a moment.':systemMessage(failureKind({status},'sheet')).description});
  }
}
