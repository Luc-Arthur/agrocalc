// Appel au LLM (API compatible OpenAI : POST {LLM_BASE_URL}/chat/completions)
import { lireReponseExtraction, type ValeursAnalyse } from './extraction'
import { FICHES, ligneDonnee } from './libelles'
import type { DemandeExplication } from './validation'

export const PROMPT_SYSTEME =
  "Tu es un assistant agronomique. On te donne les données et le résultat d'un calculateur. " +
  'Explique en 120 mots maximum, simplement, ce que signifie ce résultat et comment il a été obtenu. ' +
  'Ne modifie jamais les chiffres et ne propose jamais une autre dose. ' +
  'Termine par une phrase rappelant de valider avec un ingénieur agronome. ' +
  'Réponds directement en français, en texte simple, sans titre, sans liste et sans montrer ton raisonnement.'

/** Prompt système d'un calculateur : le prompt commun, suivi de la consigne propre au calculateur s'il en a une. */
export function promptSysteme(calculateur: DemandeExplication['calculateur']): string {
  const consigne = FICHES[calculateur].consigne
  return consigne ? `${PROMPT_SYSTEME} ${consigne}` : PROMPT_SYSTEME
}

export const DELAI_MAX_MS = 20_000
export const MAX_TOKENS = 400
const LONGUEUR_MAX_TEXTE = 2000

export interface ConfigLlm {
  baseUrl: string
  modele: string
  cle?: string
}

/** Erreur destinée au client : le message est sûr à afficher, le statut HTTP est choisi ici. */
export class ErreurLlm extends Error {
  readonly statut: number
  constructor(message: string, statut: number) {
    super(message)
    this.statut = statut
  }
}

/** Message utilisateur : le calculateur, sa formule et des données déjà validées, chacune avec son libellé et son unité. */
export function construireMessage(d: DemandeExplication): string {
  const lignes = (o: Record<string, number>) => Object.entries(o).map(([cle, valeur]) => ligneDonnee(d.calculateur, cle, valeur))
  return [
    `Calculateur AgroCalc : ${d.calculateur}`,
    `Formule utilisée : ${FICHES[d.calculateur].formule}`,
    'Données saisies :',
    ...lignes(d.donnees),
    'Résultat calculé :',
    ...lignes(d.resultat),
  ].join('\n')
}

export const PROMPT_EXTRACTION =
  "Tu lis le texte d'une analyse de sol. Trouve la saturation par bases (V %, parfois « V% » ou « Saturação por bases ») " +
  "et la CTC à pH 7 (aussi notée T ou « CTC pH 7,0 »), en cmolc/dm³. " +
  'Recopie les valeurs exactement comme elles sont écrites, sans les convertir ni les calculer, ' +
  'en écrivant les décimales avec un point (9.4 et non 9,4). ' +
  "Si une valeur est absente, illisible ou dans une autre unité, mets null. " +
  'Réponds uniquement avec ce JSON, sans aucun autre texte : {"v1": nombre ou null, "ctc": nombre ou null}'

interface OptionsAppel {
  maxTokens: number
  temperature: number
}

interface ReponseLlm {
  texte: string
  /** Vrai si le modèle a été coupé par max_tokens (finish_reason « length ») */
  tronque: boolean
}

/**
 * Retire le raisonnement que certains modèles écrivent dans la réponse elle-même :
 * blocs <think>…</think>, ou bloc ouvert jamais refermé (réponse coupée en plein raisonnement).
 */
export function retirerRaisonnement(texte: string): string {
  const sansBlocs = texte.replace(/<think(?:ing)?>[\s\S]*?<\/think(?:ing)?>/gi, '')
  const ouvert = sansBlocs.search(/<think(?:ing)?>/i)
  return (ouvert === -1 ? sansBlocs : sansBlocs.slice(0, ouvert)).trim()
}

