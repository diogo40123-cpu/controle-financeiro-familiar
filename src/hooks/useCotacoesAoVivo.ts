/**
 * Cotações ao vivo enquanto a tela de Investimentos está aberta.
 *  - Cripto: transmissão da Binance (WebSocket), atualizada a cada segundo.
 *  - B3: brapi a cada 1 min no pregão (15 min fora dele).
 *  - Pausa quando a aba fica escondida; volta e busca na hora ao reaparecer.
 *  - Grava o preço no banco no máximo a cada 5 min por ativo (não entra no Histórico).
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '@/lib/supabase'
import type { Asset, HouseholdSettings } from '@/lib/types'
import {
  deveGravar, ehB3, ehCripto, intervaloB3, lerBrapi, lerMiniTicker, precoCripto, urlBinance, type Cotacao,
} from '@/lib/cotacoesAoVivo'

export type EstadoFonte = 'desligado' | 'conectando' | 'ok' | 'erro'
export interface CotacoesAoVivo {
  /** cotação por id do ativo */
  porAtivo: Map<string, Cotacao>
  b3: EstadoFonte
  cripto: EstadoFonte
  ultimaEm: number | null
}

const CHAVE = 'cotacoes-ao-vivo'
export function useAutoCotacoes(): [boolean, (v: boolean) => void] {
  const [on, setOn] = useState(() => { try { return localStorage.getItem(CHAVE) !== 'off' } catch { return true } })
  return [on, (v) => { setOn(v); try { localStorage.setItem(CHAVE, v ? 'on' : 'off') } catch { /* sem armazenamento */ } }]
}

function useVisivel() {
  const [v, setV] = useState(() => typeof document === 'undefined' || !document.hidden)
  useEffect(() => {
    const f = () => setV(!document.hidden)
    document.addEventListener('visibilitychange', f)
    return () => document.removeEventListener('visibilitychange', f)
  }, [])
  return v
}

