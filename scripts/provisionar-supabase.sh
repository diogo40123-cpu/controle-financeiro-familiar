#!/bin/bash
# =====================================================================
# Cria e configura TUDO no Supabase, de uma vez:
#   1) projeto na região de São Paulo (senha do banco forte, gerada aqui)
#   2) .env.local com URL e chaves
#   3) configuração de login (sem cadastro aberto, senha mínima 8, etc.)
#   4) tabelas, regras de segurança e categorias (migrations)
#   5) família de TESTE com dados fictícios (--demo-rapido)
#
# Pode rodar de novo sem medo: ele reaproveita o que já foi feito.
# Uso:  bash scripts/provisionar-supabase.sh
# =====================================================================
set -uo pipefail
cd "$(dirname "$0")/.."
export PATH="/opt/homebrew/opt/node@22/bin:/opt/homebrew/bin:$PATH"
export SUPABASE_YES=1

ENV=.env.local
LOG=supabase/.temp/provisionar.log
mkdir -p supabase/.temp
: > "$LOG"

ok()   { printf '\033[32m✔ %s\033[0m\n' "$*"; echo "OK $*" >> "$LOG"; }
info() { printf '\033[36m• %s\033[0m\n' "$*"; echo "-- $*" >> "$LOG"; }
fail() { printf '\033[31m✖ %s\033[0m\n' "$*"; echo "ERRO $*" >> "$LOG"; exit 1; }

