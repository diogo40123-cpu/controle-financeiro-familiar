-- =====================================================================
-- ETAPA 7 — Primeiro acesso guiado, restauração de backup e backup
-- automático diário.
-- =====================================================================

-- Primeiro acesso guiado
alter table public.user_settings add column onboarded boolean not null default false;

-- ---------------------------------------------------------------------
-- Restauração de backup (arquivo JSON baixado pelo app).
-- SECURITY INVOKER: roda com as permissões de quem chama, então a RLS vale:
-- só apaga e recria o que a pessoa pode ver (nunca os dados ocultos do cônjuge).
-- Tudo numa transação: se algo falhar, nada muda.
-- ---------------------------------------------------------------------
-- Lista do arquivo (aceita ausente ou null como lista vazia)
create function app.arr(p jsonb, k text) returns jsonb
language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(p -> k) = 'array' then p -> k else '[]'::jsonb end
$$;

create function public.restore_backup(p jsonb) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  hh uuid := app.my_household_id();
  n int;
  resumo jsonb := '{}';
  f record;
begin
  if hh is null then raise exception 'Usuário sem família.'; end if;
  if coalesce(p ->> 'formato', '') <> 'financas-familia-backup' then
    raise exception 'Arquivo não é um backup deste app.';
  end if;

  -- 1) apaga os dados visíveis (ordem respeita as dependências)
  delete from public.investment_transactions where household_id = hh;
  delete from public.goals where household_id = hh;
  delete from public.assets where household_id = hh;
  delete from public.projections where household_id = hh;
  delete from public.budgets where household_id = hh;
  delete from public.transactions where household_id = hh;
  delete from public.recurring_rules where household_id = hh;
  delete from public.vehicle_reminders where household_id = hh;
  delete from public.market_rates where household_id = hh;
  -- cartões e veículos NÃO são apagados: podem ter lançamentos ocultos do cônjuge.
  -- São atualizados/inseridos pelo id logo abaixo.

  -- 2) categorias: atualiza/insere pelo id (mães antes das filhas)
  insert into public.categories
    select (jsonb_populate_record(null::public.categories, x || jsonb_build_object('household_id', hh))).*
    from jsonb_array_elements(app.arr(p, 'categories')) x
    order by (x ->> 'parent_id') is not null
  on conflict (id) do update set
    parent_id = excluded.parent_id, module = excluded.module, kind = excluded.kind, name = excluded.name,
    icon = excluded.icon, color = excluded.color, budget_group = excluded.budget_group,
    sort_order = excluded.sort_order, archived = excluded.archived
  where public.categories.household_id = hh;

  -- 3) dependentes (Titular e Cônjuge não são alterados)
  insert into public.members
    select (jsonb_populate_record(null::public.members, x || jsonb_build_object('household_id', hh, 'user_id', null))).*
    from jsonb_array_elements(app.arr(p, 'members')) x
    where x ->> 'role' = 'dependente'
  on conflict (id) do update set display_name = excluded.display_name, birth_date = excluded.birth_date, archived = excluded.archived
  where public.members.household_id = hh;

  insert into public.cards
    select (jsonb_populate_record(null::public.cards, x || jsonb_build_object('household_id', hh))).*
    from jsonb_array_elements(app.arr(p, 'cards')) x
  on conflict (id) do update set owner_member_id = excluded.owner_member_id, name = excluded.name, bank = excluded.bank,
    brand = excluded.brand, last4 = excluded.last4, limit_cents = excluded.limit_cents, closing_day = excluded.closing_day,
    due_day = excluded.due_day, color = excluded.color, archived = excluded.archived
  where public.cards.household_id = hh;

  insert into public.vehicles
    select (jsonb_populate_record(null::public.vehicles, x || jsonb_build_object('household_id', hh))).*
    from jsonb_array_elements(app.arr(p, 'vehicles')) x
  on conflict (id) do update set owner_member_id = excluded.owner_member_id, kind = excluded.kind, model = excluded.model,
    plate = excluded.plate, year = excluded.year, odometer_km = excluded.odometer_km, archived = excluded.archived
  where public.vehicles.household_id = hh;

  -- 4) demais tabelas, na ordem certa
  for f in select * from (values
    (3, 'vehicle_reminders'), (4, 'recurring_rules'), (5, 'transactions'),
    (6, 'budgets'), (7, 'assets'), (8, 'investment_transactions'), (9, 'goals'), (10, 'projections'), (11, 'market_rates')
  ) as t(ordem, tabela) order by ordem loop
    execute format(
      'insert into public.%1$I select (jsonb_populate_record(null::public.%1$I, x || jsonb_build_object(''household_id'', $1%2$s))).* from jsonb_array_elements(app.arr($2, %3$L)) x',
      f.tabela,
      case when f.tabela = 'transactions' then ', ''invoice_id'', null' else '' end,
      f.tabela)
    using hh, p;
    get diagnostics n = row_count;
    resumo := resumo || jsonb_build_object(f.tabela, n);
  end loop;

  -- 5) faturas pagas: o banco recria as faturas; aqui só reaplica o pagamento
  update public.invoices i set paid_on = (x ->> 'paid_on')::date
  from jsonb_array_elements(app.arr(p, 'invoices')) x
  where i.household_id = hh and i.card_id = (x ->> 'card_id')::uuid
    and i.closing_date = (x ->> 'closing_date')::date and x ->> 'paid_on' is not null;

  -- 6) configurações da família
  if p ? 'household_settings' and jsonb_typeof(p -> 'household_settings') = 'object' then
    update public.household_settings s set
      expected_cdi_aa = (p -> 'household_settings' ->> 'expected_cdi_aa')::numeric,
      expected_ipca_aa = (p -> 'household_settings' ->> 'expected_ipca_aa')::numeric,
      expected_return_aa = (p -> 'household_settings' ->> 'expected_return_aa')::numeric,
      budget_rule = coalesce(p -> 'household_settings' -> 'budget_rule', s.budget_rule)
    where s.household_id = hh;
  end if;

  return resumo;
