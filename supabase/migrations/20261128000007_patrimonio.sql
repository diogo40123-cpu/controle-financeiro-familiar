-- =====================================================================
-- Registro mensal do patrimônio investido (para o gráfico de evolução).
-- O app grava o valor do mês atual sempre que a carteira é aberta.
-- =====================================================================
create table public.patrimony_snapshots (
  household_id    uuid not null references public.households(id) on delete cascade,
  ref_month       date not null check (extract(day from ref_month) = 1),
  invested_cents  bigint not null check (invested_cents >= 0),
  value_cents     bigint not null check (value_cents >= 0),
  updated_at      timestamptz not null default now(),
  primary key (household_id, ref_month)
);
alter table public.patrimony_snapshots enable row level security;
create policy snapshots_all on public.patrimony_snapshots for all to authenticated
  using (household_id = app.my_household_id()) with check (household_id = app.my_household_id());
revoke all on public.patrimony_snapshots from anon;

-- Grava o total da família (inclui ativos ocultos, só como soma), calculado no banco.
create function public.save_patrimony_snapshot(p_invested bigint, p_value bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare hh uuid := app.my_household_id(); o record;
begin
  if hh is null then return; end if;
  select * into o from public.hidden_patrimony();
  insert into public.patrimony_snapshots (household_id, ref_month, invested_cents, value_cents)
  values (hh, date_trunc('month', current_date)::date, greatest(p_invested, 0) + o.invested_cents, greatest(p_value, 0) + o.current_cents)
  on conflict (household_id, ref_month) do update
    set invested_cents = excluded.invested_cents, value_cents = excluded.value_cents, updated_at = now();
end $$;
revoke execute on function public.save_patrimony_snapshot(bigint, bigint) from public, anon;
grant execute on function public.save_patrimony_snapshot(bigint, bigint) to authenticated;