export function useCotacoesAoVivo(assets: Asset[], settings: HouseholdSettings | null, ligado: boolean): CotacoesAoVivo {
  const visivel = useVisivel()
  const ativo = ligado && visivel
  const ativos = useMemo(() => assets.filter((a) => !a.archived), [assets])

  const tickersB3 = useMemo(() => [...new Set(ativos.filter(ehB3).map((a) => a.ticker!.toUpperCase()))].sort().join(','), [ativos])
  const tickersCripto = useMemo(() => [...new Set(ativos.filter(ehCripto).map((a) => a.ticker!.toUpperCase()))].sort().join(','), [ativos])
  const token = settings?.brapi_token || ''

  const [b3, setB3] = useState<Map<string, Cotacao>>(new Map())
  const [estB3, setEstB3] = useState<EstadoFonte>('desligado')
  const [pares, setPares] = useState<Map<string, { ultimo: number; abertura: number }>>(new Map())
  const [paresEm, setParesEm] = useState<number | null>(null)
  const [estCripto, setEstCripto] = useState<EstadoFonte>('desligado')

  // ---------------- B3 (brapi) ----------------
  useEffect(() => {
    if (!ativo || !tickersB3) { setEstB3('desligado'); return }
    let vivo = true
    let timer: ReturnType<typeof setTimeout> | undefined
    const ctrl = new AbortController()
    const lista = tickersB3.split(',')
    const tk = token ? `?token=${encodeURIComponent(token)}` : ''
    const buscar = async (lote: string[]) => {
      const r = await fetch(`https://brapi.dev/api/quote/${lote.join(',')}${tk}`, { signal: ctrl.signal })
      if (!r.ok) throw new Error(`HTTP ${r.status}`)
      return lerBrapi(await r.json())
    }
    const rodar = async () => {
      setEstB3((e) => (e === 'ok' ? e : 'conectando'))
      let res = new Map<string, Cotacao>()
      try {
        res = await buscar(lista)
      } catch {
        // alguns planos aceitam só 1 ticker por chamada: tenta um a um
        for (const t of lista) {
          if (!vivo) return
          try { (await buscar([t])).forEach((v, k) => res.set(k, v)) } catch { /* segue */ }
        }
      }
      if (!vivo) return
      if (res.size) { setB3((ant) => new Map([...ant, ...res])); setEstB3('ok') } else setEstB3('erro')
      timer = setTimeout(rodar, intervaloB3(new Date()))
    }
    rodar()
    return () => { vivo = false; ctrl.abort(); if (timer) clearTimeout(timer) }
  }, [ativo, tickersB3, token])

  // ---------------- Cripto (Binance) ----------------
  useEffect(() => {
    const url = tickersCripto ? urlBinance(tickersCripto.split(',')) : null
    if (!ativo || !url || typeof WebSocket === 'undefined') { setEstCripto('desligado'); return }
    let vivo = true
    let ws: WebSocket | null = null
    let tentativas = 0
    let religar: ReturnType<typeof setTimeout> | undefined
    const buffer = new Map<string, { ultimo: number; abertura: number }>()
    let sujo = false
    // aplica no máximo 1x por segundo (evita redesenhar a tela a cada mensagem)
    const pulso = setInterval(() => {
      if (!sujo) return
      sujo = false
      setPares(new Map(buffer)); setParesEm(Date.now())
    }, 1000)
    const abrir = () => {
      setEstCripto((e) => (e === 'ok' ? e : 'conectando'))
      ws = new WebSocket(url)
      ws.onopen = () => { tentativas = 0 }
      ws.onmessage = (ev) => {
        const m = lerMiniTicker(String(ev.data))
        if (!m) return
        buffer.set(m.par, { ultimo: m.ultimo, abertura: m.abertura }); sujo = true
        setEstCripto('ok')
      }
      ws.onclose = () => {
        if (!vivo) return
        setEstCripto('erro')
        tentativas++
        religar = setTimeout(abrir, Math.min(30_000, 2000 * 2 ** Math.min(tentativas - 1, 4)))
      }
      ws.onerror = () => { try { ws?.close() } catch { /* já fechado */ } }
    }
    abrir()
    return () => {
      vivo = false
      clearInterval(pulso)
      if (religar) clearTimeout(religar)
      if (ws) { ws.onclose = null; ws.onmessage = null; try { ws.close() } catch { /* ok */ } }
    }
  }, [ativo, tickersCripto])

  // ---------------- Cotação por ativo ----------------
  const porAtivo = useMemo(() => {
    const out = new Map<string, Cotacao>()
    for (const a of ativos) {
      if (ehB3(a)) { const c = b3.get(a.ticker!.toUpperCase()); if (c) out.set(a.id, c) }
      else if (ehCripto(a) && pares.size) { const c = precoCripto(a, pares, paresEm ?? Date.now()); if (c) out.set(a.id, c) }
    }
    return out
  }, [ativos, b3, pares, paresEm])

  // ---------------- Grava no banco (no máx. a cada 5 min por ativo) ----------------
  const gravados = useRef(new Map<string, { preco: number; em: number }>())
  useEffect(() => {
    if (!ligado) return
    const agora = Date.now()
    porAtivo.forEach((c, id) => {
      const a = ativos.find((x) => x.id === id)
      if (!a) return
      const g = gravados.current.get(id)
      const precoGravado = g?.preco ?? (a.current_price != null ? Number(a.current_price) : null)
      if (!deveGravar(c.preco, precoGravado, g?.em, agora)) return
      gravados.current.set(id, { preco: c.preco, em: agora })
      supabase.from('assets').update({ current_price: c.preco, value_updated_at: new Date(agora).toISOString() }).eq('id', id)
        .then(({ error }) => { if (error) gravados.current.delete(id) })
    })
  }, [porAtivo, ativos, ligado])

  const ultimaEm = porAtivo.size ? Math.max(...[...porAtivo.values()].map((c) => c.em)) : null
  return {
    porAtivo,
    b3: tickersB3 ? (ativo ? estB3 : 'desligado') : 'desligado',
    cripto: tickersCripto ? (ativo ? estCripto : 'desligado') : 'desligado',
    ultimaEm,
  }
}
