-- =====================================================================
-- ETAPA 2 — Rendas, despesas por módulo, cartões, faturas, parcelas,
-- recorrências, veículos, orçamentos e comprovantes.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Cartões de crédito (nunca o número completo: só os 4 últimos dígitos)
-- ---------------------------------------------------------------------
create table public.cards (
  id               uuid primary key default gen_random_uuid(),
  household_id     uuid not null references public.households(id) on delete cascade,
  owner_member_id  uuid references public.members(id) on delete restrict,
  name             text not null check (length(trim(name)) between 1 and 40),
  bank             text check (bank is null or length(bank) <= 40),
  brand            text check (brand in ('visa', 'mastercard', 'elo', 'amex', 'hipercard', 'outra')),
  last4            text check (last4 is null or last4 ~ '^[0-9]{4}$'),
  limit_cents      bigint not null default 0 check (limit_cents >= 0),
  closing_day      smallint not null check (closing_day between 1 and 31),
  due_day          smallint not null check (due_day between 1 and 31),
  color            text not null default '#4f46e5' check (color ~ '^#[0-9a-fA-F]{6}$'),
  archived         boolean not null default false,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid,
  updated_by       uuid
);
create index cards_household_idx on public.cards (household_id);

-- Faturas: criadas automaticamente quando uma compra cai nelas.
create table public.invoices (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references public.households(id) on delete cascade,
  card_id       uuid not null references public.cards(id) on delete cascade,
  closing_date  date not null,
  due_date      date not null,
  paid_on       date,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  updated_by    uuid,
  unique (card_id, closing_date)
);
create index invoices_household_idx on public.invoices (household_id, due_date);

-- ---------------------------------------------------------------------
-- Veículos e lembretes de manutenção
-- ---------------------------------------------------------------------
create table public.vehicles (
  id               uuid primary key default gen_random_uuid(),
  household_id     uuid not null references public.households(id) on delete cascade,
  owner_member_id  uuid references public.members(id) on delete restrict,
  kind             text not null default 'carro' check (kind in ('carro', 'moto', 'outro')),
  model            text not null check (length(trim(model)) between 1 and 60),
  plate            text check (plate is null or plate ~ '^[A-Z0-9-]{5,8}$'),
  year             smallint check (year is null or year between 1950 and 2100),
  odometer_km      integer check (odometer_km is null or odometer_km >= 0),
  archived         boolean not null default false,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid,
  updated_by       uuid
);

create table public.vehicle_reminders (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references public.households(id) on delete cascade,
  vehicle_id    uuid not null references public.vehicles(id) on delete cascade,
  description   text not null check (length(trim(description)) between 1 and 80),
  due_km        integer check (due_km is null or due_km > 0),
  due_date      date,
  done_on       date,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  created_by    uuid,
  updated_by    uuid,
  constraint lembrete_tem_prazo check (due_km is not null or due_date is not null)
);

-- ---------------------------------------------------------------------
-- Lançamentos recorrentes (contas fixas, salário, assinaturas)
-- ---------------------------------------------------------------------
create table public.recurring_rules (
  id                 uuid primary key default gen_random_uuid(),
  household_id       uuid not null references public.households(id) on delete cascade,
  kind               public.tx_kind not null,
  description        text not null check (length(trim(description)) between 1 and 200),
  amount_cents       bigint not null check (amount_cents > 0),
  category_id        uuid not null references public.categories(id) on delete restrict,
  owner_member_id    uuid references public.members(id) on delete restrict,
  payment_method     public.payment_method,
  card_id            uuid references public.cards(id) on delete restrict,
  frequency          text not null default 'mensal' check (frequency in ('mensal', 'anual')),
  day_of_month       smallint not null check (day_of_month between 1 and 31),
  month_of_year      smallint check (month_of_year between 1 and 12),
  start_on           date not null default current_date,
  end_on             date,
  active             boolean not null default true,
  last_generated_on  date,
  -- Assinaturas: "uso de verdade?"
  usage              text check (usage in ('sim', 'pouco', 'nao')),
  -- Salário: bruto e descontos (o valor líquido é amount_cents)
  gross_cents        bigint check (gross_cents is null or gross_cents > 0),
  deductions         jsonb,
  notes              text check (notes is null or length(notes) <= 2000),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  created_by         uuid,
  updated_by         uuid,
  constraint anual_tem_mes check (frequency = 'mensal' or month_of_year is not null)
);
create index recurring_household_idx on public.recurring_rules (household_id);

