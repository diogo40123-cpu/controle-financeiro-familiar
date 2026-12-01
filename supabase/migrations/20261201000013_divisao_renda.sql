-- =====================================================================
-- DIVISÃO DA RENDA (ex.: Liberdade Financeira 30%, Custos Fixos 30%, …)
--  * Divisões (nome, cor, de onde vem o "gasto") são da família.
--  * Percentuais (0 a 100%) por "escopo": Família (NULL) ou cada pessoa.
--  * Cada categoria principal pertence a no máximo uma divisão.
--  * Renda de referência por escopo: a lançada no mês ou um valor fixo.
-- =====================================================================
create table public.income_divisions (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references public.households(id) on delete cascade,
  name          text not null check (length(trim(name)) between 1 and 60),
  color         text not null default '#0d9488' check (color ~ '^#[0-9a-fA-F]{6}$'),
  -- de onde vem o valor "gasto": categorias, aportes em investimentos, ou aportes em ativos de objetivos
  source        text not null default 'categorias' check (source in ('categorias', 'aportes', 'aportes_metas')),
  sort_order    int not null default 0,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  created_by    uuid,
  updated_by    uuid
);
create index income_divisions_household_idx on public.income_divisions (household_id);

create table public.income_division_targets (
  id               uuid primary key default gen_random_uuid(),
  household_id     uuid not null references public.households(id) on delete cascade,
  division_id      uuid not null references public.income_divisions(id) on delete cascade,
  scope_member_id  uuid references public.members(id) on delete cascade,   -- NULL = Família
  percent          numeric(5, 2) not null check (percent >= 0 and percent <= 100),
  updated_at       timestamptz not null default now(),
  updated_by       uuid,
  constraint alvo_unico unique nulls not distinct (division_id, scope_member_id)
);

create table public.income_division_scopes (
  id               uuid primary key default gen_random_uuid(),
  household_id     uuid not null references public.households(id) on delete cascade,
  scope_member_id  uuid references public.members(id) on delete cascade,   -- NULL = Família
  base             text not null default 'lancada' check (base in ('lancada', 'fixa')),
  fixed_cents      bigint check (fixed_cents is null or fixed_cents >= 0),
  updated_at       timestamptz not null default now(),
  updated_by       uuid,
  constraint escopo_unico unique nulls not distinct (household_id, scope_member_id)
);

alter table public.categories
  add column income_division_id uuid references public.income_divisions(id) on delete set null;

-- ---------------------------------------------------------------------
-- Integridade: tudo da mesma família
-- ---------------------------------------------------------------------
create function app.divisao_check() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'income_division_targets' then
    if not exists (select 1 from public.income_divisions d where d.id = new.division_id and d.household_id = new.household_id) then
      raise exception 'Divisão inválida.';
    end if;
  end if;
  if new.scope_member_id is not null and not exists (
    select 1 from public.members m where m.id = new.scope_member_id and m.household_id = new.household_id and m.role <> 'dependente') then
    raise exception 'Pessoa inválida para a divisão da renda.';
  end if;
  return new;
end $$;

create function app.categoria_divisao_check() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.income_division_id is not null and not exists (
    select 1 from public.income_divisions d where d.id = new.income_division_id and d.household_id = new.household_id) then
    raise exception 'Divisão inválida.';
  end if;
  return new;
end $$;

create trigger income_divisions_stamp before insert or update on public.income_divisions for each row execute function app.stamp();
create trigger income_divisions_audit after insert or update or delete on public.income_divisions for each row execute function app.audit();
create trigger income_targets_stamp before insert or update on public.income_division_targets for each row execute function app.stamp();
create trigger income_targets_check before insert or update on public.income_division_targets for each row execute function app.divisao_check();
create trigger income_targets_audit after insert or update or delete on public.income_division_targets for each row execute function app.audit();
create trigger income_scopes_stamp before insert or update on public.income_division_scopes for each row execute function app.stamp();
create trigger income_scopes_check before insert or update on public.income_division_scopes for each row execute function app.divisao_check();
create trigger categories_divisao_check before insert or update of income_division_id on public.categories for each row execute function app.categoria_divisao_check();

