-- =====================================================================
-- Importação de fatura: as linhas importadas entram na fatura escolhida
-- (na fatura do banco, a parcela 3/10 vem com a data da compra original).
-- =====================================================================

-- Devolve (criando se preciso) a fatura do cartão que contém a data informada.
create function public.invoice_id_for(p_card uuid, p_date date) returns uuid
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.cards c where c.id = p_card and c.household_id = app.my_household_id()) then
    raise exception 'Cartão inválido.';
  end if;
  return app.invoice_for(p_card, p_date);
end $$;
revoke execute on function public.invoice_id_for(uuid, date) from public, anon;
grant execute on function public.invoice_id_for(uuid, date) to authenticated;

-- Na criação, respeita uma fatura informada (se for do mesmo cartão).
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

  if new.card_id is not null then
    if not exists (select 1 from public.cards k where k.id = new.card_id and k.household_id = new.household_id) then
      raise exception 'Cartão inválido.';
    end if;
    if new.kind <> 'despesa' then
      raise exception 'Cartão de crédito só pode ter despesas.';
    end if;
    new.payment_method := 'cartao_credito';
    if tg_op = 'INSERT' and new.invoice_id is not null
       and exists (select 1 from public.invoices i where i.id = new.invoice_id and i.card_id = new.card_id) then
      null; -- mantém a fatura escolhida (importação)
    elsif tg_op = 'INSERT' or new.card_id is distinct from old.card_id or new.occurred_on <> old.occurred_on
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
