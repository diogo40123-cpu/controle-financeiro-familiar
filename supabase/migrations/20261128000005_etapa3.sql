-- =====================================================================
-- ETAPA 3 — Totais dos gastos pessoais ocultos (para a visão da família)
-- Devolve só SOMAS por mês e tipo (receita/despesa). Nunca a descrição,
-- a categoria ou a data exata dos lançamentos que a pessoa escondeu.
-- =====================================================================
create function public.hidden_totals(p_from date, p_to date)
returns table (month date, kind public.tx_kind, total_cents bigint, items int)
language sql stable security definer set search_path = '' as $$
  select date_trunc('month', t.occurred_on)::date, t.kind, sum(t.amount_cents)::bigint, count(*)::int
  from public.transactions t
  where t.household_id = app.my_household_id()
    and t.occurred_on between p_from and p_to
    and not app.can_see_owner(t.owner_member_id)
  group by 1, 2
$$;
revoke execute on function public.hidden_totals(date, date) from public, anon;
grant execute on function public.hidden_totals(date, date) to authenticated;