/** Envoie les messages au LLM et renvoie le texte de sa réponse ; toutes les erreurs deviennent des ErreurLlm sûres. */
async function appelerLlm(
  messages: { role: 'system' | 'user'; content: string }[],
  config: ConfigLlm,
  options: OptionsAppel,
  fetchFn: typeof fetch,
): Promise<ReponseLlm> {
  const controleur = new AbortController()
  const minuterie = setTimeout(() => controleur.abort(), DELAI_MAX_MS)

  let reponse: Response
  try {
    reponse = await fetchFn(`${config.baseUrl.replace(/\/+$/, '')}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(config.cle ? { Authorization: `Bearer ${config.cle}` } : {}),
      },
      body: JSON.stringify({ model: config.modele, max_tokens: options.maxTokens, temperature: options.temperature, messages }),
      signal: controleur.signal,
    })
  } catch (e) {
    if (controleur.signal.aborted) throw new ErreurLlm("Le service d'IA a mis trop de temps à répondre.", 504)
    // Ni le message d'origine ni l'URL ne sont renvoyés au client
    console.error('Appel LLM impossible :', e instanceof Error ? e.name : 'erreur inconnue')
    throw new ErreurLlm("Le service d'IA est injoignable.", 502)
  } finally {
    clearTimeout(minuterie)
  }

  if (!reponse.ok) {
    // On journalise le statut seulement : jamais le corps (il peut citer la requête ou la clé)
    console.error('LLM en erreur, statut', reponse.status)
    // Quota du fournisseur épuisé : on le dit, sans détailler
    if (reponse.status === 429) throw new ErreurLlm("Le service d'IA est saturé : réessayez plus tard.", 503)
    throw new ErreurLlm("Le service d'IA n'a pas pu répondre.", 502)
  }

  let json: unknown
  try {
    json = await reponse.json()
  } catch {
    throw new ErreurLlm("Réponse inattendue du service d'IA.", 502)
  }
  const choix = (json as { choices?: { message?: { content?: unknown; reasoning?: unknown }; finish_reason?: unknown }[] })?.choices?.[0]
  const brut = choix?.message?.content
  if (typeof brut !== 'string') throw new ErreurLlm("Réponse inattendue du service d'IA.", 502)
  // FreeLLMAPI recopie parfois le raisonnement (champ « reasoning ») au début de content : on ne garde que la suite
  const raisonnement = choix?.message?.reasoning
  const contenu = typeof raisonnement === 'string' && raisonnement !== '' && brut.startsWith(raisonnement) ? brut.slice(raisonnement.length) : brut
  return { texte: retirerRaisonnement(contenu), tronque: choix?.finish_reason === 'length' }
}

export async function demanderExplication(demande: DemandeExplication, config: ConfigLlm, fetchFn: typeof fetch = fetch): Promise<string> {
  const { texte, tronque } = await appelerLlm(
    [
      { role: 'system', content: promptSysteme(demande.calculateur) },
      { role: 'user', content: construireMessage(demande) },
    ],
    config,
    { maxTokens: MAX_TOKENS, temperature: 0.2 },
    fetchFn,
  )
  // Une réponse coupée (souvent un raisonnement qui a débordé) ou vide n'est jamais affichée
  if (tronque || texte === '') throw new ErreurLlm("Réponse incomplète du service d'IA : réessayez.", 502)
  return texte.slice(0, LONGUEUR_MAX_TEXTE)
}

/** Repère V % et CTC dans le texte d'une analyse ; la réponse est revérifiée par lireReponseExtraction. */
export async function extraireAnalyse(texteAnalyse: string, config: ConfigLlm, fetchFn: typeof fetch = fetch): Promise<ValeursAnalyse> {
  const { texte: contenu } = await appelerLlm(
    [
      { role: 'system', content: PROMPT_EXTRACTION },
      { role: 'user', content: texteAnalyse },
    ],
    config,
    // Marge pour les modèles qui comptent leur raisonnement dans max_tokens ; seul le JSON est gardé
    { maxTokens: 200, temperature: 0 },
    fetchFn,
  )
  return lireReponseExtraction(contenu, texteAnalyse)
}
