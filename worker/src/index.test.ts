import { describe, expect, it, vi } from 'vitest'
import { traiter, type Env } from './index'
import { PROMPT_EXTRACTION, PROMPT_SYSTEME } from './llm'

const CLE = 'sk-secret-ne-doit-jamais-sortir'
const ORIGINE = 'https://luc-arthur.github.io'
const corpsValide = JSON.stringify({ calculateur: 'semis', donnees: { population: 300000, pmg: 180 }, resultat: { kgParHectare: 64.8 } })

function env(autorise = true): Env {
  return {
    LLM_BASE_URL: 'http://localhost:9999/v1/',
    LLM_MODEL: 'modele-test',
    LLM_API_KEY: CLE,
    LIMITEUR: { limit: vi.fn(async () => ({ success: autorise })) },
  }
}

function requete(options: { methode?: string; origine?: string | null; corps?: string; type?: string; chemin?: string } = {}) {
  const entetes: Record<string, string> = { 'Content-Type': options.type ?? 'application/json', 'CF-Connecting-IP': '203.0.113.7' }
  if (options.origine !== null) entetes.Origin = options.origine ?? ORIGINE
  const methode = options.methode ?? 'POST'
  return new Request(`https://relais.test${options.chemin ?? '/expliquer'}`, {
    method: methode,
    headers: entetes,
    body: methode === 'POST' ? (options.corps ?? corpsValide) : undefined,
  })
}

const llmRepond = (contenu: unknown, statut = 200) =>
  vi.fn(async () => new Response(JSON.stringify(contenu), { status: statut, headers: { 'Content-Type': 'application/json' } }))

