-- =====================================================================
-- ETAPA 1 — Estrutura base
-- Famílias, membros, preferências, categorias, lançamentos e histórico.
--
-- Regras de segurança (aplicadas no BANCO, não só na tela):
--   * Cada usuário pertence a UMA família (members.user_id é único).
--   * Toda tabela tem RLS: só se vê/altera dados da própria família.
--   * Lançamentos pessoais do cônjuge só aparecem se ele/ela permitir
--     (members.share_personal). Dependentes e "Família" são sempre visíveis.
--   * Valores em CENTAVOS (bigint) para nunca haver erro de arredondamento.
-- =====================================================================

create extension if not exists pgcrypto;

-- Schema para funções auxiliares (não é exposto pela API REST).
create schema if not exists app;
grant usage on schema app to authenticated;

-- ---------------------------------------------------------------------
-- Tipos
-- ---------------------------------------------------------------------
create type public.member_role as enum ('titular', 'conjuge', 'dependente');

create type public.category_module as enum (
  'renda', 'casa', 'veiculo', 'saude', 'pessoal',
  'assinaturas', 'filhos', 'pet', 'outros', 'investimentos'
);

create type public.tx_kind as enum ('receita', 'despesa');

-- Para receitas a interface mostra "recebido / a receber".
create type public.tx_status as enum ('pago', 'a_pagar');

create type public.payment_method as enum (
  'pix', 'debito', 'dinheiro', 'boleto', 'cartao_credito', 'transferencia', 'outro'
);

-- ---------------------------------------------------------------------
-- Tabelas
-- ---------------------------------------------------------------------
create table public.households (
  id          uuid primary key default gen_random_uuid(),
  name        text not null default 'Nossa família' check (length(trim(name)) between 1 and 80),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  updated_by  uuid
);

create table public.members (
  id              uuid primary key default gen_random_uuid(),
  household_id    uuid not null references public.households(id) on delete cascade,
  user_id         uuid unique references auth.users(id) on delete set null,
  role            public.member_role not null,
  display_name    text not null check (length(trim(display_name)) between 1 and 60),
  -- Se false, o outro adulto NÃO vê os lançamentos pessoais deste membro.
  share_personal  boolean not null default true,
  birth_date      date,
  archived        boolean not null default false,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  updated_by      uuid,
  -- Dependentes não têm login.
  constraint dependente_sem_login check (role <> 'dependente' or user_id is null)
);
-- No máximo um Titular e um Cônjuge por família.
create unique index members_um_adulto_por_papel
  on public.members (household_id, role) where role in ('titular', 'conjuge');
create index members_household_idx on public.members (household_id);

-- Preferências pessoais de cada usuário.
create table public.user_settings (
  user_id               uuid primary key references auth.users(id) on delete cascade,
  theme                 text not null default 'system' check (theme in ('system', 'light', 'dark')),
  idle_timeout_minutes  int  not null default 30 check (idle_timeout_minutes between 5 and 240),
  default_view          text not null default 'familia' check (default_view in ('minha', 'conjuge', 'familia')),
  updated_at            timestamptz not null default now()
);

-- Categorias (2 níveis: categoria e subcategoria via parent_id).
create table public.categories (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references public.households(id) on delete cascade,
  parent_id     uuid references public.categories(id) on delete restrict,
  module        public.category_module not null,
  kind          public.tx_kind not null default 'despesa',
  name          text not null check (length(trim(name)) between 1 and 50),
  icon          text not null default 'tag' check (icon ~ '^[a-z0-9-]{1,40}$'),
  color         text not null default '#64748b' check (color ~ '^#[0-9a-fA-F]{6}$'),
  -- Regra 50/30/20: necessidade, desejo ou poupança (receitas ficam nulas).
  budget_group  text check (budget_group in ('necessidade', 'desejo', 'poupanca')),
  sort_order    int  not null default 0,
  archived      boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  created_by    uuid,
  updated_by    uuid,
  constraint categories_nome_unico unique nulls not distinct (household_id, parent_id, name)
);
create index categories_household_idx on public.categories (household_id, module);

