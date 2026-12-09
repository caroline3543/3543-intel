// Minimal in-memory revision store for the workspace Edge HTTP contract.
export const workspaceFixture={revision:0,data:null};

export function createClient(){
 return {
  from(table){
   if(table!=='caroline_workspaces')throw Error('Unexpected fixture table');
   return {select:()=>({eq:()=>({single:async()=>({
    data:{...structuredClone(workspaceFixture),updated_at:'2026-12-06T00:00:00Z'},error:null
   })})})};
  },
  rpc(name,input){
   if(name!=='caroline_workspace_commit')throw Error('Unexpected fixture operation');
   if(input.expected_revision!==workspaceFixture.revision)
    return {data:{conflict:true,...structuredClone(workspaceFixture)},error:null};
   workspaceFixture.data=structuredClone(input.new_data);
   workspaceFixture.revision++;
   return {data:structuredClone(workspaceFixture),error:null};
  }
 };
}
