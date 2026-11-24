// Relais IA d'AgroCalc :
// - POST /expliquer → explication courte d'un résultat déjà calculé ;
// - POST /extraire → V % et CTC repérés dans le texte d'une analyse de sol (à confirmer par l'utilisateur).
// La clé du fournisseur ne quitte jamais le Worker ; le navigateur ne voit que { texte } ou { erreur }.
import { TAILLE_MAX_CORPS_EXTRACTION, validerCorpsExtraction, type ValeursAnalyse } from './extraction'
import { demanderExplication, ErreurLlm, extraireAnalyse } from './llm'
import { lireCorpsLimite, TAILLE_MAX_CORPS, validerCorps } from './validation'

export interface Env {
  LLM_BASE_URL: string
  LLM_MODEL: string
  /** Secret : `wrangler secret put LLM_API_KEY` en production, worker/.dev.vars en local */
  LLM_API_KEY?: string
  LIMITEUR: RateLimit
}

export const ORIGINES_AUTORISEES = ['https://luc-arthur.github.io', 'http://localhost:5173']

function entetesCors(origine: string): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': origine,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  }
}

function json(corps: { texte: string } | ValeursAnalyse | { erreur: string }, statut: number, origine?: string, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(corps), {
    status: statut,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...(origine ? entetesCors(origine) : {}),
      ...extra,
    },
  })
}

const ROUTES = ['/expliquer', '/extraire'] as const

/** Traite une requête ; fetchFn est remplaçable dans les tests. */
export async function traiter(requete: Request, env: Env, fetchFn: typeof fetch = fetch): Promise<Response> {
  const { pathname } = new URL(requete.url)
  const origineDemandee = requete.headers.get('Origin') ?? ''
  const origine = ORIGINES_AUTORISEES.includes(origineDemandee) ? origineDemandee : undefined

  if (!(ROUTES as readonly string[]).includes(pathname)) return json({ erreur: 'Route inconnue.' }, 404, origine)

  if (requete.method === 'OPTIONS') {
    if (!origine) return new Response(null, { status: 403 })
    return new Response(null, { status: 204, headers: entetesCors(origine) })
  }
  if (requete.method !== 'POST') return json({ erreur: 'Méthode non autorisée.' }, 405, origine, { Allow: 'POST, OPTIONS' })

  // Seul le site AgroCalc (et le serveur de dev) peut appeler le relais
  if (!origine) return json({ erreur: 'Origine non autorisée.' }, 403)

  // 10 requêtes par minute et par IP, toutes routes confondues (binding Rate Limiting), avant de lire le corps
  const ip = requete.headers.get('CF-Connecting-IP') ?? 'inconnue'
  const { success } = await env.LIMITEUR.limit({ key: ip })
  if (!success) return json({ erreur: 'Trop de demandes : réessayez dans une minute.' }, 429, origine, { 'Retry-After': '60' })

  if (!(requete.headers.get('Content-Type') ?? '').toLowerCase().startsWith('application/json')) {
    return json({ erreur: 'Le corps doit être du JSON.' }, 400, origine)
  }
  const extraction = pathname === '/extraire'
  const brut = await lireCorpsLimite(requete, extraction ? TAILLE_MAX_CORPS_EXTRACTION : TAILLE_MAX_CORPS)
  if (brut === null) return json({ erreur: 'Corps trop volumineux.' }, 400, origine)

  const validation = extraction ? validerCorpsExtraction(brut) : validerCorps(brut)
  if (!validation.ok) return json({ erreur: validation.erreur }, 400, origine)

  if (!env.LLM_BASE_URL || !env.LLM_MODEL) return json({ erreur: 'Relais IA mal configuré.' }, 500, origine)
  const config = { baseUrl: env.LLM_BASE_URL, modele: env.LLM_MODEL, cle: env.LLM_API_KEY }

  try {
    if ('texte' in validation) return json(await extraireAnalyse(validation.texte, config, fetchFn), 200, origine)
    return json({ texte: await demanderExplication(validation.demande, config, fetchFn) }, 200, origine)
  } catch (e) {
    if (e instanceof ErreurLlm) return json({ erreur: e.message }, e.statut, origine)
    return json({ erreur: 'Erreur interne du relais IA.' }, 500, origine)
  }
}

export default {
  fetch: (requete: Request, env: Env): Promise<Response> => traiter(requete, env),
} satisfies ExportedHandler<Env>
