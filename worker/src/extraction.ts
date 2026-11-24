// Route /extraire : lire V % et CTC dans le texte d'une analyse de sol.
// Le LLM ne fait que repérer des valeurs ; tout ce qu'il renvoie est revérifié ici.

export const CARACTERES_MAX = 2000
/** Taille brute du corps : 2 000 caractères accentués ou échappés en JSON tiennent largement dans 16 Ko */
export const TAILLE_MAX_CORPS_EXTRACTION = 16_384

export interface ValeursAnalyse {
  /** Saturation par bases (V %), en % */
  v1: number | null
  /** CTC à pH 7 (T), en cmolc/dm³ */
  ctc: number | null
}

export type ValidationTexte = { ok: true; texte: string } | { ok: false; erreur: string }

/** Valide le corps { texte } de POST /extraire (texte brut du corps, déjà limité en taille). */
export function validerCorpsExtraction(brut: string): ValidationTexte {
  let corps: unknown
  try {
    corps = JSON.parse(brut)
  } catch {
    return { ok: false, erreur: 'JSON invalide.' }
  }
  if (typeof corps !== 'object' || corps === null || Array.isArray(corps)) return { ok: false, erreur: 'Le corps doit être un objet JSON.' }
  const cles = Object.keys(corps)
  if (cles.length !== 1 || cles[0] !== 'texte') return { ok: false, erreur: 'Le corps doit contenir uniquement « texte ».' }

  const texte = (corps as { texte: unknown }).texte
  if (typeof texte !== 'string' || texte.trim() === '') return { ok: false, erreur: '« texte » doit être un texte non vide.' }
  if ([...texte].length > CARACTERES_MAX) return { ok: false, erreur: `${CARACTERES_MAX} caractères au maximum.` }
  return { ok: true, texte }
}

/** Tous les nombres écrits dans le texte : « 45,2 », « 8.4 », « 60 »… */
function nombresDuTexte(texte: string): number[] {
  return (texte.match(/\d+(?:[.,]\d+)?/g) ?? []).map((n) => Number(n.replace(',', '.')))
}

/**
 * Lit la réponse du LLM et ne garde que des valeurs sûres :
 * un nombre (pas une chaîne), dans la plage plausible, et réellement écrit dans le texte de l'analyse
 * (une valeur inventée ou recalculée par le modèle est rejetée). Toute valeur douteuse devient null.
 */
export function lireReponseExtraction(contenu: string, texteAnalyse: string): ValeursAnalyse {
  const vide: ValeursAnalyse = { v1: null, ctc: null }
  // Les modèles entourent parfois le JSON de ```json … ``` ou d'une phrase : on prend le premier objet
  const bloc = contenu.match(/\{[\s\S]*?\}/)
  if (!bloc) return vide
  let json: unknown
  try {
    // Certains modèles écrivent « 9,4 » malgré la consigne : on accepte la virgule décimale
    json = JSON.parse(bloc[0].replace(/(\d),(\d)/g, '$1.$2'))
  } catch {
    return vide
  }
  if (typeof json !== 'object' || json === null || Array.isArray(json)) return vide

  const presents = nombresDuTexte(texteAnalyse)
  const ecritDansLeTexte = (v: number) => presents.some((p) => Math.abs(p - v) < 1e-9)
  const sur = (v: unknown, min: number, minInclus: boolean, max: number): number | null =>
    typeof v === 'number' && Number.isFinite(v) && (minInclus ? v >= min : v > min) && v <= max && ecritDansLeTexte(v) ? v : null

  const { v1, ctc } = json as Record<string, unknown>
  return {
    v1: sur(v1, 0, true, 100),
    // Une CTC nulle n'existe pas : 0 est traité comme douteux
    ctc: sur(ctc, 0, false, 100),
  }
}
