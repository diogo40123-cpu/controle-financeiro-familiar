-- =====================================================================
-- ETAPA 4 — Investimentos (ativos, aportes, resgates, proventos),
-- índices de mercado, configurações da família e objetivos.
-- Nenhuma taxa fixa: tudo vem do usuário ou das APIs, com data de atualização.
-- =====================================================================

create type public.asset_class as enum (
  'renda_fixa', 'tesouro', 'fundo', 'previdencia', 'acao', 'fii', 'etf', 'bdr',
  'exterior', 'cripto', 'poupanca', 'outro'
);

create table public.assets (
  id                   uuid primary key default gen_random_uuid(),
  household_id         uuid not null references public.households(id) on delete cascade,
  owner_member_id      uuid references public.members(id) on delete restrict,
  asset_class          public.asset_class not null,
  name                 text not null check (length(trim(name)) between 1 and 80),
  ticker               text check (ticker is null or ticker ~ '^[A-Za-z0-9.^-]{1,15}$'),
  broker               text check (broker is null or length(broker) <= 60),
  -- renda fixa / tesouro
  issuer               text check (issuer is null or length(issuer) <= 60),
  index_type           text check (index_type in ('pos_cdi', 'pre', 'ipca', 'selic', 'outro')),
  rate                 numeric(8, 4),
  applied_on           date,
  maturity_on          date,
  liquidity            text check (liquidity in ('diaria', 'vencimento', 'd30', 'outra')),
  fgc                  boolean,
  tax_exempt           boolean,
  pension_type         text check (pension_type in ('pgbl', 'vgbl')),
  currency             text not null default 'BRL' check (currency in ('BRL', 'USD')),
  is_emergency         boolean not null default false,
  -- valor atual: preço por unidade (na moeda do ativo) ou valor total informado
  current_price        numeric(20, 8) check (current_price is null or current_price >= 0),
  current_value_cents  bigint check (current_value_cents is null or current_value_cents >= 0),
  value_updated_at     timestamptz,
  notes                text check (notes is null or length(notes) <= 1000),
  archived             boolean not null default false,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  created_by           uuid,
  updated_by           uuid
);
create index assets_household_idx on public.assets (household_id);

create table public.investment_transactions (
  id               uuid primary key default gen_random_uuid(),
  household_id     uuid not null references public.households(id) on delete cascade,
  asset_id         uuid not null references public.assets(id) on delete cascade,
  -- copiado do ativo pelo banco (para a regra de privacidade)
  owner_member_id  uuid references public.members(id) on delete restrict,
  kind             text not null check (kind in ('aporte', 'resgate', 'provento')),
  occurred_on      date not null,
  ref_month        date not null,
  quantity         numeric(24, 8) check (quantity is null or quantity > 0),
  unit_price       numeric(20, 8) check (unit_price is null or unit_price >= 0),
  amount_cents     bigint not null check (amount_cents > 0),
  fees_cents       bigint not null default 0 check (fees_cents >= 0),
  fx_rate          numeric(12, 6) check (fx_rate is null or fx_rate > 0),
  income_type      text check (income_type in ('dividendo', 'jcp', 'rendimento', 'juros', 'amortizacao', 'outro')),
  notes            text check (notes is null or length(notes) <= 1000),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid,
  updated_by       uuid
);
create index invtx_household_idx on public.investment_transactions (household_id, occurred_on desc);
create index invtx_asset_idx on public.investment_transactions (asset_id);

-- Índices mensais (% no mês para CDI/SELIC/IPCA/IBOV; cotação de fim de mês para USD)
create table public.market_rates (
  household_id  uuid not null references public.households(id) on delete cascade,
  code          text not null check (code in ('CDI', 'SELIC', 'IPCA', 'IBOV', 'USD')),
  ref_month     date not null check (extract(day from ref_month) = 1),
  value         numeric(14, 6) not null,
  source        text not null default 'manual' check (source in ('manual', 'bcb', 'awesomeapi', 'brapi')),
  updated_at    timestamptz not null default now(),
  primary key (household_id, code, ref_month)
);

