// Connect only to the disposable, password-protected cluster created by the rehearsal.
async function query(sql, variables = {}) {
  const command = new Deno.Command(Deno.env.get('CAROLINE_EDGE_FIXTURE_PSQL'), {
    args: ['-X', '-qAt', '-w', '-h', '127.0.0.1', '-p', '55437', '-U', 'postgres',
      '-d', '3573_recovery_fixture', '-v', 'ON_ERROR_STOP=1',
      ...Object.entries(variables).flatMap(([key, value]) => ['-v', `${key}=${value}`])],
    clearEnv: true,
    env: { PGPASSFILE: Deno.env.get('PGPASSFILE'), PGREQUIREAUTH: 'scram-sha-256' },
    stdin: 'piped', stdout: 'piped', stderr: 'piped',
  });
  const process = command.spawn();
  const input = process.stdin.getWriter();
  const output = process.output();
  await input.write(new TextEncoder().encode(sql));
  await input.close();
  const result = await output;
  const decoder = new TextDecoder();
  if (!result.success) throw new Error(decoder.decode(result.stderr));
  const rows = decoder.decode(result.stdout).trim();
  return rows ? JSON.parse(rows) : null;
}

export const postgresDatabase = {
  seed(data, revision) {
    return query(`update public.caroline_workspaces
      set data = :'payload'::jsonb, revision = :'revision'::bigint
      where id = '3573-leaders';`, { payload: JSON.stringify(data), revision });
  },
  read() {
    return query(`set role service_role;
      select row_to_json(workspace) from (
        select data, revision, updated_at from public.caroline_workspaces where id = '3573-leaders'
      ) workspace;`);
  },
  commit({ expected_revision, new_data, writer }) {
    return query(`set role service_role;
      select public.caroline_workspace_commit(:'revision'::bigint, :'payload'::jsonb, :'writer');`,
      { revision: expected_revision, payload: JSON.stringify(new_data), writer });
  },
  historySince(revision) {
    return query(`set role service_role;
      select json_agg(revision order by revision) from public.caroline_workspace_revisions
      where workspace_id = '3573-leaders' and revision > :'revision'::bigint;`, { revision });
  },
};
