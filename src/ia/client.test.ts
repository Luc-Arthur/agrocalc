import { afterEach, describe, expect, it, vi } from 'vitest'
import { arrondir, arrondirAuto, DELAI_MAX_MS, expliquer, extraireAnalyse, MESSAGES, urlIA } from './client'

const URL_IA = 'https://relais.test/'
const donnees = { v1: 40, v2: 70, ctc: 10, prnt: 80 }
const resultat = { tHa: 3.75 }

const repond = (corps: unknown, statut = 200) =>
  vi.fn(async () => new Response(JSON.stringify(corps), { status: statut, headers: { 'Content-Type': 'application/json' } }))

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('expliquer', () => {
  it('appelle {VITE_IA_URL}/expliquer et renvoie le texte', async () => {
    const fetchFn = repond({ texte: '  Le sol est acide.  ' })
    const texte = await expliquer('chaulage', donnees, resultat, { url: URL_IA, fetchFn: fetchFn as unknown as typeof fetch })
    expect(texte).toBe('Le sol est acide.')
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://relais.test/expliquer')
    expect(init.method).toBe('POST')
    expect(JSON.parse(init.body as string)).toEqual({ calculateur: 'chaulage', donnees, resultat })
  })

  it('n\'envoie que des nombres finis', async () => {
    const fetchFn = repond({ texte: 'ok' })
    await expliquer('chaulage', { ...donnees, vide: Number.NaN }, { tHa: 3.75, infini: Infinity }, { url: URL_IA, fetchFn: fetchFn as unknown as typeof fetch })
    const corps = JSON.parse((fetchFn.mock.calls[0] as unknown as [string, RequestInit])[1].body as string)
    expect(corps.donnees).toEqual(donnees)
    expect(corps.resultat).toEqual({ tHa: 3.75 })
  })

  it('signale « trop de demandes » sur un 429', async () => {
    await expect(expliquer('chaulage', donnees, resultat, { url: URL_IA, fetchFn: repond({ erreur: 'x' }, 429) as unknown as typeof fetch })).rejects.toThrow(MESSAGES.tropDeDemandes)
  })

  it('signale un service indisponible sur une erreur serveur ou une réponse sans texte', async () => {
    for (const fetchFn of [repond({ erreur: 'x' }, 502), repond({ erreur: 'x' }, 400), repond({ autre: 1 }), repond({ texte: '   ' })]) {
      await expect(expliquer('chaulage', donnees, resultat, { url: URL_IA, fetchFn: fetchFn as unknown as typeof fetch })).rejects.toThrow(MESSAGES.indisponible)
    }
  })

  it('signale un service injoignable si fetch échoue', async () => {
    const fetchFn = vi.fn(async () => {
      throw new TypeError('Failed to fetch')
    })
    await expect(expliquer('chaulage', donnees, resultat, { url: URL_IA, fetchFn: fetchFn as unknown as typeof fetch })).rejects.toThrow(MESSAGES.injoignable)
  })

  it('signale « hors ligne » sans appeler le réseau', async () => {
    vi.stubGlobal('navigator', { onLine: false })
    const fetchFn = repond({ texte: 'ok' })
    await expect(expliquer('chaulage', donnees, resultat, { url: URL_IA, fetchFn: fetchFn as unknown as typeof fetch })).rejects.toThrow(MESSAGES.horsLigne)
    expect(fetchFn).not.toHaveBeenCalled()
  })

  it('abandonne après 25 s', async () => {
    vi.useFakeTimers()
    const lent = vi.fn(
      (_url: string, init: RequestInit) =>
        new Promise<Response>((_resolve, reject) => init.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')))),
    )
    const promesse = expliquer('chaulage', donnees, resultat, { url: URL_IA, fetchFn: lent as unknown as typeof fetch })
    const attente = expect(promesse).rejects.toThrow(MESSAGES.tropLong)
    await vi.advanceTimersByTimeAsync(DELAI_MAX_MS)
    await attente
  })

  it('refuse de partir sans URL configurée', async () => {
    await expect(expliquer('chaulage', donnees, resultat, { url: '  ' })).rejects.toThrow(MESSAGES.nonConfigure)
  })
})

describe('urlIA et arrondir', () => {
  it('nettoie l\'URL et considère une valeur vide comme absente', () => {
    expect(urlIA('https://agrocalc-ia.exemple.workers.dev//')).toBe('https://agrocalc-ia.exemple.workers.dev')
    expect(urlIA('')).toBeUndefined()
    // Sans argument, urlIA lit VITE_IA_URL : on le vide pour ne pas dépendre d'un .env.local
    vi.stubEnv('VITE_IA_URL', '')
    expect(urlIA(undefined)).toBeUndefined()
  })

  it('arrondit comme à l\'écran', () => {
    expect(arrondir(64.8259, 1)).toBe(64.8)
    expect(arrondir(16.2, 0)).toBe(16)
  })

  it('arrondit les conversions comme formaterAuto', () => {
    expect(arrondirAuto(24_200.4)).toBe(24_200)
    expect(arrondirAuto(242.46)).toBe(242.5)
    expect(arrondirAuto(2.4249)).toBe(2.42)
    expect(arrondirAuto(0.041_322)).toBe(0.0413)
  })
})

describe('extraireAnalyse', () => {
  const analyse = 'CTC pH 7,0 (T) : 12,8 cmolc/dm³ — V : 46,3 %'

  it('appelle {VITE_IA_URL}/extraire avec le texte et renvoie les valeurs', async () => {
    const fetchFn = repond({ v1: 46.3, ctc: 12.8 })
    expect(await extraireAnalyse(analyse, { url: URL_IA, fetchFn: fetchFn as unknown as typeof fetch })).toEqual({ v1: 46.3, ctc: 12.8 })
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://relais.test/extraire')
    expect(JSON.parse(init.body as string)).toEqual({ texte: analyse })
  })

  it("renvoie null pour une valeur absente, hors plage ou qui n'est pas un nombre", async () => {
    for (const [reponse, attendu] of [
      [{ v1: null, ctc: null }, { v1: null, ctc: null }],
      [{ v1: 120, ctc: 0 }, { v1: null, ctc: null }],
      [{ v1: '46', ctc: 12.8 }, { v1: null, ctc: 12.8 }],
      [{}, { v1: null, ctc: null }],
    ] as const) {
      expect(await extraireAnalyse(analyse, { url: URL_IA, fetchFn: repond(reponse) as unknown as typeof fetch })).toEqual(attendu)
    }
  })

  it("reprend les mêmes erreurs que l'explication", async () => {
    await expect(extraireAnalyse(analyse, { url: URL_IA, fetchFn: repond({ erreur: 'x' }, 429) as unknown as typeof fetch })).rejects.toThrow(MESSAGES.tropDeDemandes)
    await expect(extraireAnalyse(analyse, { url: URL_IA, fetchFn: repond({ erreur: 'x' }, 502) as unknown as typeof fetch })).rejects.toThrow(MESSAGES.indisponible)
  })

  it('tronque un texte trop long à 2 000 caractères', async () => {
    const fetchFn = repond({ v1: null, ctc: null })
    await extraireAnalyse('a'.repeat(2500), { url: URL_IA, fetchFn: fetchFn as unknown as typeof fetch })
    expect(JSON.parse((fetchFn.mock.calls[0] as unknown as [string, RequestInit])[1].body as string).texte).toHaveLength(2000)
  })
})

describe('fournisseur saturé', () => {
  it('distingue la limite du relais (429) du quota du fournisseur épuisé (503)', async () => {
    const options = (statut: number) => ({ url: URL_IA, fetchFn: repond({ erreur: 'x' }, statut) as unknown as typeof fetch })
    await expect(expliquer('semis', { a: 1 }, { b: 2 }, options(503))).rejects.toThrow(MESSAGES.sature)
    await expect(extraireAnalyse('V 50', options(503))).rejects.toThrow(MESSAGES.sature)
    await expect(extraireAnalyse('V 50', options(429))).rejects.toThrow(MESSAGES.tropDeDemandes)
  })

  it("ne parle plus du « service d'explication » : les messages servent aussi à la lecture d'analyse", () => {
    for (const message of Object.values(MESSAGES)) expect(message).not.toMatch(/service d'explication/)
  })
})
