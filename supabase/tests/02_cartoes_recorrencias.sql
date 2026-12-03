-- Etapa 2: faturas, parcelas, recorrências, orçamentos, privacidade nas faturas, comprovantes
\set QUIET 1
\pset footer off
select 'F1 compra antes do fechamento' t, closing_date = '2027-03-10' and due_date = '2027-03-17' from app.invoice_dates(10,17,'2027-03-05');
select 'F2 compra no dia do fechamento vai para a próxima' t, closing_date = '2027-04-10' from app.invoice_dates(10,17,'2027-03-10');
select 'F3 vencimento antes do fechamento' t, closing_date = '2027-02-25' and due_date = '2027-03-05' from app.invoice_dates(25,5,'2027-01-26');
select 'F4 fecha dia 31 em fevereiro' t, closing_date = '2027-02-28' from app.invoice_dates(31,10,'2027-02-15');
select 'F5 dezembro vira o ano' t, closing_date = '2027-01-05' and due_date = '2027-01-12' from app.invoice_dates(5,12,'2026-12-20');
set role authenticated; set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000001';
insert into cards (household_id, owner_member_id, name, last4, limit_cents, closing_day, due_day) select app.my_household_id(), app.my_member_id(), 'Cartão Ana', '1234', 500000, 10, 17;
insert into cards (household_id, name, last4, closing_day, due_day) select app.my_household_id(), 'X', '1234567812345678', 1, 2;   -- ERRO esperado
insert into transactions (household_id, kind, occurred_on, amount_cents, description, category_id, card_id, installment_group_id, installment_number, installment_total, owner_member_id)
select app.my_household_id(), 'despesa', ('2027-03-09'::date + make_interval(months => n-1))::date, 10000, 'Geladeira', (select id from categories where name='Móveis e eletros'), (select id from cards where name='Cartão Ana'), '11111111-1111-1111-1111-111111111111', n, 3, app.my_member_id()
from generate_series(1,3) n;
select 'P1 parcelas em 3 faturas' t, count(distinct invoice_id) = 3 from transactions where installment_group_id='11111111-1111-1111-1111-111111111111';
select 'P2 forma = cartão' t, bool_and(payment_method='cartao_credito') from transactions where installment_group_id='11111111-1111-1111-1111-111111111111';
insert into transactions (household_id, kind, occurred_on, amount_cents, category_id, card_id) select app.my_household_id(),'receita',current_date,100,(select id from categories where name='Freelas'),(select id from cards limit 1);  -- ERRO esperado
insert into transactions (household_id, kind, occurred_on, amount_cents, category_id, payment_method) select app.my_household_id(),'despesa',current_date,100,(select id from categories where name='Feira'),'cartao_credito';  -- ERRO esperado
update transactions set occurred_on = '2027-03-11' where installment_group_id='11111111-1111-1111-1111-111111111111' and installment_number=1;
select 'P3 mudar a data move de fatura' t, i.closing_date = '2027-04-10' from transactions t join invoices i on i.id=t.invoice_id where installment_group_id='11111111-1111-1111-1111-111111111111' and installment_number=1;
update invoices set due_date = '2030-01-01';                                                       -- ERRO esperado
update invoices set paid_on = current_date where closing_date = '2027-04-10';
select 'P4 fatura paga' t, count(*) = 1 from invoices where paid_on is not null;
insert into recurring_rules (household_id, kind, description, amount_cents, category_id, day_of_month, start_on)
  select app.my_household_id(), 'despesa', 'Internet', 11990, (select id from categories where name='Internet'), 31, (date_trunc('month', current_date) - interval '1 month')::date;
select 'R1 gera recorrências' t, public.generate_recurring() > 0;
select 'R2 rodar de novo não duplica' t, public.generate_recurring() = 0;
select 'R3 geradas a confirmar, autor Sistema' t, bool_and(created_by is null) from transactions where pending_confirmation;
insert into budgets (household_id, category_id, amount_cents) select app.my_household_id(), (select id from categories where name='Moradia'), 300000;
insert into budgets (household_id, category_id, amount_cents) select app.my_household_id(), (select id from categories where name='Freelas'), 100;   -- ERRO esperado
set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000002';   -- Beto (privado) compra no cartão da Ana
insert into transactions (household_id, kind, occurred_on, amount_cents, description, category_id, card_id, owner_member_id)
  select app.my_household_id(), 'despesa', '2027-03-05', 7777, 'Presente secreto', (select id from categories where name='Presentes'), (select id from cards where name='Cartão Ana'), app.my_member_id();
set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000001';
select 'V1 Ana não vê a compra do Beto' t, count(*) = 0 from transactions where description='Presente secreto';
select 'V2 mas a fatura soma (oculto 7777)' t, total_cents = 7777 and hidden_cents = 7777 from invoice_totals() where closing_date='2027-03-10';
update transactions set attachment_path = app.my_household_id()||'/nota.pdf' where installment_group_id='11111111-1111-1111-1111-111111111111' and installment_number=2;
insert into storage.objects (bucket_id, name) values ('comprovantes', app.my_household_id()||'/nota.pdf');
insert into storage.objects (bucket_id, name) values ('comprovantes', 'outra-familia/x.pdf');       -- ERRO esperado
select 'S1 Ana vê o comprovante dela' t, count(*) = 1 from storage.objects;
set request.jwt.claim.sub = 'cccccccc-0000-0000-0000-000000000001';
select 'S2 Caio não vê' t, count(*) = 0 from storage.objects;
reset role;
