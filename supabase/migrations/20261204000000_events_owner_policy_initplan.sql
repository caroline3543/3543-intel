begin;

-- Supabase performance advisor (auth_rls_initplan): the "Owner event access"
-- policy on public.events calls auth.uid() directly, so Postgres
-- re-evaluates it once per row scanned instead of once per query. Wrapping it
-- in a scalar subquery lets the planner treat it as an initplan (evaluated
-- once per query), which is the standard fix for this lint and does not
-- change the policy's result for any row -- (select auth.uid()) = x is
-- equivalent to auth.uid() = x for all x, since auth.uid() takes no per-row
-- input. Verified equivalent for sample values via execute_sql before this
-- migration was written.
-- See: https://supabase.com/docs/guides/database/postgres/row-level-security#call-functions-with-select
alter policy "Owner event access" on public.events
  using ((select auth.uid()) = 'f560b117-a3db-4692-b0bf-fd372044130c'::uuid)
  with check ((select auth.uid()) = 'f560b117-a3db-4692-b0bf-fd372044130c'::uuid);

commit;
