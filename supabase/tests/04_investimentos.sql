-- Etapa 4: investimentos, privacidade, objetivos, configurações
\set QUIET 1
\pset footer off
set role authenticated; set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000002';
insert into assets (household_id, owner_member_id, asset_class, name, current_value_cents) values (app.my_household_id(), app.my_member_id(), 'acao', 'Ações do Beto', 500000);
insert into investment_transactions (household_id, asset_id, kind, occurred_on, amount_cents) select app.my_household_id(), id, 'aporte', '2026-05-10', 400000 from assets where name='Ações do Beto';
select 'N1 mês de referência e dono copiados' t, ref_month = '2026-05-01' and owner_member_id = app.my_member_id() from investment_transactions;
set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000001';
insert into assets (household_id, asset_class, name, index_type, rate, maturity_on, is_emergency) values (app.my_household_id(), 'renda_fixa', 'CDB 110% CDI', 'pos_cdi', 110, '2028-05-10', true);
select 'N2 Ana não vê ativo privado do Beto' t, count(*) = 0 from assets where name='Ações do Beto';
select 'N4 patrimônio oculto soma' t, invested_cents = 400000 and current_cents = 500000 from hidden_patrimony();
insert into goals (household_id, name, target_cents, linked_asset_ids) select app.my_household_id(), 'Reserva', 3000000, array[(select id from assets where name='CDB 110% CDI')];
insert into goals (household_id, name, target_cents, linked_asset_ids) select app.my_household_id(), 'X', 100, array[gen_random_uuid()];   -- ERRO esperado
insert into market_rates (household_id, code, ref_month, value) values (app.my_household_id(), 'CDI', '2026-10-15', 1.07);              -- ERRO esperado
update household_settings set expected_cdi_aa = 13.5;
select 'N6 configurações editáveis (histórico ok)' t, expected_cdi_aa = 13.5 from household_settings;
reset role;