-- Lançamentos (base). A etapa 2 acrescenta cartão, fatura, parcelas e recorrência.
create table public.transactions (
  id               uuid primary key default gen_random_uuid(),
  household_id     uuid not null references public.households(id) on delete cascade,
  kind             public.tx_kind not null,
  occurred_on      date not null,
  amount_cents     bigint not null check (amount_cents > 0 and amount_cents < 100000000000),
  description      text check (description is null or length(description) <= 200),
  category_id      uuid not null references public.categories(id) on delete restrict,
  -- A quem pertence: um membro (Titular, Cônjuge ou dependente) ou NULL = Família/Conjunto.
  owner_member_id  uuid references public.members(id) on delete restrict,
  payment_method   public.payment_method,
  status           public.tx_status not null default 'pago',
  due_on           date,
  paid_on          date,
  notes            text check (notes is null or length(notes) <= 2000),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  -- Quem lançou (preenchido pelo banco, não pelo navegador).
  created_by       uuid,
  updated_by       uuid
);
create index transactions_household_date_idx on public.transactions (household_id, occurred_on desc);
create index transactions_category_idx on public.transactions (category_id);
create index transactions_owner_idx on public.transactions (owner_member_id);

-- Histórico de alterações (só o banco escreve aqui).
create table public.audit_log (
  id            bigint generated always as identity primary key,
  household_id  uuid not null,
  table_name    text not null,
  record_id     uuid not null,
  action        text not null check (action in ('criou', 'editou', 'excluiu')),
  actor_id      uuid,
  old_data      jsonb,
  new_data      jsonb,
  changed_at    timestamptz not null default now()
);
create index audit_log_household_idx on public.audit_log (household_id, changed_at desc);
create index audit_log_record_idx on public.audit_log (record_id);

-- ---------------------------------------------------------------------
-- Funções auxiliares de acesso
-- ---------------------------------------------------------------------

-- Família do usuário logado.
create function app.my_household_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select m.household_id from public.members m
  where m.user_id = auth.uid() and not m.archived
  limit 1
$$;

-- Membro (registro em members) do usuário logado.
create function app.my_member_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select m.id from public.members m where m.user_id = auth.uid() limit 1
$$;