-- Configurações da família (expectativas usadas em projeções e metas)
create table public.household_settings (
  household_id        uuid primary key references public.households(id) on delete cascade,
  expected_cdi_aa     numeric(7, 3),
  expected_ipca_aa    numeric(7, 3),
  expected_return_aa  numeric(7, 3),
  usd_brl             numeric(12, 6),
  rates_updated_at    timestamptz,
  brapi_token         text check (brapi_token is null or length(brapi_token) <= 100),
  budget_rule         jsonb not null default '{"necessidade": 50, "desejo": 30, "poupanca": 20}',
  updated_at          timestamptz not null default now(),
  updated_by          uuid
);

create table public.goals (
  id                  uuid primary key default gen_random_uuid(),
  household_id        uuid not null references public.households(id) on delete cascade,
  owner_member_id     uuid references public.members(id) on delete restrict,
  name                text not null check (length(trim(name)) between 1 and 60),
  target_cents        bigint not null check (target_cents > 0),
  deadline            date,
  priority            smallint not null default 2 check (priority between 1 and 3),
  expected_rate_aa    numeric(7, 3),
  linked_asset_ids    uuid[] not null default '{}',
  manual_saved_cents  bigint not null default 0 check (manual_saved_cents >= 0),
  icon                text not null default 'target' check (icon ~ '^[a-z0-9-]{1,40}$'),
  color               text not null default '#0d9488' check (color ~ '^#[0-9a-fA-F]{6}$'),
  achieved_on         date,
  archived            boolean not null default false,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  created_by          uuid,
  updated_by          uuid
);

-- ---------------------------------------------------------------------
-- Integridade
-- ---------------------------------------------------------------------
create function app.invtx_fill() returns trigger
language plpgsql security definer set search_path = '' as $$
declare a public.assets;
begin
  select * into a from public.assets where id = new.asset_id;
  if a.id is null or a.household_id <> new.household_id then
    raise exception 'Ativo inválido.';
  end if;
  new.owner_member_id := a.owner_member_id;
  new.ref_month := date_trunc('month', coalesce(new.ref_month, new.occurred_on))::date;
  if new.kind <> 'provento' then new.income_type := null; end if;
  return new;
end $$;

-- Ao mudar o dono do ativo, os movimentos acompanham
create function app.assets_propagate_owner() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.owner_member_id is distinct from old.owner_member_id then
    update public.investment_transactions set owner_member_id = new.owner_member_id where asset_id = new.id;
  end if;
  return new;
end $$;

create function app.goals_check() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (
    select 1 from unnest(new.linked_asset_ids) x(id)
    where not exists (select 1 from public.assets a where a.id = x.id and a.household_id = new.household_id)
  ) then
    raise exception 'Investimento vinculado inválido.';
  end if;
  return new;
end $$;

create trigger assets_stamp before insert or update on public.assets for each row execute function app.stamp();
create trigger assets_owner before insert or update on public.assets for each row execute function app.owner_check();
create trigger assets_propagate after update on public.assets for each row execute function app.assets_propagate_owner();
create trigger assets_audit after insert or update or delete on public.assets for each row execute function app.audit();

create trigger invtx_stamp before insert or update on public.investment_transactions for each row execute function app.stamp();
create trigger invtx_fill before insert or update on public.investment_transactions for each row execute function app.invtx_fill();
create trigger invtx_audit after insert or update or delete on public.investment_transactions for each row execute function app.audit();

create trigger hsettings_stamp before update on public.household_settings for each row execute function app.stamp();
create trigger hsettings_audit after update on public.household_settings for each row execute function app.audit();

create trigger goals_stamp before insert or update on public.goals for each row execute function app.stamp();
create trigger goals_owner before insert or update on public.goals for each row execute function app.owner_check();
create trigger goals_check before insert or update on public.goals for each row execute function app.goals_check();
create trigger goals_audit after insert or update or delete on public.goals for each row execute function app.audit();

-- ---------------------------------------------------------------------
-- RLS (ativos e movimentos seguem a privacidade do dono)
-- ---------------------------------------------------------------------
alter table public.assets                  enable row level security;
alter table public.investment_transactions enable row level security;
alter table public.market_rates            enable row level security;
alter table public.household_settings      enable row level security;
alter table public.goals                   enable row level security;

create policy assets_select on public.assets for select to authenticated
  using (household_id = app.my_household_id() and app.can_see_owner(owner_member_id));
