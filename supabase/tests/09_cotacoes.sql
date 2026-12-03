-- Cotações automáticas no servidor (pg_net simulado)
\set QUIET 1
\pset footer off
set role authenticated; set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000001';
insert into assets (household_id, asset_class, name, ticker, current_price) values (app.my_household_id(), 'acao', 'Petrobras', 'PETR4', 30);
insert into assets (household_id, asset_class, name, ticker, currency) values (app.my_household_id(), 'cripto', 'Bitcoin', 'BTC', 'BRL');
insert into assets (household_id, asset_class, name, ticker, currency) values (app.my_household_id(), 'cripto', 'Bitcoin em US$', 'BTC', 'USD');
reset role;
select 'C1 um pedido por ticker da B3' t, app.cotacoes_solicitar_b3() = 1;
select 'C2 um pedido para todas as cripto' t, app.cotacoes_solicitar_cripto() = 1;
select 'C3 endereços certos' t, bool_or(content like 'https://brapi.dev/api/quote/PETR4%') and bool_or(content like '%coingecko%ids=bitcoin%') from net._http_response;
update net._http_response set status_code = 200, content = '{"results":[{"symbol":"PETR4","regularMarketPrice":41.37,"regularMarketChangePercent":-1.05}]}' where content like '%brapi.dev/api/quote/PETR4%';
update net._http_response set status_code = 200, content = '{"bitcoin":{"brl":300000.5,"usd":53600}}' where content like '%coingecko%';
select 'C4 três ativos atualizados' t, app.cotacoes_processar() = 3;
select 'C5 preços aplicados (R$ e US$)' t,
  (select current_price from assets where name='Petrobras') = 41.37
  and (select current_price from assets where name='Bitcoin') = 300000.5
  and (select current_price from assets where name='Bitcoin em US$') = 53600;
select 'C6 pedidos limpos' t, count(*) = 0 from app.cotacoes_pedidos;
select 'C7 histórico NÃO registra mudança de preço' t, count(*) = 0 from audit_log where table_name='assets' and action='editou' and new_data->>'ticker' in ('PETR4','BTC');
select app.cotacoes_solicitar_b3();
update net._http_response set status_code = 200, content = 'não é json' where status_code is null and content like 'https://brapi%';
select 'C9 resposta inválida não quebra nem muda preço' t, app.cotacoes_processar() = 0 and (select current_price from assets where name='Petrobras') = 41.37;
set role authenticated; set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000001';
select app.cotacoes_processar();                                                                     -- ERRO esperado (só o servidor)
update assets set name = 'Petrobras PN' where ticker = 'PETR4';
reset role;
select 'C10 mudança de nome continua no histórico' t, count(*) = 1 from audit_log where table_name='assets' and action='editou' and new_data->>'name'='Petrobras PN';