# Lê/grava variáveis no .env.local sem mostrar valores na tela
getenv() { [ -f "$ENV" ] && grep -E "^$1=" "$ENV" | tail -1 | cut -d= -f2- || true; }
setenv() {
  touch "$ENV"; chmod 600 "$ENV"
  grep -vE "^$1=" "$ENV" > "$ENV.tmp" || true
  echo "$1=$2" >> "$ENV.tmp"; mv "$ENV.tmp" "$ENV"; chmod 600 "$ENV"
}
# Extrai JSON da saída da CLI (ignora linhas de aviso antes do JSON)
json() { node -e '
  let s = require("fs").readFileSync(0, "utf8");
  const i = s.search(/[\[{]/); if (i < 0) process.exit(2);
  let d = JSON.parse(s.slice(i));
  const f = new Function("d", "return (" + process.argv[1] + ")");
  const r = f(d); if (r === undefined || r === null) process.exit(3);
  process.stdout.write(typeof r === "string" ? r : JSON.stringify(r));
' "$1"; }

# ---------------------------------------------------------------------
info "1/6 Conferindo login na CLI do Supabase…"
if ! supabase projects list -o json >/dev/null 2>>"$LOG"; then
  info "Abrindo o navegador para você autorizar…"
  supabase login || fail "Login não concluído."
fi
ok "CLI autenticada."

# ---------------------------------------------------------------------
REF=$(getenv SUPABASE_PROJECT_REF)
DBPASS=$(getenv SUPABASE_DB_PASSWORD)

if [ -z "$REF" ]; then
  info "2/6 Criando o projeto no Supabase (região São Paulo)…"
  ORGS=$(supabase orgs list -o json 2>>"$LOG") || fail "Não consegui listar suas organizações."
  echo "$ORGS" | json 'd' >> "$LOG" 2>/dev/null
  N=$(echo "$ORGS" | json '(Array.isArray(d)?d:(d.orgs||d.organizations||[])).length')
  [ "${N:-0}" -ge 1 ] || fail "Sua conta não tem organização. Crie uma em https://supabase.com/dashboard e rode de novo."
  if [ "$N" -eq 1 ]; then
    ORG=$(echo "$ORGS" | json '(()=>{const a=Array.isArray(d)?d:(d.orgs||d.organizations);return a[0].id||a[0].slug})()')
  else
    echo "Suas organizações:"
    echo "$ORGS" | json '(Array.isArray(d)?d:(d.orgs||d.organizations)).map((o,i)=>`  ${i+1}) ${o.name}`).join("\n")'; echo
    read -r -p "Número da organização: " IDX
    ORG=$(echo "$ORGS" | json "(()=>{const a=Array.isArray(d)?d:(d.orgs||d.organizations);const o=a[$((IDX-1))];return o.id||o.slug})()")
  fi
  [ -n "$DBPASS" ] || { DBPASS=$(openssl rand -hex 20); setenv SUPABASE_DB_PASSWORD "$DBPASS"; }

  OUT=$(supabase projects create "controle-financeiro" --org-id "$ORG" --db-password "$DBPASS" --region sa-east-1 -o json 2>&1)
  echo "$OUT" | grep -v -i password >> "$LOG"
  REF=$(echo "$OUT" | json 'd.ref||d.id||(d.project&&(d.project.ref||d.project.id))' 2>/dev/null)
  [ -n "$REF" ] || fail "Não consegui criar o projeto. Detalhes: $(echo "$OUT" | tail -3) — o plano grátis permite 2 projetos ativos."
  setenv SUPABASE_PROJECT_REF "$REF"
  ok "Projeto criado: $REF"
else
  ok "2/6 Projeto já existe: $REF"
fi
setenv VITE_SUPABASE_URL "https://$REF.supabase.co"

# ---------------------------------------------------------------------
info "3/6 Esperando o projeto ficar pronto e buscando as chaves (pode levar 1–3 min)…"
KEYS=""
for i in $(seq 1 60); do
  KEYS=$(supabase projects api-keys --project-ref "$REF" --reveal -o json 2>>"$LOG") && \
    echo "$KEYS" | json 'd.length' >/dev/null 2>&1 && break
  KEYS=""; sleep 5
done
[ -n "$KEYS" ] || fail "O projeto não respondeu a tempo. Rode o script de novo daqui a pouco."
ANON=$(echo "$KEYS" | json '(d.find(k=>k.name==="anon")||d.find(k=>k.type==="publishable")||{}).api_key')
SERVICE=$(echo "$KEYS" | json '(d.find(k=>k.name==="service_role")||d.find(k=>k.type==="secret")||{}).api_key')
[ -n "$ANON" ] && [ -n "$SERVICE" ] || fail "Não encontrei as chaves anon/service_role."
setenv VITE_SUPABASE_ANON_KEY "$ANON"
setenv SUPABASE_SERVICE_ROLE_KEY "$SERVICE"
ok "Chaves salvas no .env.local (arquivo privado, fora do git)."

# ---------------------------------------------------------------------
info "4/6 Ligando a pasta ao projeto e criando as tabelas…"
supabase link --project-ref "$REF" >>"$LOG" 2>&1 || info "(aviso no link; seguindo)"
PUSHED=""
for i in $(seq 1 12); do
  if supabase db push --remote="$REF" -p "$DBPASS" --yes >>"$LOG" 2>&1; then PUSHED=1; break; fi
  sleep 10
done
[ -n "$PUSHED" ] || fail "Falha ao criar as tabelas. Veja $LOG"
ok "Tabelas, regras de segurança e histórico criados."

# ---------------------------------------------------------------------
info "5/6 Aplicando a configuração de login…"
if supabase config push --remote="$REF" --yes >>"$LOG" 2>&1; then
  ok "Login configurado (sem cadastro aberto, senha mínima 8 com letras e números)."
else
  info "Não consegui aplicar a configuração de login automaticamente (detalhes em $LOG). Eu aviso o que ajustar."
fi

# ---------------------------------------------------------------------
info "6/6 Criando a família de TESTE com dados fictícios…"
if npm run -s setup:familia -- --demo-rapido >>"$LOG" 2>&1; then
  ok "Família de teste criada."
else
  grep -q "já pertence a uma família" "$LOG" && ok "Família de teste já existia." || info "Falha na família de teste (detalhes em $LOG)."
fi

echo
ok "Tudo pronto! Pode voltar para o chat e dizer \"pronto\"."
echo "FIM" >> "$LOG"