create policy assets_insert on public.assets for insert to authenticated
  with check (household_id = app.my_household_id() and app.can_see_owner(owner_member_id));
create policy assets_update on public.assets for update to authenticated
  using (household_id = app.my_household_id() and app.can_see_owner(owner_member_id))
  with check (household_id = app.my_household_id() and app.can_see_owner(owner_member_id));
create policy assets_delete on public.assets for delete to authenticated
  using (household_id = app.my_household_id() and app.can_see_owner(owner_member_id));

create policy invtx_select on public.investment_transactions for select to authenticated
  using (household_id = app.my_household_id() and app.can_see_owner(owner_member_id));
create policy invtx_insert on public.investment_transactions for insert to authenticated
  with check (household_id = app.my_household_id() and app.can_see_owner(owner_member_id));
create policy invtx_update on public.investment_transactions for update to authenticated
  using (household_id = app.my_household_id() and app.can_see_owner(owner_member_id))
  with check (household_id = app.my_household_id() and app.can_see_owner(owner_member_id));
create policy invtx_delete on public.investment_transactions for delete to authenticated
  using (household_id = app.my_household_id() and app.can_see_owner(owner_member_id));

create policy rates_all on public.market_rates for all to authenticated
  using (household_id = app.my_household_id()) with check (household_id = app.my_household_id());
create policy hsettings_all on public.household_settings for all to authenticated
  using (household_id = app.my_household_id()) with check (household_id = app.my_household_id());
create policy goals_select on public.goals for select to authenticated
  using (household_id = app.my_household_id() and app.can_see_owner(owner_member_id));
create policy goals_write on public.goals for all to authenticated
  using (household_id = app.my_household_id() and app.can_see_owner(owner_member_id))
  with check (household_id = app.my_household_id() and app.can_see_owner(owner_member_id));

revoke all on public.assets, public.investment_transactions, public.market_rates,
  public.household_settings, public.goals from anon;

-- Configurações para as famílias que já existem
insert into public.household_settings (household_id) select id from public.households on conflict do nothing;

-- Novas famílias ganham configurações automaticamente
create function app.households_settings() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.household_settings (household_id) values (new.id) on conflict do nothing;
  return new;
end $$;
create trigger households_settings after insert on public.households for each row execute function app.households_settings();

-- Patrimônio oculto (ativos pessoais escondidos pelo cônjuge): só o total
create function public.hidden_patrimony()
returns table (invested_cents bigint, current_cents bigint, assets int)
language sql stable security definer set search_path = '' as $$
  with a as (
    select x.id, x.current_value_cents from public.assets x
    where x.household_id = app.my_household_id() and not x.archived and not app.can_see_owner(x.owner_member_id)
  ), m as (
    select t.asset_id,
           sum(case when t.kind = 'aporte' then t.amount_cents + t.fees_cents when t.kind = 'resgate' then -t.amount_cents else 0 end) as liq
    from public.investment_transactions t join a on a.id = t.asset_id group by t.asset_id
  )
  select coalesce(sum(greatest(m.liq, 0)), 0)::bigint,
         coalesce(sum(coalesce(a.current_value_cents, greatest(m.liq, 0))), 0)::bigint,
         count(a.id)::int
  from a left join m on m.asset_id = a.id
$$;
revoke execute on function public.hidden_patrimony() from public, anon;
grant execute on function public.hidden_patrimony() to authenticated;

-- Histórico: tabelas sem coluna "id" (ex.: household_settings) usam o id da família
create or replace function app.audit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  o jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  n jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end;
  r jsonb := coalesce(n, o);
  hh uuid;
begin
  if tg_op = 'UPDATE'
     and (o - 'updated_at' - 'updated_by') = (n - 'updated_at' - 'updated_by') then
    return new;
  end if;
  hh := coalesce((r ->> 'household_id')::uuid, case when tg_table_name = 'households' then (r ->> 'id')::uuid end);
  insert into public.audit_log (household_id, table_name, record_id, action, actor_id, old_data, new_data)
  values (hh, tg_table_name, coalesce(r ->> 'id', r ->> 'household_id')::uuid,
          case tg_op when 'INSERT' then 'criou' when 'UPDATE' then 'editou' else 'excluiu' end,
          app.actor(), o, n);
  return coalesce(new, old);
end $$;
