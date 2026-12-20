-- Live updates: let Supabase Realtime stream row changes for these tables to the server (/api/live bridges them to
-- signed-in browsers). The browser never talks to Realtime directly, so RLS stays "no policies = service role only".
do $$
declare t text;
begin
  foreach t in array array['orders','order_events','sync_runs','system_logs'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

-- Full row on UPDATE/DELETE events (so the stream can report the id of what changed).
alter table orders replica identity full;
alter table order_events replica identity full;
alter table sync_runs replica identity full;
alter table system_logs replica identity full;
