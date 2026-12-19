// Validation stricte de la requête POST /expliquer.
// Les noms de clés finissent dans le prompt : on les limite à des identifiants simples
// pour qu'aucun texte libre (et donc aucune instruction) ne puisse y passer.

export const CALCULATEURS = ['semis', 'poquets', 'chaulage', 'fumure', 'conversions', 'irrigation'] as const
export type Calculateur = (typeof CALCULATEURS)[number]

export const TAILLE_MAX_CORPS = 4096 // octets
export const CLES_MAX = 30 // données + résultat réunis
const NOM_DE_CLE = /^[A-Za-z][A-Za-z0-9_]{0,39}$/

export interface DemandeExplication {
  calculateur: Calculateur
  donnees: Record<string, number>
  resultat: Record<string, number>
}

export type Validation = { ok: true; demande: DemandeExplication } | { ok: false; erreur: string }

const echec = (erreur: string): Validation => ({ ok: false, erreur })

function estObjetSimple(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype
}

/** Vérifie un objet { nom: nombre fini } ; renvoie un message d'erreur, ou null si tout va bien. */
function verifierNombres(v: unknown, champ: string): string | null {
  if (!estObjetSimple(v)) return `« ${champ} » doit être un objet de nombres.`
  const cles = Object.keys(v)
  if (cles.length === 0) return `« ${champ} » ne doit pas être vide.`
  for (const cle of cles) {
    if (!NOM_DE_CLE.test(cle)) return `Nom de clé invalide dans « ${champ} ».`
    const valeur = v[cle]
    if (typeof valeur !== 'number' || !Number.isFinite(valeur)) return `« ${champ} » ne doit contenir que des nombres finis.`
  }
  return null
}

/** Valide un corps déjà décodé (JSON.parse). */
export function validerDemande(corps: unknown): Validation {
  if (!estObjetSimple(corps)) return echec('Le corps doit être un objet JSON.')

  const attendues = ['calculateur', 'donnees', 'resultat']
  const cles = Object.keys(corps)
  if (cles.length !== attendues.length || !attendues.every((c) => cles.includes(c))) {
    return echec('Le corps doit contenir exactement « calculateur », « donnees » et « resultat ».')
  }

  const { calculateur, donnees, resultat } = corps
  if (typeof calculateur !== 'string' || !(CALCULATEURS as readonly string[]).includes(calculateur)) {
    return echec('Calculateur inconnu.')
  }

  const erreur = verifierNombres(donnees, 'donnees') ?? verifierNombres(resultat, 'resultat')
  if (erreur) return echec(erreur)

  const d = donnees as Record<string, number>
  const r = resultat as Record<string, number>
  if (Object.keys(d).length + Object.keys(r).length > CLES_MAX) return echec(`${CLES_MAX} clés au maximum.`)

  return { ok: true, demande: { calculateur: calculateur as Calculateur, donnees: d, resultat: r } }
}

/** Valide le texte brut du corps : taille, puis JSON, puis contenu. */
export function validerCorps(texte: string): Validation {
  if (new TextEncoder().encode(texte).byteLength > TAILLE_MAX_CORPS) return echec('Corps trop volumineux (4 Ko au maximum).')
  let corps: unknown
  try {
    corps = JSON.parse(texte)
  } catch {
    return echec('JSON invalide.')
  }
  return validerDemande(corps)
}

/**
 * Lit le corps d'une requête en s'arrêtant dès qu'il dépasse la taille maximale,
 * sans faire confiance à l'en-tête Content-Length. Renvoie null si le corps est trop gros.
 */
export async function lireCorpsLimite(requete: Request, max = TAILLE_MAX_CORPS): Promise<string | null> {
  const annonce = Number(requete.headers.get('Content-Length'))
  if (Number.isFinite(annonce) && annonce > max) return null
  if (!requete.body) return ''

  const lecteur = requete.body.getReader()
  const morceaux: Uint8Array[] = []
  let total = 0
  for (;;) {
    const { done, value } = await lecteur.read()
    if (done) break
    total += value.byteLength
    if (total > max) {
      await lecteur.cancel()
      return null
    }
    morceaux.push(value)
  }
  const tout = new Uint8Array(total)
  let position = 0
  for (const m of morceaux) {
    tout.set(m, position)
    position += m.byteLength
  }
  return new TextDecoder().decode(tout)
}