describe('relais /expliquer', () => {
  it('renvoie { texte } et envoie au LLM le prompt système, max_tokens 400 et la clé', async () => {
    const fetchLlm = llmRepond({ choices: [{ message: { content: '  Explication.  ' } }] })
    const r = await traiter(requete(), env(), fetchLlm as unknown as typeof fetch)
    expect(r.status).toBe(200)
    expect(await r.json()).toEqual({ texte: 'Explication.' })
    expect(r.headers.get('Access-Control-Allow-Origin')).toBe(ORIGINE)

    const [url, init] = fetchLlm.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('http://localhost:9999/v1/chat/completions')
    expect((init.headers as Record<string, string>).Authorization).toBe(`Bearer ${CLE}`)
    const envoye = JSON.parse(init.body as string)
    expect(envoye.max_tokens).toBe(400)
    expect(envoye.messages[0]).toEqual({ role: 'system', content: PROMPT_SYSTEME })
    expect(envoye.messages[1].content).toContain('- kgParHectare : 64.8')
  })

  it('répond au pré-vol CORS des origines autorisées seulement', async () => {
    const ok = await traiter(requete({ methode: 'OPTIONS', origine: 'http://localhost:5173' }), env())
    expect(ok.status).toBe(204)
    expect(ok.headers.get('Access-Control-Allow-Origin')).toBe('http://localhost:5173')
    const refuse = await traiter(requete({ methode: 'OPTIONS', origine: 'https://pirate.example' }), env())
    expect(refuse.status).toBe(403)
    expect(refuse.headers.get('Access-Control-Allow-Origin')).toBeNull()
  })

  it('refuse une origine inconnue ou absente (403) sans appeler le LLM', async () => {
    const fetchLlm = llmRepond({})
    expect((await traiter(requete({ origine: 'https://pirate.example' }), env(), fetchLlm as unknown as typeof fetch)).status).toBe(403)
    expect((await traiter(requete({ origine: null }), env(), fetchLlm as unknown as typeof fetch)).status).toBe(403)
    expect(fetchLlm).not.toHaveBeenCalled()
  })

  it('renvoie 429 au-delà de la limite, en limitant par IP', async () => {
    const e = env(false)
    const r = await traiter(requete(), e)
    expect(r.status).toBe(429)
    expect(e.LIMITEUR.limit).toHaveBeenCalledWith({ key: '203.0.113.7' })
  })

  it('renvoie 400 pour un corps invalide, non JSON ou trop gros', async () => {
    expect((await traiter(requete({ corps: '{"calculateur":"meteo"}' }), env())).status).toBe(400)
    expect((await traiter(requete({ type: 'text/plain' }), env())).status).toBe(400)
    expect((await traiter(requete({ corps: 'x'.repeat(5000) }), env())).status).toBe(400)
  })

  it('renvoie 404 hors de /expliquer et 405 pour une autre méthode', async () => {
    expect((await traiter(requete({ chemin: '/' }), env())).status).toBe(404)
    expect((await traiter(requete({ methode: 'GET' }), env())).status).toBe(405)
  })

  it('masque l\'erreur du fournisseur : ni réponse brute, ni clé', async () => {
    const fetchLlm = vi.fn(async () => new Response(`invalid api key ${CLE}`, { status: 401 }))
    const r = await traiter(requete(), env(), fetchLlm as unknown as typeof fetch)
    expect(r.status).toBe(502)
    const texte = await r.text()
    expect(JSON.parse(texte)).toEqual({ erreur: "Le service d'IA n'a pas pu répondre." })
    expect(texte).not.toContain(CLE)
  })

  it('renvoie 502 si le fournisseur est injoignable ou répond sans texte', async () => {
    const injoignable = vi.fn(async () => {
      throw new TypeError(`connect ECONNREFUSED localhost:9999 ${CLE}`)
    })
    const r1 = await traiter(requete(), env(), injoignable as unknown as typeof fetch)
    expect(r1.status).toBe(502)
    expect(await r1.text()).not.toContain(CLE)
    expect((await traiter(requete(), env(), llmRepond({ choices: [] }) as unknown as typeof fetch)).status).toBe(502)
  })

  it('abandonne après 20 s (504)', async () => {
    vi.useFakeTimers()
    const lent = vi.fn(
      (_url: string, init: RequestInit) =>
        new Promise<Response>((_resolve, reject) => init.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')))),
    )
    const promesse = traiter(requete(), env(), lent as unknown as typeof fetch)
    await vi.advanceTimersByTimeAsync(20_000)
    const r = await promesse
    vi.useRealTimers()
    expect(r.status).toBe(504)
  })
})

describe('relais /extraire', () => {
  const analyse = 'CTC pH 7,0 (T) : 12,8 cmolc/dm³\nSaturação por bases (V) : 46,3 %'
  const corps = (texte: string) => JSON.stringify({ texte })

  it("renvoie { v1, ctc } lus par le LLM, avec le prompt d'extraction", async () => {
    const fetchLlm = llmRepond({ choices: [{ message: { content: '{"v1": 46.3, "ctc": 12.8}' } }] })
    const r = await traiter(requete({ chemin: '/extraire', corps: corps(analyse) }), env(), fetchLlm as unknown as typeof fetch)
    expect(r.status).toBe(200)
    expect(await r.json()).toEqual({ v1: 46.3, ctc: 12.8 })
    const envoye = JSON.parse((fetchLlm.mock.calls[0] as unknown as [string, RequestInit])[1].body as string)
    expect(envoye.messages[0]).toEqual({ role: 'system', content: PROMPT_EXTRACTION })
    expect(envoye.messages[1].content).toBe(analyse)
  })

  it('remplace par null une valeur que le texte ne contient pas', async () => {
    const fetchLlm = llmRepond({ choices: [{ message: { content: '{"v1": 70, "ctc": 12.8}' } }] })
    const r = await traiter(requete({ chemin: '/extraire', corps: corps(analyse) }), env(), fetchLlm as unknown as typeof fetch)
    expect(await r.json()).toEqual({ v1: null, ctc: 12.8 })
  })

  it('applique les mêmes règles : origine, limite, texte trop long', async () => {
    expect((await traiter(requete({ chemin: '/extraire', corps: corps(analyse), origine: 'https://pirate.example' }), env())).status).toBe(403)
    expect((await traiter(requete({ chemin: '/extraire', corps: corps(analyse) }), env(false))).status).toBe(429)
    expect((await traiter(requete({ chemin: '/extraire', corps: corps('x'.repeat(2001)) }), env())).status).toBe(400)
    expect((await traiter(requete({ methode: 'OPTIONS', chemin: '/extraire' }), env())).status).toBe(204)
  })

  it('masque une erreur du fournisseur', async () => {
    const fetchLlm = vi.fn(async () => new Response(`quota ${CLE}`, { status: 429 }))
    const r = await traiter(requete({ chemin: '/extraire', corps: corps(analyse) }), env(), fetchLlm as unknown as typeof fetch)
    expect(r.status).toBe(502)
    expect(await r.text()).not.toContain(CLE)
  })
})
