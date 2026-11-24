// Client du relais IA (worker/) : demande l'explication d'un résultat déjà calculé.
// L'IA n'apporte que du texte : les chiffres affichés viennent toujours de src/calculs/.

export type CalculateurIA = 'semis' | 'chaulage' | 'fumure' | 'conversions' | 'irrigation'

export const DELAI_MAX_MS = 25_000

export const MESSAGES = {
  horsLigne: 'Vous êtes hors ligne : reconnectez-vous pour obtenir une explication.',
  injoignable: "Impossible de joindre le service d'explication. Vérifiez votre connexion.",
  tropDeDemandes: 'Trop de demandes : réessayez dans une minute.',
  tropLong: "Le service d'explication met trop de temps à répondre. Réessayez plus tard.",
  indisponible: "Le service d'explication est indisponible pour le moment.",
  nonConfigure: "L'explication par IA n'est pas activée sur ce site.",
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

export async function expliquer(
  calculateur: CalculateurIA,
  donnees: Record<string, number>,
  resultat: Record<string, number>,
  options: Options = {},
): Promise<string> {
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
    reponse = await (options.fetchFn ?? fetch)(`${url}/expliquer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ calculateur, donnees: nombresFinis(donnees), resultat: nombresFinis(resultat) }),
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

  if (reponse.status === 429) throw new ErreurIA(MESSAGES.tropDeDemandes)
  if (!reponse.ok) throw new ErreurIA(MESSAGES.indisponible)

  let corps: unknown
  try {
    corps = await reponse.json()
  } catch {
    throw new ErreurIA(MESSAGES.indisponible)
  }
  const texte = (corps as { texte?: unknown } | null)?.texte
  if (typeof texte !== 'string' || texte.trim() === '') throw new ErreurIA(MESSAGES.indisponible)
  return texte.trim()
}

/** Arrondit comme à l'écran, pour que l'explication cite les mêmes chiffres que le résultat affiché. */
export function arrondir(valeur: number, decimales: number): number {
  const facteur = 10 ** decimales
  return Math.round(valeur * facteur) / facteur
}