-- ---------------------------------------------------------------------
-- Orçamento mensal por categoria
-- ---------------------------------------------------------------------
create table public.budgets (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references public.households(id) on delete cascade,
  category_id   uuid not null references public.categories(id) on delete cascade,
  amount_cents  bigint not null check (amount_cents > 0),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  created_by    uuid,
  updated_by    uuid,
  unique (household_id, category_id)
);

-- ---------------------------------------------------------------------
-- Novos campos nos lançamentos
-- ---------------------------------------------------------------------
alter table public.transactions
  add column card_id               uuid references public.cards(id) on delete restrict,
  add column invoice_id            uuid references public.invoices(id) on delete set null,
  add column installment_group_id  uuid,
  add column installment_number    smallint,
  add column installment_total     smallint,
  add column recurring_rule_id     uuid references public.recurring_rules(id) on delete set null,
  -- gerado por recorrência e ainda não confirmado pelo usuário
  add column pending_confirmation  boolean not null default false,
  -- salário: bruto e descontos [{ "label": "INSS", "cents": 12345 }]
  add column gross_cents           bigint check (gross_cents is null or gross_cents > 0),
  add column deductions            jsonb check (deductions is null or jsonb_typeof(deductions) = 'array'),
  -- luz e água
  add column consumption           numeric(12, 3) check (consumption is null or consumption >= 0),
  add column consumption_unit      text check (consumption_unit in ('kWh', 'm3')),
  -- veículo
  add column vehicle_id            uuid references public.vehicles(id) on delete restrict,
  add column odometer_km           integer check (odometer_km is null or odometer_km >= 0),
  add column fuel_liters           numeric(8, 3) check (fuel_liters is null or fuel_liters > 0),
  add column place                 text check (place is null or length(place) <= 100),
  -- saúde
  add column reimbursable          boolean not null default false,
  add column reimbursement_status  text check (reimbursement_status in ('solicitado', 'em_analise', 'pago', 'glosado')),
  add column reimbursed_cents      bigint check (reimbursed_cents is null or reimbursed_cents >= 0),
  add column tax_deductible        boolean not null default false,
  -- comprovante (caminho no Storage)
  add column attachment_path       text,
  add constraint parcelas_validas check (
    (installment_total is null and installment_number is null)
    or (installment_total between 2 and 72 and installment_number between 1 and installment_total)
  );

create index transactions_invoice_idx on public.transactions (invoice_id);
create index transactions_card_idx on public.transactions (card_id);
create index transactions_vehicle_idx on public.transactions (vehicle_id);
create index transactions_group_idx on public.transactions (installment_group_id);
create index transactions_pending_idx on public.transactions (household_id) where pending_confirmation or status = 'a_pagar';
create unique index transactions_recorrencia_unica
  on public.transactions (recurring_rule_id, occurred_on) where recurring_rule_id is not null;

-- ---------------------------------------------------------------------
-- "Sistema" como autor: lançamentos gerados por recorrência
-- ---------------------------------------------------------------------
create or replace function app.actor() returns uuid
language sql stable set search_path = '' as $$
  select case when current_setting('app.sistema', true) = 'on' then null else auth.uid() end
$$;

create or replace function app.stamp() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' and to_jsonb(new) ? 'created_by' then
    new := jsonb_populate_record(new, jsonb_build_object('created_by', app.actor()));
  end if;
  if to_jsonb(new) ? 'updated_at' then
    new := jsonb_populate_record(new, jsonb_build_object('updated_at', now(), 'updated_by', app.actor()));
  end if;
  return new;
end $$;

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
  values (hh, tg_table_name, (r ->> 'id')::uuid,
          case tg_op when 'INSERT' then 'criou' when 'UPDATE' then 'editou' else 'excluiu' end,
          app.actor(), o, n);
  return coalesce(new, old);
end $$;

-- ---------------------------------------------------------------------
-- Fatura certa para uma compra
--   * compra ANTES do dia de fechamento -> fatura que fecha neste mês
--   * compra NO dia do fechamento ou depois -> fatura do mês seguinte
--   * vencimento: no mesmo mês do fechamento se o dia de vencimento for
--     maior que o de fechamento; senão, no mês seguinte.
--   * dias 29–31 são ajustados para o último dia de meses mais curtos.
-- ---------------------------------------------------------------------
create function app.clamp_day(p_first date, p_day int) returns date
language sql immutable set search_path = '' as $$
  select p_first + (least(p_day, extract(day from (p_first + interval '1 month' - interval '1 day'))::int) - 1)
$$;

create function app.invoice_dates(p_closing_day int, p_due_day int, p_date date,
  out closing_date date, out due_date date)
