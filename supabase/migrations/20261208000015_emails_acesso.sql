-- =====================================================================
-- E-mail de acesso de cada adulto (mostrado em Configurações).
-- Só lê: criar/trocar o login é feito pela função /api/acesso (servidor).
-- =====================================================================
create function public.emails_da_familia()
returns table (member_id uuid, email text, ja_entrou boolean)
language sql stable security definer set search_path = '' as $$
  select m.id, u.email::text, u.last_sign_in_at is not null
  from public.members m
  left join auth.users u on u.id = m.user_id
  where m.household_id = app.my_household_id() and m.role <> 'dependente'
$$;
revoke execute on function public.emails_da_familia() from public, anon;
grant execute on function public.emails_da_familia() to authenticated;
