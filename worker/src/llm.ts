// Appel au LLM (API compatible OpenAI : POST {LLM_BASE_URL}/chat/completions)
import { lireReponseExtraction, type ValeursAnalyse } from './extraction'
import type { DemandeExplication } from './validation'

export const PROMPT_SYSTEME =
  "Tu es un assistant agronomique. On te donne les données et le résultat d'un calculateur. " +
  'Explique en 120 mots maximum, simplement, ce que signifie ce résultat et comment il a été obtenu. ' +
  'Ne modifie jamais les chiffres et ne propose jamais une autre dose. ' +
  'Termine par une phrase rappelant de valider avec un ingénieur agronome.'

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

/** Message utilisateur : uniquement le nom du calculateur et des paires clé / nombre déjà validées. */
export function construireMessage(d: DemandeExplication): string {
  const lignes = (o: Record<string, number>) => Object.entries(o).map(([cle, valeur]) => `- ${cle} : ${valeur}`)
  return [`Calculateur : ${d.calculateur}`, 'Données :', ...lignes(d.donnees), 'Résultat :', ...lignes(d.resultat)].join('\n')
}

export const PROMPT_EXTRACTION =
  "Tu lis le texte d'une analyse de sol. Trouve la saturation par bases (V %, parfois « V% » ou « Saturação por bases ») " +
  "et la CTC à pH 7 (aussi notée T ou « CTC pH 7,0 »), en cmolc/dm³. " +
  'Recopie les valeurs exactement comme elles sont écrites, sans les convertir ni les calculer. ' +
  "Si une valeur est absente, illisible ou dans une autre unité, mets null. " +
  'Réponds uniquement avec ce JSON, sans aucun autre texte : {"v1": nombre ou null, "ctc": nombre ou null}'

interface OptionsAppel {
  maxTokens: number
  temperature: number
}

/** Envoie les messages au LLM et renvoie le texte de sa réponse ; toutes les erreurs deviennent des ErreurLlm sûres. */
async function appelerLlm(
  messages: { role: 'system' | 'user'; content: string }[],
  config: ConfigLlm,
  options: OptionsAppel,
  fetchFn: typeof fetch,
): Promise<string> {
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
    throw new ErreurLlm("Le service d'IA n'a pas pu répondre.", 502)
  }

  let json: unknown
  try {
    json = await reponse.json()
  } catch {
    throw new ErreurLlm("Réponse inattendue du service d'IA.", 502)
  }
  const texte = (json as { choices?: { message?: { content?: unknown } }[] })?.choices?.[0]?.message?.content
  if (typeof texte !== 'string' || texte.trim() === '') throw new ErreurLlm("Réponse inattendue du service d'IA.", 502)
  return texte.trim()
}

export async function demanderExplication(demande: DemandeExplication, config: ConfigLlm, fetchFn: typeof fetch = fetch): Promise<string> {
  const texte = await appelerLlm(
    [
      { role: 'system', content: PROMPT_SYSTEME },
      { role: 'user', content: construireMessage(demande) },
    ],
    config,
    { maxTokens: MAX_TOKENS, temperature: 0.2 },
    fetchFn,
  )
  return texte.slice(0, LONGUEUR_MAX_TEXTE)
}

/** Repère V % et CTC dans le texte d'une analyse ; la réponse est revérifiée par lireReponseExtraction. */
export async function extraireAnalyse(texteAnalyse: string, config: ConfigLlm, fetchFn: typeof fetch = fetch): Promise<ValeursAnalyse> {
  const contenu = await appelerLlm(
    [
      { role: 'system', content: PROMPT_EXTRACTION },
      { role: 'user', content: texteAnalyse },
    ],
    config,
    { maxTokens: 60, temperature: 0 },
    fetchFn,
  )
  return lireReponseExtraction(contenu, texteAnalyse)
}