language plpgsql immutable set search_path = '' as $$
declare m date := date_trunc('month', p_date)::date;
begin
  closing_date := app.clamp_day(m, p_closing_day);
  if p_date >= closing_date then
    m := (m + interval '1 month')::date;
    closing_date := app.clamp_day(m, p_closing_day);
  end if;
  if p_due_day > p_closing_day then
    due_date := app.clamp_day(m, p_due_day);
  else
    due_date := app.clamp_day((m + interval '1 month')::date, p_due_day);
  end if;
end $$;

create function app.invoice_for(p_card uuid, p_date date) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  c public.cards;
  d record;
  inv uuid;
begin
  select * into c from public.cards where id = p_card;
  select * into d from app.invoice_dates(c.closing_day, c.due_day, p_date);
  select id into inv from public.invoices where card_id = p_card and closing_date = d.closing_date;
  if inv is null then
    insert into public.invoices (household_id, card_id, closing_date, due_date)
    values (c.household_id, c.id, d.closing_date, d.due_date)
    on conflict (card_id, closing_date) do nothing
    returning id into inv;
    if inv is null then
      select id into inv from public.invoices where card_id = p_card and closing_date = d.closing_date;
    end if;
  end if;
  return inv;
end $$;

-- ---------------------------------------------------------------------
-- Integridade dos lançamentos (substitui a versão da etapa 1)
-- ---------------------------------------------------------------------
create or replace function app.transactions_check() returns trigger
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
    select 1 from public.members m where m.id = new.owner_member_id and m.household_id = new.household_id
  ) then
    raise exception 'Dono do lançamento inválido.';
  end if;
  if new.vehicle_id is not null and not exists (
    select 1 from public.vehicles v where v.id = new.vehicle_id and v.household_id = new.household_id
  ) then
    raise exception 'Veículo inválido.';
  end if;

  -- Cartão: forma de pagamento e fatura são definidas pelo banco
  if new.card_id is not null then
    if not exists (select 1 from public.cards k where k.id = new.card_id and k.household_id = new.household_id) then
      raise exception 'Cartão inválido.';
    end if;
    if new.kind <> 'despesa' then
      raise exception 'Cartão de crédito só pode ter despesas.';
    end if;
    new.payment_method := 'cartao_credito';
    if tg_op = 'INSERT' or new.card_id is distinct from old.card_id or new.occurred_on <> old.occurred_on
       or new.invoice_id is null then
      new.invoice_id := app.invoice_for(new.card_id, new.occurred_on);
    end if;
    new.status := 'pago';
    new.due_on := null;
  else
    new.invoice_id := null;
    if new.payment_method = 'cartao_credito' then
      raise exception 'Escolha o cartão de crédito usado.';
    end if;
  end if;

  if new.status = 'pago' and new.paid_on is null then
    new.paid_on := new.occurred_on;
  elsif new.status = 'a_pagar' then
    new.paid_on := null;
    new.due_on := coalesce(new.due_on, new.occurred_on);
  end if;

  if not new.reimbursable then
    new.reimbursement_status := null;
    new.reimbursed_cents := null;
  end if;
  if new.consumption is null then
    new.consumption_unit := null;
  end if;
  return new;
end $$;

-- Recorrências: categoria/dono/cartão da mesma família
create function app.recurring_check() returns trigger
language plpgsql security definer set search_path = '' as $$
declare c public.categories;
begin
  select * into c from public.categories where id = new.category_id;
  if c.id is null or c.household_id <> new.household_id or c.kind <> new.kind then
    raise exception 'Categoria inválida para esta recorrência.';
  end if;
  if new.owner_member_id is not null and not exists (
    select 1 from public.members m where m.id = new.owner_member_id and m.household_id = new.household_id) then
    raise exception 'Dono inválido.';
  end if;
  if new.card_id is not null then
    if not exists (select 1 from public.cards k where k.id = new.card_id and k.household_id = new.household_id) then
      raise exception 'Cartão inválido.';
    end if;
    new.payment_method := 'cartao_credito';
  end if;
  return new;
end $$;

-- Orçamento: só em categoria de despesa (nível principal) da família
create function app.budgets_check() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (
    select 1 from public.categories c
    where c.id = new.category_id and c.household_id = new.household_id
      and c.kind = 'despesa' and c.parent_id is null
  ) then
    raise exception 'O orçamento precisa ser de uma categoria principal de despesa.';
  end if;
  return new;
end $$;

-- Lembrete: o veículo precisa ser da mesma família
create function app.reminders_check() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.vehicles v where v.id = new.vehicle_id and v.household_id = new.household_id) then
    raise exception 'Veículo inválido.';
  end if;
  return new;
