#!/bin/bash
# Testes do banco num PostgreSQL local descartável (simula o Supabase):
# aplica todas as migrations e roda supabase/tests/*.sql.
# Linhas "ERRO esperado" nos testes são ações que o banco DEVE recusar.
# Uso: bash scripts/testar-banco-local.sh
set -u
cd "$(dirname "$0")/.."
export PATH=/opt/homebrew/opt/postgresql@17/bin:$PATH
D=$(mktemp -d /tmp/financas-pg.XXXX)
initdb -D "$D/data" -U postgres -E UTF8 --locale=en_US.UTF-8 >/dev/null
pg_ctl -D "$D/data" -o "-p 55433 -k ''" -l "$D/log" start >/dev/null; sleep 2
P="psql -h 127.0.0.1 -p 55433 -U postgres -X -d t"
psql -h 127.0.0.1 -p 55433 -U postgres -X -qc "create database t" >/dev/null
falhas=0
$P -v ON_ERROR_STOP=1 -q -f supabase/tests/00_stub_supabase.sql >/dev/null || falhas=$((falhas+1))
for f in supabase/migrations/*.sql; do $P -v ON_ERROR_STOP=1 -q -f "$f" >/dev/null 2>"$D/err" || { echo "✖ migration $f"; cat "$D/err"; falhas=$((falhas+1)); }; done
for f in supabase/tests/[0-9][0-9]_*.sql; do
  case "$f" in *00_stub*) continue;; esac
  saida=$($P -f "$f" 2>&1)
  # cada verificação imprime "rótulo | t" (passou) ou "rótulo | f" (falhou)
  echo "$saida" | grep -E '^ *[A-Z][0-9]+ .*\| (t|f)( |$)' | while read -r l; do echo "$l" | grep -qE '\| f( |$)' && echo "✖ $l" || echo "✔ $l"; done
  falhas=$((falhas + $(echo "$saida" | grep -cE '^ *[A-Z][0-9]+ .*\| f( |$)')))
done
pg_ctl -D "$D/data" stop >/dev/null; rm -rf "$D"
echo; [ $falhas -eq 0 ] && echo "Banco: tudo certo!" || echo "Banco: $falhas problema(s)"
exit $falhas
