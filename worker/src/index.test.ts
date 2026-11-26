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
    // Chaque donnée arrive avec son libellé, son unité et la formule du calculateur
    expect(envoye.messages[1].content).toContain('- Semences à prévoir (kg/ha) : 64,8')
    expect(envoye.messages[1].content).toContain('- Population visée (plantes/ha) : 300')
    expect(envoye.messages[1].content).toContain('Formule utilisée : kg/ha = (plantes/ha × PMG)')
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

  it('signale un fournisseur saturé (503) sans exposer sa réponse', async () => {
    const fetchLlm = vi.fn(async () => new Response(`quota ${CLE}`, { status: 429 }))
    const r = await traiter(requete({ chemin: '/extraire', corps: corps(analyse) }), env(), fetchLlm as unknown as typeof fetch)
    expect(r.status).toBe(503)
    expect(await r.text()).not.toContain(CLE)
  })
})

// Cas tirés du test réel sur FreeLLMAPI (24/11/2026)
describe('réponses réelles de modèles', () => {
  const choix = (content: string, finish_reason = 'stop') => llmRepond({ choices: [{ message: { content }, finish_reason }] })

  it("refuse une explication coupée par max_tokens (raisonnement qui déborde)", async () => {
    // Ce que la route « auto » a renvoyé : le brouillon du modèle, en anglais, coupé net
    const brouillon = 'We need to explain in simple terms, max 120 words, what the result means. Let me count the words'
    const r = await traiter(requete(), env(), choix(brouillon, 'length') as unknown as typeof fetch)
    expect(r.status).toBe(502)
    expect(await r.json()).toEqual({ erreur: "Réponse incomplète du service d'IA : réessayez." })
  })

  it('retire un bloc <think> et ne garde que la réponse', async () => {
    const r = await traiter(requete(), env(), choix('<think>Je dois expliquer…</think>\n\nIl faut 64,8 kg/ha.') as unknown as typeof fetch)
    expect(await r.json()).toEqual({ texte: 'Il faut 64,8 kg/ha.' })
  })

  it("refuse une réponse qui n'est qu'un raisonnement jamais refermé", async () => {
    const r = await traiter(requete(), env(), choix('<think>Je dois expliquer le semis, voyons') as unknown as typeof fetch)
    expect(r.status).toBe(502)
  })

  it('lit le JSON d\'extraction même avec une virgule décimale (mistral-small : « 9,4 »)', async () => {
    const tableau = 'Prof. | pH | T | V%\n0-20 | 5,6 | 9,4 | 58'
    const r = await traiter(
      requete({ chemin: '/extraire', corps: JSON.stringify({ texte: tableau }) }),
      env(),
      choix('{"v1": 58, "ctc": 9,4}') as unknown as typeof fetch,
    )
    expect(await r.json()).toEqual({ v1: 58, ctc: 9.4 })
  })

  it("garde le JSON d'extraction même si la réponse est coupée après lui", async () => {
    const r = await traiter(
      requete({ chemin: '/extraire', corps: JSON.stringify({ texte: 'V 46,3 % ; T 12,8' }) }),
      env(),
      choix('{"v1": 46.3, "ctc": 12.8} Explication : la satu', 'length') as unknown as typeof fetch,
    )
    expect(await r.json()).toEqual({ v1: 46.3, ctc: 12.8 })
  })
})

// FreeLLMAPI, route « auto » (26/11/2026) : le raisonnement est recopié au début de content
describe('raisonnement recopié dans content', () => {
  const reponse = (content: string, reasoning: string, finish_reason = 'stop') =>
    llmRepond({ choices: [{ message: { content, reasoning }, finish_reason }] })
  const raisonnement = 'We need to parse the table. The header row: Prof. | pH | T | V%.'

  it('ne garde que ce qui suit le raisonnement', async () => {
    const r = await traiter(requete(), env(), reponse(`${raisonnement}\n\nIl faut 64,8 kg/ha.`, raisonnement) as unknown as typeof fetch)
    expect(await r.json()).toEqual({ texte: 'Il faut 64,8 kg/ha.' })
  })

  it("n'affiche rien quand content n'est que le raisonnement", async () => {
    const r = await traiter(requete(), env(), reponse(raisonnement, raisonnement) as unknown as typeof fetch)
    expect(r.status).toBe(502)
  })

  it("trouve le JSON d'extraction après le raisonnement, sans lire les nombres du raisonnement", async () => {
    const texte = 'Prof. | pH | T | V%\n0-20 | 5,6 | 9,4 | 58'
    const avecJson = `${raisonnement} {"v1": 5.6, "ctc": 0}`
    const r = await traiter(
      requete({ chemin: '/extraire', corps: JSON.stringify({ texte }) }),
      env(),
      reponse(`${avecJson}\n{"v1": 58, "ctc": 9.4}`, avecJson) as unknown as typeof fetch,
    )
    expect(await r.json()).toEqual({ v1: 58, ctc: 9.4 })
  })
})