-- O usuário logado pode ver um lançamento cujo dono é p_owner?
--   NULL (Família)         -> sim
--   o próprio usuário      -> sim
--   dependente (sem login) -> sim
--   o outro adulto         -> só se ele/ela compartilhar (share_personal)
create function app.can_see_owner(p_owner uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_owner is null or exists (
    select 1 from public.members m
    where m.id = p_owner
      and m.household_id = app.my_household_id()
      and (m.user_id is null or m.user_id = auth.uid() or m.share_personal)
  )
$$;

-- ---------------------------------------------------------------------
-- Triggers genéricos
-- ---------------------------------------------------------------------

-- Carimba quem criou/alterou e quando. O navegador não consegue falsificar.
create function app.stamp() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if to_jsonb(new) ? 'created_by' then
      new := jsonb_populate_record(new, jsonb_build_object('created_by', auth.uid()));
    end if;
  end if;
  if to_jsonb(new) ? 'updated_at' then
    new := jsonb_populate_record(new, jsonb_build_object('updated_at', now(), 'updated_by', auth.uid()));
  end if;
  return new;
end $$;

-- Grava o histórico de criação, edição e exclusão.
create function app.audit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  o jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  n jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end;
  r jsonb := coalesce(n, o);
  hh uuid;
begin
  -- Ignora "edições" que só mudaram o carimbo de data.
  if tg_op = 'UPDATE'
     and (o - 'updated_at' - 'updated_by') = (n - 'updated_at' - 'updated_by') then
    return new;
  end if;

  hh := coalesce((r ->> 'household_id')::uuid, case when tg_table_name = 'households' then (r ->> 'id')::uuid end);

  insert into public.audit_log (household_id, table_name, record_id, action, actor_id, old_data, new_data)
  values (
    hh, tg_table_name, (r ->> 'id')::uuid,
    case tg_op when 'INSERT' then 'criou' when 'UPDATE' then 'editou' else 'excluiu' end,
    auth.uid(), o, n
  );
  return coalesce(new, old);
end $$;

-- ---------------------------------------------------------------------
-- Regras de integridade
-- ---------------------------------------------------------------------

-- Membros: ninguém troca papel/login/família pelo app, e cada adulto
-- é o único que pode mudar a própria privacidade.
create function app.members_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if auth.uid() is null then
    return new; -- chamadas administrativas (script de configuração)
  end if;
  if new.household_id <> old.household_id
     or new.user_id is distinct from old.user_id
     or new.role <> old.role then
    raise exception 'Não é permitido alterar família, login ou papel do membro.';
  end if;
  if new.share_personal <> old.share_personal and old.user_id is distinct from auth.uid() then
    raise exception 'Somente a própria pessoa pode mudar a privacidade dos seus gastos.';
  end if;
  return new;
end $$;

-- Categorias: subcategoria fica na mesma família, módulo e tipo da categoria-mãe,
-- e só existem 2 níveis.
create function app.categories_check() returns trigger
language plpgsql security definer set search_path = '' as $$
declare p public.categories;
begin
  if new.parent_id is not null then
    select * into p from public.categories where id = new.parent_id;
    if p.id is null or p.household_id <> new.household_id then
      raise exception 'Categoria-mãe inválida.';
    end if;
    if p.parent_id is not null then
      raise exception 'Só existem dois níveis: categoria e subcategoria.';
    end if;
    new.module := p.module;
    new.kind := p.kind;
  end if;
  return new;
end $$;

-- Ao mudar módulo/tipo de uma categoria, as subcategorias acompanham.
create function app.categories_propagate() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.module <> old.module or new.kind <> old.kind then
    update public.categories set module = new.module, kind = new.kind where parent_id = new.id;
  end if;
  return new;
end $$;

-- Lançamentos: categoria e dono precisam ser da mesma família, e o tipo
-- (receita/despesa) precisa bater com o da categoria.
create function app.transactions_check() returns trigger
language plpgsql security definer set search_path = '' as $$
declare c public.categories;
begin
  select * into c from public.categories where id = new.category_id;
  if c.id is null or c.household_id <> new.household_id then
    raise exception 'Categoria inválida.';
  end if;
  if c.kind <> new.kind then
    raise exception 'A categoria "%" é de %, não de %.', c.name, c.kind, new.kind;
  end if;
  if new.owner_member_id is not null and not exists (
    select 1 from public.members m
    where m.id = new.owner_member_id and m.household_id = new.household_id
  ) then
    raise exception 'Dono do lançamento inválido.';
  end if;
  if new.status = 'pago' and new.paid_on is null then
    new.paid_on := new.occurred_on;
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------------
-- Ligando os triggers
-- ---------------------------------------------------------------------
create trigger households_stamp before update on public.households
  for each row execute function app.stamp();
create trigger members_stamp before insert or update on public.members
  for each row execute function app.stamp();
create trigger members_guard before update on public.members
  for each row execute function app.members_guard();
create trigger user_settings_stamp before update on public.user_settings
  for each row execute function app.stamp();
create trigger categories_stamp before insert or update on public.categories
  for each row execute function app.stamp();
create trigger categories_check before insert or update on public.categories
  for each row execute function app.categories_check();
create trigger categories_propagate after update on public.categories
  for each row execute function app.categories_propagate();
create trigger transactions_stamp before insert or update on public.transactions
  for each row execute function app.stamp();
create trigger transactions_check before insert or update on public.transactions
  for each row execute function app.transactions_check();

create trigger households_audit after update on public.households
  for each row execute function app.audit();
create trigger members_audit after insert or update or delete on public.members
  for each row execute function app.audit();
create trigger categories_audit after insert or update or delete on public.categories
  for each row execute function app.audit();
create trigger transactions_audit after insert or update or delete on public.transactions
  for each row execute function app.audit();

-- ---------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------
alter table public.households    enable row level security;
alter table public.members       enable row level security;
alter table public.user_settings enable row level security;
alter table public.categories    enable row level security;
alter table public.transactions  enable row level security;
alter table public.audit_log     enable row level security;

-- Família: ver e renomear a própria.
create policy households_select on public.households for select to authenticated
  using (id = app.my_household_id());
create policy households_update on public.households for update to authenticated
  using (id = app.my_household_id()) with check (id = app.my_household_id());

-- Membros: ver todos da família; editar nomes; incluir/remover só dependentes.
create policy members_select on public.members for select to authenticated
  using (household_id = app.my_household_id());
create policy members_update on public.members for update to authenticated
  using (household_id = app.my_household_id()) with check (household_id = app.my_household_id());
create policy members_insert on public.members for insert to authenticated
  with check (household_id = app.my_household_id() and role = 'dependente' and user_id is null);
create policy members_delete on public.members for delete to authenticated
  using (household_id = app.my_household_id() and role = 'dependente');

-- Preferências: cada um só as suas.
create policy user_settings_all on public.user_settings for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Categorias: compartilhadas pela família.
create policy categories_all on public.categories for all to authenticated
  using (household_id = app.my_household_id())
  with check (household_id = app.my_household_id());

-- Lançamentos: da família, respeitando a privacidade do outro adulto.
create policy transactions_select on public.transactions for select to authenticated
  using (household_id = app.my_household_id() and app.can_see_owner(owner_member_id));
create policy transactions_insert on public.transactions for insert to authenticated
  with check (household_id = app.my_household_id() and app.can_see_owner(owner_member_id));
create policy transactions_update on public.transactions for update to authenticated
  using (household_id = app.my_household_id() and app.can_see_owner(owner_member_id))
  with check (household_id = app.my_household_id() and app.can_see_owner(owner_member_id));
create policy transactions_delete on public.transactions for delete to authenticated
  using (household_id = app.my_household_id() and app.can_see_owner(owner_member_id));

-- Histórico: só leitura, e sem vazar lançamentos privados do outro.
create policy audit_log_select on public.audit_log for select to authenticated
  using (
    household_id = app.my_household_id()
    and app.can_see_owner((old_data ->> 'owner_member_id')::uuid)
    and app.can_see_owner((new_data ->> 'owner_member_id')::uuid)
  );

-- Visitantes não logados não acessam nada.
revoke all on all tables in schema public from anon;

-- ---------------------------------------------------------------------
-- Categorias padrão (o usuário pode editar, renomear e arquivar depois)
-- Ícones = nomes do Lucide (https://lucide.dev/icons)
-- ---------------------------------------------------------------------
create function app.seed_default_categories(hh uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  r record;
  pid uuid;
  ord int := 0;
begin
  for r in
    select * from (values
      -- RENDAS
      ('renda','receita','Salário','briefcase','#16a34a',null, array['Salário','Adiantamento']),
      ('renda','receita','13º e férias','gift','#22c55e',null, array['13º salário','Férias (1/3)']),
      ('renda','receita','Restituição de IR','receipt','#15803d',null, array[]::text[]),
      ('renda','receita','Reembolsos','undo-2','#4ade80',null, array['Reembolso de saúde','Outros reembolsos']),
      ('renda','receita','Rendimentos de investimentos','trending-up','#059669',null, array['Juros','Dividendos e JCP','Rendimentos de FII']),
      ('renda','receita','Aluguel recebido','key-round','#10b981',null, array[]::text[]),
      ('renda','receita','Vendas','store','#34d399',null, array[]::text[]),
      ('renda','receita','Freelas','laptop','#0d9488',null, array[]::text[]),
      ('renda','receita','Ajuda de familiares','heart-handshake','#14b8a6',null, array[]::text[]),
      ('renda','receita','Outras receitas','circle-plus','#65a30d',null, array[]::text[]),
      -- CASA
      ('casa','despesa','Moradia','house','#2563eb','necessidade', array['Aluguel','Financiamento','Condomínio','IPTU','Seguro residencial']),
      ('casa','despesa','Contas da casa','plug-zap','#3b82f6','necessidade', array['Energia elétrica','Água e esgoto','Gás','Internet','Telefone fixo']),
      ('casa','despesa','Manutenção da casa','wrench','#60a5fa','necessidade', array['Manutenção e reparos','Móveis e eletros','Limpeza e diarista']),
      ('casa','despesa','Alimentação','shopping-cart','#1d4ed8','necessidade', array['Supermercado','Feira','Açougue']),
      -- VEÍCULO
      ('veiculo','despesa','Combustível','fuel','#ea580c','necessidade', array['Gasolina','Etanol','Diesel','GNV']),
      ('veiculo','despesa','Impostos e documentos','file-text','#f97316','necessidade', array['IPVA','Licenciamento','Multas']),
      ('veiculo','despesa','Seguro e financiamento','shield','#c2410c','necessidade', array['Seguro do veículo','Financiamento','Consórcio']),
      ('veiculo','despesa','Manutenção do veículo','car','#fb923c','necessidade', array['Revisão','Pneus','Peças e reparos']),
      ('veiculo','despesa','Uso do veículo','parking-meter','#fdba74','necessidade', array['Lavagem','Estacionamento','Pedágio']),
      -- SAÚDE
      ('saude','despesa','Plano de saúde','heart-pulse','#dc2626','necessidade', array[]::text[]),
      ('saude','despesa','Consultas e exames','stethoscope','#ef4444','necessidade', array['Consultas médicas','Exames']),
      ('saude','despesa','Medicamentos','pill','#f87171','necessidade', array[]::text[]),
      ('saude','despesa','Dentista','face-slightly-smiling','#b91c1c','necessidade', array[]::text[]),
      ('saude','despesa','Psicólogo e terapia','brain','#e11d48','necessidade', array[]::text[]),
      ('saude','despesa','Ótica','glasses','#f43f5e','necessidade', array[]::text[]),
      ('saude','despesa','Academia','dumbbell','#fb7185','desejo', array[]::text[]),
      -- PESSOAL
      ('pessoal','despesa','Vestuário','shirt','#9333ea','desejo', array['Roupas','Calçados','Acessórios']),
      ('pessoal','despesa','Beleza e cuidados pessoais','sparkles','#a855f7','desejo', array['Cabelo','Cosméticos','Estética']),
      ('pessoal','despesa','Lazer','party-popper','#c084fc','desejo', array['Cinema e shows','Passeios','Jogos']),
      ('pessoal','despesa','Restaurantes e delivery','utensils','#7c3aed','desejo', array['Restaurantes','Delivery','Lanches e café']),
      ('pessoal','despesa','Presentes','gift','#8b5cf6','desejo', array[]::text[]),
      ('pessoal','despesa','Cursos e educação','graduation-cap','#6d28d9','necessidade', array['Cursos','Livros','Faculdade']),
      ('pessoal','despesa','Hobbies','palette','#d946ef','desejo', array[]::text[]),
      ('pessoal','despesa','Viagens','plane','#a21caf','desejo', array['Passagens','Hospedagem','Passeios na viagem']),
      -- ASSINATURAS
      ('assinaturas','despesa','Streaming de vídeo','tv','#db2777','desejo', array[]::text[]),
      ('assinaturas','despesa','Streaming de música','headphones','#ec4899','desejo', array[]::text[]),
      ('assinaturas','despesa','Nuvem e armazenamento','cloud','#f472b6','desejo', array[]::text[]),
      ('assinaturas','despesa','Aplicativos','smartphone','#be185d','desejo', array[]::text[]),
      ('assinaturas','despesa','Jornais e revistas','newspaper','#9d174d','desejo', array[]::text[]),
      ('assinaturas','despesa','Outras assinaturas','repeat','#f9a8d4','desejo', array[]::text[]),
      -- FILHOS E DEPENDENTES
      ('filhos','despesa','Escola','school','#0891b2','necessidade', array['Mensalidade','Material escolar','Uniforme']),
      ('filhos','despesa','Creche','baby','#06b6d4','necessidade', array[]::text[]),
      ('filhos','despesa','Fraldas e higiene','baby','#22d3ee','necessidade', array[]::text[]),
      ('filhos','despesa','Alimentação infantil','apple','#0e7490','necessidade', array[]::text[]),
      ('filhos','despesa','Roupas infantis','shirt','#67e8f9','necessidade', array[]::text[]),
      ('filhos','despesa','Saúde infantil','heart-pulse','#155e75','necessidade', array[]::text[]),
      ('filhos','despesa','Atividades','volleyball','#0284c7','desejo', array['Esportes','Idiomas','Música']),
      -- PET
      ('pet','despesa','Ração e petiscos','bone','#ca8a04','necessidade', array['Ração','Petiscos']),
      ('pet','despesa','Veterinário','paw-print','#eab308','necessidade', array['Consultas','Vacinas','Medicamentos']),
      ('pet','despesa','Banho e tosa','scissors','#facc15','desejo', array[]::text[]),
      -- OUTROS
      ('outros','despesa','Impostos e taxas','landmark','#475569','necessidade', array[]::text[]),
      ('outros','despesa','Doações','hand-heart','#64748b','desejo', array[]::text[]),
      ('outros','despesa','Empréstimos e dívidas','banknote','#334155','necessidade', array['Parcela de empréstimo','Juros e multas']),
      ('outros','despesa','Tarifas bancárias','building','#94a3b8','necessidade', array[]::text[]),
      ('outros','despesa','Diversos','ellipsis','#cbd5e1','desejo', array[]::text[])
    ) as t(module, kind, name, icon, color, grp, subs)
  loop
    ord := ord + 1;
    insert into public.categories (household_id, module, kind, name, icon, color, budget_group, sort_order)
    values (hh, r.module::public.category_module, r.kind::public.tx_kind, r.name, r.icon, r.color, r.grp, ord)
    returning id into pid;

    insert into public.categories (household_id, parent_id, module, kind, name, icon, color, budget_group, sort_order)
    select hh, pid, r.module::public.category_module, r.kind::public.tx_kind, s, r.icon, r.color, r.grp, i
    from unnest(r.subs) with ordinality as u(s, i);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- Criação da família (somente pelo script administrativo, com a chave secreta)
-- ---------------------------------------------------------------------
create function public.setup_household(
  p_name text,
  p_titular_user uuid, p_titular_name text,
  p_conjuge_user uuid, p_conjuge_name text
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare hh uuid;
begin
  insert into public.households (name) values (p_name) returning id into hh;
  insert into public.members (household_id, user_id, role, display_name) values
    (hh, p_titular_user, 'titular', p_titular_name),
    (hh, p_conjuge_user, 'conjuge', p_conjuge_name);
  insert into public.user_settings (user_id) values (p_titular_user), (p_conjuge_user)
    on conflict do nothing;
  perform app.seed_default_categories(hh);
  return hh;
end $$;

revoke execute on function public.setup_household(text, uuid, text, uuid, text) from public, anon, authenticated;
grant execute on function public.setup_household(text, uuid, text, uuid, text) to service_role;
