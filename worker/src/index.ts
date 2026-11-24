// Relais IA d'AgroCalc : POST /expliquer → explication courte d'un résultat déjà calculé.
// La clé du fournisseur ne quitte jamais le Worker ; le navigateur ne voit que { texte } ou { erreur }.
import { demanderExplication, ErreurLlm } from './llm'
import { lireCorpsLimite, validerCorps } from './validation'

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

function json(corps: { texte: string } | { erreur: string }, statut: number, origine?: string, extra: Record<string, string> = {}): Response {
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

/** Traite une requête ; fetchFn est remplaçable dans les tests. */
export async function traiter(requete: Request, env: Env, fetchFn: typeof fetch = fetch): Promise<Response> {
  const url = new URL(requete.url)
  const origineDemandee = requete.headers.get('Origin') ?? ''
  const origine = ORIGINES_AUTORISEES.includes(origineDemandee) ? origineDemandee : undefined

  if (url.pathname !== '/expliquer') return json({ erreur: 'Route inconnue.' }, 404, origine)

  if (requete.method === 'OPTIONS') {
    if (!origine) return new Response(null, { status: 403 })
    return new Response(null, { status: 204, headers: entetesCors(origine) })
  }
  if (requete.method !== 'POST') return json({ erreur: 'Méthode non autorisée.' }, 405, origine, { Allow: 'POST, OPTIONS' })

  // Seul le site AgroCalc (et le serveur de dev) peut appeler le relais
  if (!origine) return json({ erreur: 'Origine non autorisée.' }, 403)

  // 10 requêtes par minute et par IP (binding Rate Limiting), avant de lire le corps
  const ip = requete.headers.get('CF-Connecting-IP') ?? 'inconnue'
  const { success } = await env.LIMITEUR.limit({ key: ip })
  if (!success) return json({ erreur: 'Trop de demandes : réessayez dans une minute.' }, 429, origine, { 'Retry-After': '60' })

  if (!(requete.headers.get('Content-Type') ?? '').toLowerCase().startsWith('application/json')) {
    return json({ erreur: 'Le corps doit être du JSON.' }, 400, origine)
  }
  const texte = await lireCorpsLimite(requete)
  if (texte === null) return json({ erreur: 'Corps trop volumineux (4 Ko au maximum).' }, 400, origine)
  const validation = validerCorps(texte)
  if (!validation.ok) return json({ erreur: validation.erreur }, 400, origine)

  if (!env.LLM_BASE_URL || !env.LLM_MODEL) return json({ erreur: 'Relais IA mal configuré.' }, 500, origine)

  try {
    const explication = await demanderExplication(
      validation.demande,
      { baseUrl: env.LLM_BASE_URL, modele: env.LLM_MODEL, cle: env.LLM_API_KEY },
      fetchFn,
    )
    return json({ texte: explication }, 200, origine)
  } catch (e) {
    if (e instanceof ErreurLlm) return json({ erreur: e.message }, e.statut, origine)
    return json({ erreur: 'Erreur interne du relais IA.' }, 500, origine)
  }
}

export default {
  fetch: (requete: Request, env: Env): Promise<Response> => traiter(requete, env),
} satisfies ExportedHandler<Env>
