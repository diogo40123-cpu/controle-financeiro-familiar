-- Importação de fatura e totais ocultos
\set QUIET 1
\pset footer off
set role authenticated; set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000001';
select public.invoice_id_for((select id from cards where name='Cartão Ana'), '2027-06-01') as inv \gset
insert into transactions (household_id, kind, occurred_on, amount_cents, description, category_id, card_id, invoice_id)
  select app.my_household_id(), 'despesa', '2026-01-15', 5000, 'Parcela importada 7/10', (select id from categories where name='Feira'), (select id from cards where name='Cartão Ana'), :'inv';
select 'I1 importada na fatura escolhida' t, i.closing_date = '2027-06-10' from transactions t join invoices i on i.id=t.invoice_id where t.description='Parcela importada 7/10';
select 'H1 totais ocultos do Beto (só somas)' t, count(*) > 0 and sum(total_cents) > 0 from hidden_totals('2000-01-01','2100-01-01');
set request.jwt.claim.sub = 'cccccccc-0000-0000-0000-000000000001';
select public.invoice_id_for((select id from public.cards where name='Cartão Ana' limit 1), '2027-06-01');   -- ERRO esperado
reset role;