end $$;

-- Membro/dono de cartão e veículo da mesma família
create function app.owner_check() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.owner_member_id is not null and not exists (
    select 1 from public.members m where m.id = new.owner_member_id and m.household_id = new.household_id) then
    raise exception 'Dono inválido.';
  end if;
  return new;
end $$;

-- Fatura: só se muda a data de pagamento
create function app.invoices_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.card_id <> old.card_id or new.household_id <> old.household_id
     or new.closing_date <> old.closing_date or new.due_date <> old.due_date then
    raise exception 'Só é possível marcar a fatura como paga ou não paga.';
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------
create trigger cards_stamp before insert or update on public.cards for each row execute function app.stamp();
create trigger cards_owner before insert or update on public.cards for each row execute function app.owner_check();
create trigger cards_audit after insert or update or delete on public.cards for each row execute function app.audit();

create trigger invoices_stamp before update on public.invoices for each row execute function app.stamp();
create trigger invoices_guard before update on public.invoices for each row execute function app.invoices_guard();
create trigger invoices_audit after update on public.invoices for each row execute function app.audit();

create trigger vehicles_stamp before insert or update on public.vehicles for each row execute function app.stamp();
create trigger vehicles_owner before insert or update on public.vehicles for each row execute function app.owner_check();
create trigger vehicles_audit after insert or update or delete on public.vehicles for each row execute function app.audit();

create trigger reminders_stamp before insert or update on public.vehicle_reminders for each row execute function app.stamp();
create trigger reminders_check before insert or update on public.vehicle_reminders for each row execute function app.reminders_check();

create trigger recurring_stamp before insert or update on public.recurring_rules for each row execute function app.stamp();
create trigger recurring_check before insert or update on public.recurring_rules for each row execute function app.recurring_check();
create trigger recurring_audit after insert or update or delete on public.recurring_rules for each row execute function app.audit();

create trigger budgets_stamp before insert or update on public.budgets for each row execute function app.stamp();
create trigger budgets_check before insert or update on public.budgets for each row execute function app.budgets_check();
create trigger budgets_audit after insert or update or delete on public.budgets for each row execute function app.audit();

-- ---------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------
alter table public.cards             enable row level security;
alter table public.invoices          enable row level security;
alter table public.vehicles          enable row level security;
alter table public.vehicle_reminders enable row level security;
alter table public.recurring_rules   enable row level security;
alter table public.budgets           enable row level security;

-- Cartões, veículos, lembretes e orçamentos: compartilhados pela família
create policy cards_all on public.cards for all to authenticated
  using (household_id = app.my_household_id()) with check (household_id = app.my_household_id());
create policy vehicles_all on public.vehicles for all to authenticated
  using (household_id = app.my_household_id()) with check (household_id = app.my_household_id());
create policy reminders_all on public.vehicle_reminders for all to authenticated
  using (household_id = app.my_household_id()) with check (household_id = app.my_household_id());
create policy budgets_all on public.budgets for all to authenticated
  using (household_id = app.my_household_id()) with check (household_id = app.my_household_id());

-- Faturas: ver e marcar como paga (criação só pelo banco)
create policy invoices_select on public.invoices for select to authenticated
  using (household_id = app.my_household_id());
create policy invoices_update on public.invoices for update to authenticated
  using (household_id = app.my_household_id()) with check (household_id = app.my_household_id());

-- Recorrências: mesma regra de privacidade dos lançamentos
create policy recurring_select on public.recurring_rules for select to authenticated
  using (household_id = app.my_household_id() and app.can_see_owner(owner_member_id));
create policy recurring_insert on public.recurring_rules for insert to authenticated
  with check (household_id = app.my_household_id() and app.can_see_owner(owner_member_id));
create policy recurring_update on public.recurring_rules for update to authenticated
  using (household_id = app.my_household_id() and app.can_see_owner(owner_member_id))
  with check (household_id = app.my_household_id() and app.can_see_owner(owner_member_id));
create policy recurring_delete on public.recurring_rules for delete to authenticated
  using (household_id = app.my_household_id() and app.can_see_owner(owner_member_id));

revoke all on public.cards, public.invoices, public.vehicles, public.vehicle_reminders,
  public.recurring_rules, public.budgets from anon;

-- ---------------------------------------------------------------------
-- Totais das faturas (inclui compras privadas do cônjuge só como valor,
-- sem detalhes, para o limite e o total da fatura ficarem corretos)
-- ---------------------------------------------------------------------
create function public.invoice_totals()
returns table (invoice_id uuid, card_id uuid, closing_date date, due_date date, paid_on date,
               total_cents bigint, hidden_cents bigint, items int)
