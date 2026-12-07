#!/usr/bin/env bash
# Rehearse a backup and restore using only synthetic data in two disposable local clusters.
set -euo pipefail
umask 077

case "${1:-}" in
  "") test "$#" -eq 0 ;;
  --edge) test "$#" -eq 1 ;;
  *) echo "Usage: $0 [--edge]" >&2; exit 2 ;;
esac

repo="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
bindir="${PG_BINDIR:-$(pg_config --bindir)}"
for binary in postgres initdb pg_ctl psql pg_dump pg_restore; do
  test -x "$bindir/$binary" || { echo "Missing PostgreSQL binary: $binary" >&2; exit 1; }
done

scratch="$(mktemp -d /tmp/caroline3573-recovery.XXXXXXXX)"
cluster=""
cleanup() {
  if [[ -n "$cluster" ]]; then
    "$bindir/pg_ctl" -D "$scratch/$cluster" -m fast -w stop >/dev/null || return
  fi
  rm -rf -- "$scratch"
}
trap cleanup EXIT

# Prevent an inherited libpq setting from choosing a different server or role.
unset PGHOST PGHOSTADDR PGPORT PGDATABASE PGUSER PGSERVICE PGSERVICEFILE PGOPTIONS PGPASSWORD PGPASSFILE
db="3573_recovery_fixture"
port=55437
host=127.0.0.1
openssl rand -hex 32 > "$scratch/password"
printf '%s:%s:*:postgres:%s\n' "$host" "$port" "$(cat "$scratch/password")" > "$scratch/pgpass"
export PGPASSFILE="$scratch/pgpass"
export PGREQUIREAUTH=scram-sha-256

open_cluster() {
  local next="$1"
  "$bindir/initdb" -D "$scratch/$next" --auth-local=reject --auth-host=scram-sha-256 --pwfile="$scratch/password" \
    --username=postgres --no-locale --encoding=UTF8 >/dev/null
  if ! "$bindir/pg_ctl" -D "$scratch/$next" -l "$scratch/$next.log" \
    -o "-h $host -k '' -p $port" -w start >/dev/null; then
    cat "$scratch/$next.log" >&2
    return 1
  fi
  cluster="$next"
  psql_db postgres >/dev/null <<'SQL'
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create database "3573_recovery_fixture";
SQL
}

close_cluster() {
  "$bindir/pg_ctl" -D "$scratch/$cluster" -m fast -w stop >/dev/null
  cluster=""
}

psql_db() {
  local database="$1"
  shift
  "$bindir/psql" -X -q -v ON_ERROR_STOP=1 -h "$host" \
    -p "$port" -U postgres -d "$database" "$@"
}

workspace_digest() {
  psql_db "$db" -At <<'SQL'
select 'workspace|' || id || '|' || revision || '|' || md5(data::text)
  from public.caroline_workspaces order by id;
select 'history|' || workspace_id || '|' || revision || '|' || coalesce(md5(data::text), 'empty')
  from public.caroline_workspace_revisions order by workspace_id, revision;
SQL
}

open_cluster source
psql_db "$db" -f "$repo/supabase/schema/caroline_shared_workspace.sql"
psql_db "$db" -f "$repo/supabase/migrations/20261130000000_attendance_workspace_patch.sql"
psql_db "$db" >/dev/null <<'SQL'
set role service_role;
select public.caroline_workspace_commit(0, '{
 "settings":{"stateId":"3573"}, "players":[{"id":"fixture-player","username":"Synthetic Player"}],
 "events":[], "foundry":{"eventPlans":{"fixture-slot":{"occurrenceId":"fixture-battle"}}}
}'::jsonb, 'synthetic-organiser');
select public.caroline_workspace_commit(1, '{
 "settings":{"stateId":"3573"},
 "players":[{"id":"fixture-player","username":"Synthetic Player",
 "plannerAttendance":{"fixture-battle":{"result":"attended"}}}],
 "events":[], "foundry":{"eventPlans":{"fixture-slot":{"occurrenceId":"fixture-battle","teams":{"fixture-player":"Blue"}}}}
}'::jsonb, 'synthetic-organiser');
SQL
workspace_digest > "$scratch/expected"
test "$(wc -l < "$scratch/expected")" -eq 3
"$bindir/pg_dump" -h "$host" -p "$port" -U postgres -d "$db" \
  --format=custom --file="$scratch/workspace.dump"
sha256sum "$scratch/workspace.dump" > "$scratch/archive.sha256"
close_cluster

started="$(date +%s%N)"
open_cluster restored
sha256sum --check --status "$scratch/archive.sha256"
"$bindir/pg_restore" -h "$host" -p "$port" -U postgres \
  --dbname="$db" --exit-on-error --single-transaction "$scratch/workspace.dump"
workspace_digest > "$scratch/actual"
diff -u "$scratch/expected" "$scratch/actual"
psql_db "$db" <<'SQL'
do $$
begin
  if exists (select 1 from pg_class where oid in ('public.caroline_workspaces'::regclass,
    'public.caroline_workspace_revisions'::regclass) and not relrowsecurity) then
    raise exception 'Workspace RLS was not restored';
  end if;
  if exists (
    select 1 from unnest(array['anon', 'authenticated']) role_name
    where has_table_privilege(role_name, 'public.caroline_workspaces', 'select')
       or has_table_privilege(role_name, 'public.caroline_workspace_revisions', 'select')
       or has_function_privilege(role_name, 'public.caroline_workspace_commit(bigint,jsonb,text)', 'execute')
  ) then
    raise exception 'Workspace grants widened during restore';
  end if;
end $$;
set role service_role;
do $$
begin
  if (select revision from public.caroline_workspaces where id='3573-leaders') is distinct from 2
     or public.caroline_workspace_commit(1, '{"settings":{"stateId":"3573"}}', 'stale-fixture')->>'conflict'
        is distinct from 'true' then
    raise exception 'Restored service role could not read or reject a stale write';
  end if;
end $$;
SQL
psql_db "$db" -f "$repo/tests/3573_attendance_patch_postgres.sql"
psql_db "$db" -At <<'SQL'
select 'Restored RPC definition: ' || p.proname || ' ' || md5(pg_get_functiondef(p.oid))
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public' and p.proname in ('caroline_workspace_commit',
    'caroline_3573_attendance_commit', 'caroline_3573_attendance_snapshot')
  order by p.proname;
SQL
finished="$(date +%s%N)"
printf 'PASS: %s\n' "$("$bindir/postgres" --version)"
printf 'PASS: restored workspace revision, two history rows, grants, stale-write protection and attendance contract\n'
printf 'Restore and verification: %s ms (including clean target initialisation)\n' "$(( (finished-started)/1000000 ))"

if [[ "${1:-}" == --edge ]]; then
  cd "$repo"
  CAROLINE_EDGE_FIXTURE_PSQL="$bindir/psql" deno test --no-check \
    --allow-env=CAROLINE3573_SITE_KEY_HASH,SUPABASE_URL,SUPABASE_SERVICE_ROLE_KEY,CAROLINE_EDGE_FIXTURE_PSQL,PGPASSFILE \
    --allow-run="$bindir/psql" --import-map=tests/3573-edge-organiser-imports.json \
    tests/3573-edge-organiser-runtime.mjs -- --postgres
fi
