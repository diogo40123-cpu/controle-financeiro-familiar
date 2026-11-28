/**
 * Bloqueio do app no aparelho (PIN e/ou biometria), por cima do login.
 * - O PIN nunca é guardado: só um hash PBKDF2-SHA256 (210 mil iterações, sal aleatório).
 * - A biometria usa o autenticador do próprio aparelho (WebAuthn: Touch ID, Face ID,
 *   digital do Android). Nada sai do aparelho.
 * - 5 PINs errados seguidos encerram a sessão.
 */
const chave = (uid: string) => `cf:bloqueio:${uid}`
const ITERACOES = 210_000

export interface ConfigBloqueio { salt: string; hash: string; iter: number; credId?: string; aposMin: number; erros: number }

const b64 = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b instanceof Uint8Array ? b : new Uint8Array(b))))
const deB64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))

async function derivar(pin: string, salt: Uint8Array, iter: number) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations: iter }, k, 256)
  return b64(bits)
}

export function lerBloqueio(uid: string): ConfigBloqueio | null {
  try { return JSON.parse(localStorage.getItem(chave(uid)) ?? 'null') } catch { return null }
}
const gravar = (uid: string, c: ConfigBloqueio) => localStorage.setItem(chave(uid), JSON.stringify(c))

export function pinValido(pin: string): string | null {
  if (!/^\d{4,8}$/.test(pin)) return 'O PIN deve ter de 4 a 8 números.'
  if (/^(\d)\1+$/.test(pin) || '0123456789'.includes(pin) || '9876543210'.includes(pin)) return 'PIN muito fácil (evite 1111, 1234…).'
  return null
}

export async function definirPin(uid: string, pin: string, aposMin = 1) {
  const e = pinValido(pin); if (e) throw new Error(e)
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const atual = lerBloqueio(uid)
  gravar(uid, { salt: b64(salt), hash: await derivar(pin, salt, ITERACOES), iter: ITERACOES, credId: atual?.credId, aposMin, erros: 0 })
}

/** Compara o PIN. Devolve 'ok', 'errado' ou 'bloqueado' (5 erros). */
export async function conferirPin(uid: string, pin: string): Promise<'ok' | 'errado' | 'bloqueado'> {
  const c = lerBloqueio(uid); if (!c) return 'ok'
  const h = await derivar(pin, deB64(c.salt), c.iter)
  if (h === c.hash) { gravar(uid, { ...c, erros: 0 }); return 'ok' }
  const erros = c.erros + 1
  gravar(uid, { ...c, erros })
  return erros >= 5 ? 'bloqueado' : 'errado'
}

export function removerBloqueio(uid: string) { localStorage.removeItem(chave(uid)) }
export function definirTempo(uid: string, aposMin: number) { const c = lerBloqueio(uid); if (c) gravar(uid, { ...c, aposMin }) }

export const biometriaDisponivel = async () =>
  !!window.PublicKeyCredential && (await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable?.().catch(() => false))

/** Cadastra a biometria do aparelho (exige PIN já definido, como alternativa). */
export async function cadastrarBiometria(uid: string, email: string) {
  const c = lerBloqueio(uid); if (!c) throw new Error('Defina um PIN antes.')
  const cred = (await navigator.credentials.create({
    publicKey: {
      challenge: crypto.getRandomValues(new Uint8Array(32)),
      rp: { name: 'Finanças da Família' },
      user: { id: new TextEncoder().encode(uid), name: email, displayName: email },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
      timeout: 60_000,
    },
  })) as PublicKeyCredential | null
  if (!cred) throw new Error('Biometria não cadastrada.')
  gravar(uid, { ...c, credId: b64(cred.rawId) })
}

export async function desbloquearBiometria(uid: string): Promise<boolean> {
  const c = lerBloqueio(uid); if (!c?.credId) return false
  try {
    const r = await navigator.credentials.get({ publicKey: { challenge: crypto.getRandomValues(new Uint8Array(32)), allowCredentials: [{ id: deB64(c.credId), type: 'public-key' }], userVerification: 'required', timeout: 60_000 } })
    if (r) gravar(uid, { ...c, erros: 0 })
    return !!r
  } catch { return false }
}

export function removerBiometria(uid: string) { const c = lerBloqueio(uid); if (c) { delete c.credId; gravar(uid, c) } }
