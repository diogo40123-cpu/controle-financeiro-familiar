-- =====================================================================
-- Dados de DEMONSTRAÇÃO (todos fictícios).
-- Só são inseridos se o script de configuração for rodado com --demo.
-- =====================================================================
create function public.seed_demo_data(hh uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  tit uuid;
  con uuid;
  dep uuid;
  m   int;
  ref date;
begin
  select id into tit from public.members where household_id = hh and role = 'titular';
  select id into con from public.members where household_id = hh and role = 'conjuge';

  insert into public.members (household_id, role, display_name, birth_date)
  values (hh, 'dependente', 'Bia (exemplo)', date '2019-03-10')
  returning id into dep;

  -- Últimos 4 meses, incluindo o atual
  for m in 0..3 loop
    ref := (date_trunc('month', current_date) - make_interval(months => m))::date;

    insert into public.transactions
      (household_id, kind, occurred_on, amount_cents, description, category_id, owner_member_id, payment_method, status)
    select hh, c.kind, ref + (d.dia - 1), d.valor + (m * d.variacao), d.descr, c.id, d.dono, d.forma::public.payment_method, 'pago'
    from (values
      -- dia, valor (centavos), variação por mês, descrição, subcategoria, dono, forma
      (4,  780000, 0,     'Salário (exemplo)',       'Salário',             tit, 'transferencia'),
      (4,  640000, 0,     'Salário (exemplo)',       'Salário',             con, 'transferencia'),
      (9,  150000, -5000, 'Freela de design',        'Freelas',             con, 'pix'),
      (4,  220000, 0,     'Aluguel do apartamento',  'Aluguel',             null, 'boleto'),
      (9,   65000, 0,     'Condomínio',              'Condomínio',          null, 'boleto'),
      (11,  28900, 2100,  'Conta de luz',            'Energia elétrica',    null, 'pix'),
      (12,   9800, 600,   'Conta de água',           'Água e esgoto',       null, 'pix'),
      (14,  11990, 0,     'Internet fibra',          'Internet',            null, 'debito'),
      (6,   84500, 3200,  'Compra do mês',           'Supermercado',        null, 'debito'),
      (20,  31200, 1500,  'Reposição mercado',       'Supermercado',        null, 'pix'),
      (8,   25000, 1000,  'Abastecimento',           'Gasolina',            tit, 'debito'),
      (22,  23000, 0,     'Abastecimento',           'Gasolina',            con, 'pix'),
      (5,   62000, 0,     'Plano de saúde família',  'Plano de saúde',      null, 'boleto'),
      (15,   9900, 0,     'Academia',                'Academia',            tit, 'debito'),
      (16,  12000, -3000, 'Delivery fim de semana',  'Delivery',            con, 'pix'),
      (25,  18000, 2000,  'Jantar fora',             'Restaurantes',        tit, 'debito'),
      (18,  15990, 0,     'Roupa nova',              'Roupas',              con, 'pix'),
      (10,  95000, 0,     'Mensalidade escolar',     'Mensalidade',         dep, 'boleto'),
      (3,    5590, 0,     'Streaming de vídeo',      'Streaming de vídeo',  null, 'debito'),
      (3,    2190, 0,     'Streaming de música',     'Streaming de música', tit, 'debito'),
      (13,  14000, 0,     'Ração',                   'Ração',               null, 'pix')
    ) as d(dia, valor, variacao, descr, sub, dono, forma)
    join public.categories c on c.household_id = hh and c.name = d.sub
      -- prefere a subcategoria; se não existir, usa a categoria com esse nome
      and c.id = (
        select c2.id from public.categories c2
        where c2.household_id = hh and c2.name = d.sub
        order by (c2.parent_id is null) limit 1
      )
    where ref + (d.dia - 1) <= current_date;
  end loop;
end $$;

revoke execute on function public.seed_demo_data(uuid) from public, anon, authenticated;
grant execute on function public.seed_demo_data(uuid) to service_role;