language sql stable security definer set search_path = '' as $$
  select i.id, i.card_id, i.closing_date, i.due_date, i.paid_on,
         coalesce(sum(t.amount_cents), 0)::bigint,
         coalesce(sum(t.amount_cents) filter (where not app.can_see_owner(t.owner_member_id)), 0)::bigint,
         count(t.id)::int
  from public.invoices i
  left join public.transactions t on t.invoice_id = i.id
  where i.household_id = app.my_household_id()
  group by i.id
$$;
revoke execute on function public.invoice_totals() from public, anon;
grant execute on function public.invoice_totals() to authenticated;

-- ---------------------------------------------------------------------
-- Gera os lançamentos das recorrências até o fim do mês seguinte.
-- Chamado pelo app ao abrir. Idempotente: pode rodar várias vezes.
-- ---------------------------------------------------------------------
create function public.generate_recurring() returns int
language plpgsql security definer set search_path = '' as $$
declare
  hh   uuid := app.my_household_id();
  lim  date := (date_trunc('month', current_date) + interval '2 months' - interval '1 day')::date;
  r    public.recurring_rules;
  m    date;
  occ  date;
  ult  date;
  n    int := 0;
  k    int;
begin
  if hh is null then return 0; end if;
  perform set_config('app.sistema', 'on', true);

  for r in select * from public.recurring_rules where household_id = hh and active for update loop
    ult := r.last_generated_on;
    -- começa no mês seguinte ao último gerado (ou no início), no máximo 12 meses atrás
    m := greatest(
      date_trunc('month', coalesce(r.last_generated_on + 1, r.start_on))::date,
      (date_trunc('month', current_date) - interval '12 months')::date
    );
    while m <= lim loop
      occ := app.clamp_day(m, r.day_of_month);
      exit when occ > lim or (r.end_on is not null and occ > r.end_on);
      if occ >= r.start_on and (r.last_generated_on is null or occ > r.last_generated_on)
         and (r.frequency = 'mensal' or extract(month from occ) = r.month_of_year) then
        insert into public.transactions (
          household_id, kind, occurred_on, amount_cents, description, category_id, owner_member_id,
          payment_method, card_id, status, due_on, recurring_rule_id, pending_confirmation,
          gross_cents, deductions)
        values (
          hh, r.kind, occ, r.amount_cents, r.description, r.category_id, r.owner_member_id,
          r.payment_method, r.card_id,
          case when r.card_id is null then 'a_pagar'::public.tx_status else 'pago'::public.tx_status end,
          case when r.card_id is null then occ end,
          r.id, true, r.gross_cents, r.deductions)
        on conflict (recurring_rule_id, occurred_on) where recurring_rule_id is not null do nothing;
        get diagnostics k = row_count;
        n := n + k;
        ult := occ;
      end if;
      m := (m + interval '1 month')::date;
    end loop;
    if ult is distinct from r.last_generated_on then
      update public.recurring_rules set last_generated_on = ult where id = r.id;
    end if;
  end loop;

  perform set_config('app.sistema', 'off', true);
  return n;
end $$;
revoke execute on function public.generate_recurring() from public, anon;
grant execute on function public.generate_recurring() to authenticated;

-- ---------------------------------------------------------------------
-- Comprovantes (Storage): pasta = id da família.
-- Só abre o arquivo quem pode ver o lançamento ligado a ele.
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('comprovantes', 'comprovantes', false, 10485760,
        array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'application/pdf'])
on conflict (id) do nothing;

create policy comprovantes_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'comprovantes'
              and (storage.foldername(name))[1] = app.my_household_id()::text);

create policy comprovantes_select on storage.objects for select to authenticated
  using (bucket_id = 'comprovantes'
         and (storage.foldername(name))[1] = app.my_household_id()::text
         and exists (select 1 from public.transactions t where t.attachment_path = objects.name));

-- Apagar: arquivo de lançamento que a pessoa vê, ou arquivo "solto" (upload cancelado).
create function app.attachment_deletable(p_path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select not exists (select 1 from public.transactions t where t.attachment_path = p_path)
      or exists (select 1 from public.transactions t
                 where t.attachment_path = p_path and app.can_see_owner(t.owner_member_id))
$$;

create policy comprovantes_delete on storage.objects for delete to authenticated
  using (bucket_id = 'comprovantes'
         and (storage.foldername(name))[1] = app.my_household_id()::text
         and app.attachment_deletable(name));
