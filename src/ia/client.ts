// Client du relais IA (worker/) : demande l'explication d'un résultat déjà calculé.
// L'IA n'apporte que du texte : les chiffres affichés viennent toujours de src/calculs/.

export type CalculateurIA = 'semis' | 'poquets' | 'chaulage' | 'fumure' | 'conversions' | 'irrigation'

export const DELAI_MAX_MS = 25_000

// Messages communs à l'explication et à la lecture d'analyse : ils parlent donc du « service d'IA »
export const MESSAGES = {
  horsLigne: "Vous êtes hors ligne : reconnectez-vous pour utiliser l'IA.",
  injoignable: "Impossible de joindre le service d'IA. Vérifiez votre connexion.",
  tropDeDemandes: 'Trop de demandes : réessayez dans une minute.',
  sature: "Le service d'IA est saturé pour le moment : réessayez plus tard.",
  tropLong: "Le service d'IA met trop de temps à répondre. Réessayez plus tard.",
  indisponible: "Le service d'IA est indisponible pour le moment.",
  nonConfigure: "L'IA n'est pas activée sur ce site.",
} as const

/** Erreur dont le message est prêt à afficher. */
export class ErreurIA extends Error {}

/** URL du relais (sans / final), ou undefined si VITE_IA_URL n'est pas défini. */
export function urlIA(valeur: string | undefined = import.meta.env.VITE_IA_URL): string | undefined {
  const url = valeur?.trim().replace(/\/+$/, '')
  return url ? url : undefined
}

/** Garde uniquement les nombres finis : le relais refuse tout le reste. */
function nombresFinis(o: Record<string, number>): Record<string, number> {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => typeof v === 'number' && Number.isFinite(v)))
}

interface Options {
  url?: string
  fetchFn?: typeof fetch
  /** Pour annuler une demande devenue inutile (données modifiées) */
  signal?: AbortSignal
}

/** POST {VITE_IA_URL}{chemin} avec délai maximal et erreurs en français ; renvoie le JSON de la réponse. */
async function appelerRelais(chemin: '/expliquer' | '/extraire', corps: unknown, options: Options): Promise<unknown> {
  const url = urlIA(options.url ?? import.meta.env.VITE_IA_URL)
  if (!url) throw new ErreurIA(MESSAGES.nonConfigure)
  if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new ErreurIA(MESSAGES.horsLigne)

  const controleur = new AbortController()
  let delaiDepasse = false
  const minuterie = setTimeout(() => {
    delaiDepasse = true
    controleur.abort()
  }, DELAI_MAX_MS)
  const annulerDeLexterieur = () => controleur.abort()
  options.signal?.addEventListener('abort', annulerDeLexterieur)

  let reponse: Response
  try {
    reponse = await (options.fetchFn ?? fetch)(`${url}${chemin}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(corps),
      signal: controleur.signal,
    })
  } catch (e) {
    if (delaiDepasse) throw new ErreurIA(MESSAGES.tropLong)
    if (options.signal?.aborted) throw e // annulation voulue : l'appelant l'ignore
    throw new ErreurIA(MESSAGES.injoignable)
  } finally {
    clearTimeout(minuterie)
    options.signal?.removeEventListener('abort', annulerDeLexterieur)
  }

  // 429 : limite du relais (10/min par IP) ; 503 : quota du fournisseur d'IA épuisé
  if (reponse.status === 429) throw new ErreurIA(MESSAGES.tropDeDemandes)
  if (reponse.status === 503) throw new ErreurIA(MESSAGES.sature)
  if (!reponse.ok) throw new ErreurIA(MESSAGES.indisponible)
  try {
    return await reponse.json()
  } catch {
    throw new ErreurIA(MESSAGES.indisponible)
  }
}

export async function expliquer(
  calculateur: CalculateurIA,
  donnees: Record<string, number>,
  resultat: Record<string, number>,
  options: Options = {},
): Promise<string> {
  const corps = await appelerRelais('/expliquer', { calculateur, donnees: nombresFinis(donnees), resultat: nombresFinis(resultat) }, options)
  const texte = (corps as { texte?: unknown } | null)?.texte
  if (typeof texte !== 'string' || texte.trim() === '') throw new ErreurIA(MESSAGES.indisponible)
  return texte.trim()
}

export const CARACTERES_MAX_ANALYSE = 2000

/** Valeurs repérées dans une analyse de sol ; null = non trouvée (ou douteuse). */
export interface ValeursAnalyse {
  v1: number | null
  ctc: number | null
}

/**
 * Demande au relais de repérer V % et CTC dans le texte d'une analyse.
 * Les valeurs sont revérifiées ici aussi : seul un nombre dans la plage plausible est gardé.
 * Elles ne doivent être reportées dans les champs qu'après confirmation de l'utilisateur.
 */
export async function extraireAnalyse(texte: string, options: Options = {}): Promise<ValeursAnalyse> {
  const corps = (await appelerRelais('/extraire', { texte: texte.slice(0, CARACTERES_MAX_ANALYSE) }, options)) as Record<string, unknown> | null
  const sur = (v: unknown, min: number, minInclus: boolean): number | null =>
    typeof v === 'number' && Number.isFinite(v) && (minInclus ? v >= min : v > min) && v <= 100 ? v : null
  return { v1: sur(corps?.v1, 0, true), ctc: sur(corps?.ctc, 0, false) }
}

/** Arrondit comme à l'écran, pour que l'explication cite les mêmes chiffres que le résultat affiché. */
export function arrondir(valeur: number, decimales: number): number {
  const facteur = 10 ** decimales
  return Math.round(valeur * facteur) / facteur
}

/** Arrondit comme formaterAuto (conversions) : 24 200 · 242,5 · 2,42 · 0,0413 */
export function arrondirAuto(valeur: number): number {
  const a = Math.abs(valeur)
  if (a >= 1000) return arrondir(valeur, 0)
  if (a >= 100) return arrondir(valeur, 1)
  if (a >= 1) return arrondir(valeur, 2)
  return Number(valeur.toPrecision(3))
}
