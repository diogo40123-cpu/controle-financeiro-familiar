-- =====================================================================
-- ETAPA 5 — Cenários de projeção salvos pela família.
-- =====================================================================
create table public.projections (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references public.households(id) on delete cascade,
  name          text not null check (length(trim(name)) between 1 and 60),
  params        jsonb not null check (jsonb_typeof(params) = 'object'),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  created_by    uuid,
  updated_by    uuid
);
create trigger projections_stamp before insert or update on public.projections for each row execute function app.stamp();
create trigger projections_audit after insert or update or delete on public.projections for each row execute function app.audit();
alter table public.projections enable row level security;
create policy projections_all on public.projections for all to authenticated
  using (household_id = app.my_household_id()) with check (household_id = app.my_household_id());
revoke all on public.projections from anon;
