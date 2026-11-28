#!/usr/bin/env node
/**
 * Baixa o backup automático mais recente de cada família (feito todo dia às 03:30
 * pelo próprio banco) para a pasta backups/ deste projeto (fora do git).
 * Contém TODOS os dados da família: guarde em local seguro.
 *
 * Uso: npm run backup:baixar
 */
import { createClient } from '@supabase/supabase-js'
import { config } from 'dotenv'
import { mkdirSync, writeFileSync } from 'node:fs'

config({ path: '.env.local', quiet: true })
const admin = createClient(process.env.VITE_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const { data: familias, error } = await admin.from('households').select('id, name')
if (error) { console.error(error.message); process.exit(1) }
mkdirSync('backups', { recursive: true, mode: 0o700 })
for (const f of familias) {
  const { data } = await admin.from('auto_backups').select('created_at, data').eq('household_id', f.id).order('created_at', { ascending: false }).limit(1).maybeSingle()
  if (!data) { console.log(`• ${f.name}: ainda sem backup automático.`); continue }
  const nome = `backups/${f.name.replace(/[^\p{L}\p{N}]+/gu, '-')}-${data.created_at.slice(0, 10)}.json`
  writeFileSync(nome, JSON.stringify(data.data, null, 2), { mode: 0o600 })
  console.log(`✔ ${f.name}: ${nome}`)
}
