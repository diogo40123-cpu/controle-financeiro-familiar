-- =====================================================================
-- Valor pelo extrato + aportes/resgates feitos DEPOIS da data do extrato
-- (igual ao app: um aporte novo não deixa o resultado negativo).
-- =====================================================================
create or replace function public.hidden_patrimony()
returns table (invested_cents bigint, current_cents bigint, assets int)
language sql stable security definer set search_path = '' as $$
  with a as (
    select x.id, x.current_value_cents, (x.value_updated_at at time zone 'America/Sao_Paulo')::date as dia_extrato
    from public.assets x
    where x.household_id = app.my_household_id() and not x.archived and not app.can_see_owner(x.owner_member_id)
  ), m as (
    select t.asset_id,
           sum(case when t.kind = 'aporte' then t.amount_cents + t.fees_cents when t.kind = 'resgate' then -t.amount_cents else 0 end) as liq,
           sum(case when t.occurred_on > a.dia_extrato then
                 case when t.kind = 'aporte' then t.amount_cents when t.kind = 'resgate' then -t.amount_cents else 0 end
               else 0 end) as depois
    from public.investment_transactions t join a on a.id = t.asset_id group by t.asset_id
  )
  select coalesce(sum(greatest(m.liq, 0)), 0)::bigint,
         coalesce(sum(case when a.current_value_cents is not null then greatest(a.current_value_cents + coalesce(m.depois, 0), 0)
                           else greatest(coalesce(m.liq, 0), 0) end), 0)::bigint,
         count(a.id)::int
  from a left join m on m.asset_id = a.id
$$;
revoke execute on function public.hidden_patrimony() from public, anon;
grant execute on function public.hidden_patrimony() to authenticated;
