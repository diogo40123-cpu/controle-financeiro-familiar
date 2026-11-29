-- =====================================================================
-- Categoria "Fatura do cartão": lançar o valor da fatura como uma conta,
-- sem precisar cadastrar o cartão. (Se as compras do cartão também forem
-- lançadas uma a uma, o app avisa: contaria duas vezes.)
-- =====================================================================
create function app.categorias_extras(hh uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.categories where household_id = hh and parent_id is null and name = 'Fatura do cartão') then
    insert into public.categories (household_id, module, kind, name, icon, color, budget_group, sort_order)
    values (hh, 'outros', 'despesa', 'Fatura do cartão', 'credit-card', '#4f46e5', null, 900);
  end if;
end $$;
revoke execute on function app.categorias_extras(uuid) from public, anon, authenticated;

-- famílias que já existem
select app.categorias_extras(id) from public.households;

-- famílias novas
create function app.households_categorias_extras() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform app.categorias_extras(new.id);
  return new;
end $$;
create trigger households_categorias_extras after insert on public.households
  for each row execute function app.households_categorias_extras();