alter table public.income_divisions        enable row level security;
alter table public.income_division_targets enable row level security;
alter table public.income_division_scopes  enable row level security;
create policy income_divisions_all on public.income_divisions for all to authenticated
  using (household_id = app.my_household_id()) with check (household_id = app.my_household_id());
create policy income_targets_all on public.income_division_targets for all to authenticated
  using (household_id = app.my_household_id()) with check (household_id = app.my_household_id());
create policy income_scopes_all on public.income_division_scopes for all to authenticated
  using (household_id = app.my_household_id()) with check (household_id = app.my_household_id());
revoke all on public.income_divisions, public.income_division_targets, public.income_division_scopes from anon;

-- ---------------------------------------------------------------------
-- Divisões padrão (as da planilha do Diogo) + encaixe sugerido das categorias.
-- Roda com as permissões de quem chama (RLS). Só cria se a família ainda não tem.
-- ---------------------------------------------------------------------
create function public.criar_divisoes_padrao() returns int
language plpgsql security invoker set search_path = '' as $$
declare
  hh uuid := app.my_household_id();
  r record;
  did uuid;
  ordem int := 0;
begin
  if hh is null then raise exception 'Usuário sem família.'; end if;
  if exists (select 1 from public.income_divisions where household_id = hh) then return 0; end if;

  for r in select * from (values
    ('Liberdade Financeira (LF)', '#0d9488', 'aportes', 30, array[]::text[]),
    ('Custos Fixos (CF)', '#2563eb', 'categorias', 30, array['Moradia','Contas da casa','Plano de saúde','Escola','Creche','Impostos e taxas','Empréstimos e dívidas','Seguro e financiamento','Impostos e documentos','Tarifas bancárias','Psicólogo e terapia']),
    ('Metas de curto e médio prazo (M)', '#9333ea', 'aportes_metas', 10, array[]::text[]),
    ('Prazeres (P)', '#db2777', 'categorias', 10, array['Lazer','Restaurantes e delivery','Viagens','Hobbies','Presentes','Beleza e cuidados pessoais','Academia','Streaming de vídeo','Streaming de música','Nuvem e armazenamento','Aplicativos','Jornais e revistas','Outras assinaturas','Banho e tosa','Atividades']),
    ('Conhecimento (C)', '#ca8a04', 'categorias', 5, array['Cursos e educação']),
    ('Custos Variáveis (CV)', '#ea580c', 'categorias', 15, array['Alimentação','Combustível','Uso do veículo','Manutenção do veículo','Manutenção da casa','Consultas e exames','Medicamentos','Dentista','Ótica','Vestuário','Fraldas e higiene','Alimentação infantil','Roupas infantis','Saúde infantil','Ração e petiscos','Veterinário','Doações','Diversos','Fatura do cartão'])
  ) as t(nome, cor, fonte, pct, cats) loop
    ordem := ordem + 1;
    insert into public.income_divisions (household_id, name, color, source, sort_order)
    values (hh, r.nome, r.cor, r.fonte, ordem) returning id into did;
    insert into public.income_division_targets (household_id, division_id, scope_member_id, percent)
    select hh, did, null, r.pct
    union all
    select hh, did, m.id, r.pct from public.members m where m.household_id = hh and m.role <> 'dependente';
    update public.categories c set income_division_id = did
    where c.household_id = hh and c.parent_id is null and c.kind = 'despesa' and c.name = any (r.cats) and c.income_division_id is null;
  end loop;
  return ordem;
end $$;
revoke execute on function public.criar_divisoes_padrao() from public, anon;
grant execute on function public.criar_divisoes_padrao() to authenticated;
