-- Valor pelo extrato + aportes depois da data do extrato (patrimônio oculto)
\set QUIET 1
\pset footer off
set role authenticated; set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000002';
update assets set value_updated_at = '2026-05-10 15:00-03' where name = 'Ações do Beto';
insert into investment_transactions (household_id, asset_id, kind, occurred_on, amount_cents) select app.my_household_id(), id, 'aporte', '2026-06-01', 100000 from assets where name='Ações do Beto';
set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000001';
select 'X1 aporte depois do extrato soma no valor oculto' t, invested_cents = 500000 and current_cents = 600000 from hidden_patrimony();
set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000002';
insert into investment_transactions (household_id, asset_id, kind, occurred_on, amount_cents) select app.my_household_id(), id, 'resgate', '2026-06-02', 50000 from assets where name='Ações do Beto';
set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000001';
select 'X2 resgate depois do extrato subtrai' t, current_cents = 550000 from hidden_patrimony();
reset role;
