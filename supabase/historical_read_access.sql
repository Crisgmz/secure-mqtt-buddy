-- Permite que este frontend lea historico desde Supabase REST usando
-- la publishable/anon key configurada en VITE_SUPABASE_ANON_KEY.
--
-- Ejecuta este script en el SQL Editor del proyecto correcto.
-- Si prefieres no exponer historico al rol anon, mueve estas lecturas a un backend
-- autenticado y no uses estas policies abiertas.

grant usage on schema public to anon;

grant select on table public.telemetry_raw to anon;
grant select on table public.sessions to anon;
grant select on table public.events to anon;
grant select on table public.emergency_alerts to anon;
grant select on table public.metrics_summary to anon;

alter table public.telemetry_raw enable row level security;
alter table public.sessions enable row level security;
alter table public.events enable row level security;
alter table public.emergency_alerts enable row level security;
alter table public.metrics_summary enable row level security;

drop policy if exists "anon can read telemetry_raw" on public.telemetry_raw;
create policy "anon can read telemetry_raw"
on public.telemetry_raw
for select
to anon
using (true);

drop policy if exists "anon can read sessions" on public.sessions;
create policy "anon can read sessions"
on public.sessions
for select
to anon
using (true);

drop policy if exists "anon can read events" on public.events;
create policy "anon can read events"
on public.events
for select
to anon
using (true);

drop policy if exists "anon can read emergency_alerts" on public.emergency_alerts;
create policy "anon can read emergency_alerts"
on public.emergency_alerts
for select
to anon
using (true);

drop policy if exists "anon can read metrics_summary" on public.metrics_summary;
create policy "anon can read metrics_summary"
on public.metrics_summary
for select
to anon
using (true);
