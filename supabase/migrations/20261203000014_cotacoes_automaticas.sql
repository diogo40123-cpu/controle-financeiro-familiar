-- =====================================================================
-- Cotações automáticas no servidor (mesmo com o app fechado)
--  * a cada 15 min: B3 (brapi, no horário do pregão) e cripto (CoinGecko)
--  * as respostas chegam pelo pg_net e são aplicadas a cada 2 min
--  * mudanças só de preço NÃO entram no Histórico (não poluem a auditoria)
-- =====================================================================

-- pg_net faz chamadas HTTP de dentro do banco (assíncronas)
do $$
begin
  create extension if not exists pg_net;
exception when others then
  raise notice 'pg_net indisponível (%): cotações automáticas no servidor desligadas.', sqlerrm;
end $$;

-- Pedidos em andamento (só o banco usa; fora da API)
create table app.cotacoes_pedidos (
  request_id  bigint primary key,
  tipo        text not null check (tipo in ('brapi', 'coingecko')),
  chave       text not null,
  pedido_em   timestamptz not null default now()
);

-- Símbolos de cripto -> id da CoinGecko
create table app.cripto_ids (simbolo text primary key, id text not null);
insert into app.cripto_ids values
  ('BTC','bitcoin'), ('ETH','ethereum'), ('USDT','tether'), ('USDC','usd-coin'), ('SOL','solana'), ('BNB','binancecoin'),
  ('XRP','ripple'), ('ADA','cardano'), ('DOGE','dogecoin'), ('DOT','polkadot'), ('MATIC','matic-network'),
  ('POL','polygon-ecosystem-token'), ('LINK','chainlink'), ('LTC','litecoin'), ('AVAX','avalanche-2');

-- ---------------------------------------------------------------------
-- Histórico: ignora atualizações que só mudam o preço/valor do ativo
-- ---------------------------------------------------------------------
create or replace function app.audit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  o jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  n jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end;
  r jsonb := coalesce(n, o);
  hh uuid;
  ignorar text[] := array['updated_at', 'updated_by'];
begin
  if tg_table_name = 'assets' then
    ignorar := ignorar || array['current_price', 'value_updated_at'];
  end if;
  if tg_op = 'UPDATE' and (o - ignorar) = (n - ignorar) then
    return new;
  end if;
  hh := coalesce((r ->> 'household_id')::uuid, case when tg_table_name = 'households' then (r ->> 'id')::uuid end);
  insert into public.audit_log (household_id, table_name, record_id, action, actor_id, old_data, new_data)
  values (hh, tg_table_name, coalesce(r ->> 'id', r ->> 'household_id')::uuid,
          case tg_op when 'INSERT' then 'criou' when 'UPDATE' then 'editou' else 'excluiu' end,
          app.actor(), o, n);
  return coalesce(new, old);
end $$;

-- ---------------------------------------------------------------------
-- Pedidos
-- ---------------------------------------------------------------------
create function app.cotacoes_solicitar_b3() returns int
language plpgsql security definer set search_path = '' as $$
declare r record; rid bigint; n int := 0;
begin
  -- um pedido por ticker (funciona sem token); usa o token grátis da família, se houver
  for r in
    select upper(a.ticker) as t, s.brapi_token as tok
    from public.assets a left join public.household_settings s on s.household_id = a.household_id
    where not a.archived and a.ticker is not null and a.asset_class in ('acao', 'fii', 'etf', 'bdr')
    group by upper(a.ticker), s.brapi_token
  loop
    select net.http_get(url := 'https://brapi.dev/api/quote/' || r.t || coalesce('?token=' || r.tok, ''), timeout_milliseconds := 15000) into rid;
    insert into app.cotacoes_pedidos (request_id, tipo, chave) values (rid, 'brapi', r.t);
    n := n + 1;
  end loop;
  return n;
end $$;

create function app.cotacoes_solicitar_cripto() returns int
language plpgsql security definer set search_path = '' as $$
declare ids text; rid bigint;
begin
  select string_agg(distinct c.id, ',') into ids
  from public.assets a join app.cripto_ids c on c.simbolo = upper(a.ticker)
  where not a.archived and a.asset_class = 'cripto';
  if ids is null then return 0; end if;
  select net.http_get(url := 'https://api.coingecko.com/api/v3/simple/price?ids=' || ids || '&vs_currencies=brl,usd', timeout_milliseconds := 15000) into rid;
  insert into app.cotacoes_pedidos (request_id, tipo, chave) values (rid, 'coingecko', ids);
  return 1;
end $$;

-- ---------------------------------------------------------------------
-- Respostas -> preços dos ativos
-- ---------------------------------------------------------------------
create function app.cotacoes_processar() returns int
language plpgsql security definer set search_path = '' as $$
declare
  r record; q record; j jsonb; n int := 0; k int;
begin
  perform set_config('app.sistema', 'on', true);   -- autor "Sistema"
  for r in
    select p.request_id, p.tipo, p.chave, h.status_code, h.content
    from app.cotacoes_pedidos p join net._http_response h on h.id = p.request_id
  loop
    begin
      if r.status_code = 200 then
        j := r.content::jsonb;
        if r.tipo = 'brapi' then
          for q in select upper(x ->> 'symbol') as sym, (x ->> 'regularMarketPrice')::numeric as preco
                   from jsonb_array_elements(coalesce(j -> 'results', '[]')) x
                   where jsonb_typeof(x -> 'regularMarketPrice') = 'number' loop
            update public.assets set current_price = q.preco, value_updated_at = now()
            where upper(ticker) = q.sym and asset_class in ('acao', 'fii', 'etf', 'bdr') and not archived
              and current_price is distinct from q.preco;
            get diagnostics k = row_count; n := n + k;
          end loop;
        else
          update public.assets a
          set current_price = case when a.currency = 'USD' then (j -> c.id ->> 'usd')::numeric else (j -> c.id ->> 'brl')::numeric end,
              value_updated_at = now()
          from app.cripto_ids c
          where c.simbolo = upper(a.ticker) and a.asset_class = 'cripto' and not a.archived
            and j ? c.id
            and a.current_price is distinct from (case when a.currency = 'USD' then (j -> c.id ->> 'usd')::numeric else (j -> c.id ->> 'brl')::numeric end);
          get diagnostics k = row_count; n := n + k;
        end if;
      end if;
    exception when others then
      raise notice 'cotação ignorada (%): %', r.chave, sqlerrm;
    end;
    delete from app.cotacoes_pedidos where request_id = r.request_id;
  end loop;
  delete from app.cotacoes_pedidos where pedido_em < now() - interval '1 hour';  -- sem resposta
  perform set_config('app.sistema', 'off', true);
  return n;
end $$;

revoke execute on function app.cotacoes_solicitar_b3(), app.cotacoes_solicitar_cripto(), app.cotacoes_processar() from public, authenticated;

-- ---------------------------------------------------------------------
-- Agenda (UTC): pregão 10h–18h de Brasília = 13h–21h UTC, seg a sex
-- ---------------------------------------------------------------------
do $$
begin
  perform cron.schedule('cotacoes-b3', '*/15 13-21 * * 1-5', 'select app.cotacoes_solicitar_b3()');
  perform cron.schedule('cotacoes-cripto', '*/15 * * * *', 'select app.cotacoes_solicitar_cripto()');
  perform cron.schedule('cotacoes-processar', '*/2 * * * *', 'select app.cotacoes_processar()');
exception when others then
  raise notice 'pg_cron indisponível (%): cotações automáticas no servidor não agendadas.', sqlerrm;
end $$;