end $$;
revoke execute on function public.restore_backup(jsonb) from public, anon;
grant execute on function public.restore_backup(jsonb) to authenticated;

-- ---------------------------------------------------------------------
-- Backup automático diário (no próprio banco), guardando os últimos 14 dias.
-- Só o administrador lê (contém os dados de todos, inclusive os ocultos):
-- o app não tem acesso a esta tabela. Para baixar: npm run backup:baixar
-- ---------------------------------------------------------------------
create table public.auto_backups (
  id            bigint generated always as identity primary key,
  household_id  uuid not null references public.households(id) on delete cascade,
  created_at    timestamptz not null default now(),
  data          jsonb not null
);
alter table public.auto_backups enable row level security;   -- sem políticas: ninguém do app lê
revoke all on public.auto_backups from anon, authenticated;

create function app.backup_familia(hh uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'formato', 'financas-familia-backup', 'versao', 1, 'gerado_em', now(), 'household_id', hh,
    'categories', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.categories x where x.household_id = hh),
    'members', (select coalesce(jsonb_agg(to_jsonb(x) - 'user_id'), '[]') from public.members x where x.household_id = hh),
    'cards', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.cards x where x.household_id = hh),
    'invoices', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.invoices x where x.household_id = hh),
    'vehicles', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.vehicles x where x.household_id = hh),
    'vehicle_reminders', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.vehicle_reminders x where x.household_id = hh),
    'recurring_rules', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.recurring_rules x where x.household_id = hh),
    'transactions', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.transactions x where x.household_id = hh),
    'budgets', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.budgets x where x.household_id = hh),
    'assets', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.assets x where x.household_id = hh),
    'investment_transactions', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.investment_transactions x where x.household_id = hh),
    'goals', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.goals x where x.household_id = hh),
    'projections', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.projections x where x.household_id = hh),
    'market_rates', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.market_rates x where x.household_id = hh),
    'household_settings', (select to_jsonb(x) - 'brapi_token' from public.household_settings x where x.household_id = hh)
  )
$$;

create function app.backup_diario() returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.auto_backups (household_id, data) select h.id, app.backup_familia(h.id) from public.households h;
  delete from public.auto_backups where created_at < now() - interval '14 days';
end $$;
revoke execute on function app.backup_diario() from public, authenticated;
revoke execute on function app.backup_familia(uuid) from public, authenticated;

-- Agenda (pg_cron) às 03:30 de Brasília (06:30 UTC). Se o pg_cron não estiver
-- disponível, a migração continua e o backup pode ser feito pelo script.
do $$
begin
  create extension if not exists pg_cron;
  perform cron.schedule('backup-diario-familia', '30 6 * * *', 'select app.backup_diario()');
exception when others then
  raise notice 'pg_cron indisponível (%): backup automático não agendado.', sqlerrm;
end $$;
