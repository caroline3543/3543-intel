// Replace the Supabase client transport only. The Edge handler runs unchanged.
let workspace = { revision: 0, data: null };
const memoryDatabase = {
  seed(data, revision) {
    workspace = { revision, data: structuredClone(data) };
  },
  read() {
    return { ...structuredClone(workspace), updated_at: '2026-12-06T00:00:00Z' };
  },
  commit({ expected_revision, new_data }) {
    if (expected_revision !== workspace.revision) {
      return { conflict: true, ...structuredClone(workspace) };
    }
    this.seed(new_data, workspace.revision + 1);
    return this.read();
  },
};
export let workspaceDatabase = memoryDatabase;
export function useWorkspaceDatabase(database) {
  workspaceDatabase = database;
}

export function createClient() {
  return {
    from(table) {
      if (table !== 'caroline_workspaces') throw Error('Unexpected fixture table');
      return { select: () => ({ eq: () => ({ single: async () => ({
        data: await workspaceDatabase.read(), error: null,
      }) }) }) };
    },
    async rpc(name, input) {
      if (name !== 'caroline_workspace_commit') throw Error('Unexpected fixture operation');
      return { data: await workspaceDatabase.commit(input), error: null };
    },
  };
}
