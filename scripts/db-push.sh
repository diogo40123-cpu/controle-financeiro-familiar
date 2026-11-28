#!/bin/bash
# Aplica as migrations pendentes no Supabase usando a senha do banco do .env.local.
set -euo pipefail
cd "$(dirname "$0")/.."
set -a; . ./.env.local; set +a
ENC=$(/opt/homebrew/opt/node@22/bin/node -e 'process.stdout.write(encodeURIComponent(process.env.SUPABASE_DB_PASSWORD))')
supabase db push --db-url "postgresql://postgres.$SUPABASE_PROJECT_REF:$ENC@${SUPABASE_DB_HOST:-aws-1-sa-east-1.pooler.supabase.com}:5432/postgres?sslmode=require" --yes 2>&1 \
  | grep -E "Applying|Finished|rror|up to date" | grep -vi password
