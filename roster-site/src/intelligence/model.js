import {SCHEMA,VERSION} from './core.js';
// Store layout. Intelligence data about OTHER states lives only here. It is never
// written into the shared workspace (data.players, events, polls, rosters), so it
// cannot leak into own-state eligibility, attendance or any operational count.
export const STORE_KEY='caroline3573_intelligence_v1';
export function emptyStore(){
 return {
  schema:SCHEMA,version:VERSION,
  states:{},          // stateId -> {addedAt, updatedAt}
  alliances:{},       // allianceKey -> record (see directory.js)
  players:{},         // fid -> {fid, watch, manual, updatedAt, latest}
  observations:{},    // fid -> append-only observation[] (ascending observedAt)
  boards:{},          // `${state}:${board}` -> latest ranking-board capture meta
  rosters:{},         // allianceKey -> latest roster capture meta + fids
  snapshots:{},       // id -> immutable {content, integrity}
  snapshotMeta:{},    // id -> mutable {name, collectionId, archivedAt, updatedAt}
  collections:{},     // id -> {id,name,event,createdAt,archivedAt,updatedAt}
  confirmations:{},   // id -> manual confirmation with provenance
  conflicts:[],       // merge conflicts surfaced to the user, never auto-resolved
  revision:0,
 };
}
export function normalizeStore(input){
 const base=emptyStore();
 if(!input||typeof input!=='object'||input.schema!==SCHEMA)return base;
 if(!Number.isInteger(input.version)||input.version>VERSION)throw new Error('This intelligence data was saved by a newer version of the app. Update before opening it.');
 const out={...base};
 for(const key of Object.keys(base)){
  if(input[key]===undefined)continue;
  if(Array.isArray(base[key])===Array.isArray(input[key])&&typeof base[key]===typeof input[key])out[key]=input[key];
 }
 return out;
}
