-- Etapa 7: restauração de backup e backup automático
\set QUIET 1
\pset footer off
set role authenticated; set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000001';
create temp table antes as select (select count(*) from transactions) tx, (select count(*) from cards) cards, (select count(*) from invoices where paid_on is not null) pagas, (select count(*) from assets) assets, (select count(*) from goals) goals;
create temp table bk as select jsonb_build_object('formato','financas-familia-backup',
 'categories',(select jsonb_agg(to_jsonb(x)) from categories x),'members',(select jsonb_agg(to_jsonb(x)) from members x),
 'cards',(select jsonb_agg(to_jsonb(x)) from cards x),'invoices',(select jsonb_agg(to_jsonb(x)) from invoices x),
 'recurring_rules',(select jsonb_agg(to_jsonb(x)) from recurring_rules x),'transactions',(select jsonb_agg(to_jsonb(x)) from transactions x),
 'budgets',(select jsonb_agg(to_jsonb(x)) from budgets x),'assets',(select jsonb_agg(to_jsonb(x)) from assets x),
 'investment_transactions',(select jsonb_agg(to_jsonb(x)) from investment_transactions x),'goals',(select jsonb_agg(to_jsonb(x)) from goals x),
 'household_settings',(select to_jsonb(x) from household_settings x)) as j;
select public.restore_backup((select j from bk)) is not null as restaurou;
select 'B3 igual ao antes' t, (select count(*) from transactions) = a.tx and (select count(*) from cards) = a.cards and (select count(*) from invoices where paid_on is not null) = a.pagas and (select count(*) from assets) = a.assets and (select count(*) from goals) = a.goals from antes a;
select public.restore_backup('{"formato":"outro"}');                                               -- ERRO esperado
reset role;
select 'B4 ocultos do Beto continuam' t, count(*) > 0 from transactions t join members m on m.id=t.owner_member_id where m.role='conjuge' and m.user_id = 'aaaaaaaa-0000-0000-0000-000000000002';
select app.backup_diario();
select 'B5 backup diário gravado' t, count(*) > 0 and bool_and(data ? 'transactions') from auto_backups;
set role authenticated;
select count(*) from auto_backups;                                                                  -- ERRO esperado
reset role;
