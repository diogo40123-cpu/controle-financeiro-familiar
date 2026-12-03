-- Etapa 1: famílias, privacidade, histórico, integridade
\set QUIET 1
\pset footer off
insert into auth.users values
 ('aaaaaaaa-0000-0000-0000-000000000001','titular@x'),('aaaaaaaa-0000-0000-0000-000000000002','conjuge@x'),
 ('cccccccc-0000-0000-0000-000000000001','outro1@x'),('cccccccc-0000-0000-0000-000000000002','outro2@x');
select public.setup_household('Família A','aaaaaaaa-0000-0000-0000-000000000001','Ana','aaaaaaaa-0000-0000-0000-000000000002','Beto') as hh_a \gset
select public.setup_household('Família C','cccccccc-0000-0000-0000-000000000001','Caio','cccccccc-0000-0000-0000-000000000002','Duda') as hh_c \gset
select public.seed_demo_data(:'hh_a');
select public.seed_demo_data(:'hh_c');
select 'T0 categorias por família (>100)' t, bool_and(n > 100) from (select count(*) n from categories group by household_id) x;
set role authenticated; set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000001';
select 'T2 Ana vê 1 família' t, count(*) = 1 from households;
select 'T3 Ana não vê categorias de C' t, count(*) = 0 from categories where household_id = :'hh_c';
update members set share_personal = false where role = 'conjuge';                                  -- ERRO esperado
insert into transactions(household_id,kind,occurred_on,amount_cents,category_id)
  select :'hh_c','despesa',current_date,100,id from categories where household_id=:'hh_a' and kind='despesa' limit 1;  -- ERRO esperado
insert into transactions(household_id,kind,occurred_on,amount_cents,category_id)
  select :'hh_a','despesa',current_date,100,id from categories where name='Freelas' limit 1;     -- ERRO esperado
insert into transactions(household_id,kind,occurred_on,amount_cents,category_id,created_by,owner_member_id)
  select :'hh_a','despesa',current_date,1234,c.id,'aaaaaaaa-0000-0000-0000-000000000002',null from categories c where name='Feira' limit 1;
select 'T4 created_by carimbado = Ana' t, created_by = 'aaaaaaaa-0000-0000-0000-000000000001' from transactions where amount_cents=1234;
update transactions set amount_cents = 4321 where amount_cents = 1234;
select 'T5 histórico criou+editou' t, string_agg(action, ',' order by id) = 'criou,editou' from audit_log where record_id = (select id from transactions where amount_cents=4321);
reset role;
insert into categories(household_id,parent_id,module,name) select :'hh_a', (select id from categories where household_id=:'hh_c' limit 1), 'casa', 'Intrusa';  -- ERRO esperado
set role authenticated; set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000002';
select count(*) as total_beto from transactions \gset
update members set share_personal = false where user_id = auth.uid();
set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000001';
select 'T7 Ana vê menos lançamentos' t, count(*) < :total_beto from transactions;
select 'T8 Ana não vê tx do Beto' t, count(*) = 0 from transactions t join members m on m.id=t.owner_member_id where m.role='conjuge';
select 'T9 nem no histórico' t, count(*) = 0 from audit_log where table_name='transactions' and new_data->>'description'='Freela de design';
update transactions set amount_cents = 1 where description = 'Freela de design';
set request.jwt.claim.sub = 'cccccccc-0000-0000-0000-000000000001';
select 'T11 Caio não vê nada da A' t, (select count(*) from transactions where household_id = :'hh_a') + (select count(*) from audit_log where household_id = :'hh_a') + (select count(*) from members where household_id = :'hh_a') = 0;
set role anon;
select count(*) from transactions;                                                                  -- ERRO esperado
set role authenticated;
select public.setup_household('hack','cccccccc-0000-0000-0000-000000000001','x','cccccccc-0000-0000-0000-000000000002','y');  -- ERRO esperado
reset role;
select 'T14 freela do Beto intacto' t, bool_and(amount_cents > 1) from transactions where description='Freela de design' and household_id=:'hh_a';
