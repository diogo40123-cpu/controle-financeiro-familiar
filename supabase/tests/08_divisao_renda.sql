-- Divisão da renda
\set QUIET 1
\pset footer off
set role authenticated; set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000001';
select 'D1 cria 6 divisões' t, public.criar_divisoes_padrao() = 6;
select 'D2 rodar de novo não duplica' t, public.criar_divisoes_padrao() = 0;
select 'D3 percentuais: família + 2 adultos, 100% cada' t, count(*) = 18 and sum(percent) = 300 from income_division_targets;
select 'D4 categorias encaixadas' t, count(*) > 30 from categories where income_division_id is not null;
update income_division_targets set percent = 101 where scope_member_id is null and percent = 30;         -- ERRO esperado
insert into income_division_targets (household_id, division_id, scope_member_id, percent) select app.my_household_id(), id, (select id from members where role='dependente' limit 1), 10 from income_divisions limit 1;   -- ERRO esperado
insert into income_division_scopes (household_id, scope_member_id, base, fixed_cents) values (app.my_household_id(), null, 'fixa', 1876917);
select 'D5 renda fixa da família' t, fixed_cents = 1876917 from income_division_scopes;
set request.jwt.claim.sub = 'cccccccc-0000-0000-0000-000000000001';
select 'D6 Caio não vê divisões da A' t, count(*) = 0 from income_divisions where household_id <> app.my_household_id();
reset role;
