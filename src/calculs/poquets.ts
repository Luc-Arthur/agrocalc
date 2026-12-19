// Semis en poquets (semis manuel) : on sème quelques graines par trou, puis on démarie

export interface DonneesPoquets {
  /** Écartement entre les lignes, en cm */
  entreLignes: number
  /** Écartement entre les poquets sur la ligne, en cm */
  entrePoquets: number
  /** Graines semées par poquet */
  grainesParPoquet: number
  /** Plants gardés par poquet après le démariage */
  plantsGardes: number
  /** Poids de mille grains, en g */
  pmg: number
}

export interface ResultatPoquets {
  poquetsParHectare: number
  /** Plants par hectare après démariage */
  plantsParHectare: number
  grainesParHectare: number
  /** Semences à prévoir, en kg/ha */
  kgParHectare: number
}

export type ErreursPoquets = Partial<Record<keyof DonneesPoquets, string>>

/** Un hectare = 100 m × 100 m = 10 000 × 10 000 cm² */
const CM2_PAR_HECTARE = 100_000_000

export function verifierPoquets(d: DonneesPoquets): ErreursPoquets {
  const erreurs: ErreursPoquets = {}
  const positif = (v: number) => Number.isFinite(v) && v > 0
  const entier = (v: number) => Number.isInteger(v) && v >= 1 && v <= 20
  if (!positif(d.entreLignes)) erreurs.entreLignes = 'Entrez un écartement supérieur à 0.'
  if (!positif(d.entrePoquets)) erreurs.entrePoquets = 'Entrez un écartement supérieur à 0.'
  if (!entier(d.grainesParPoquet)) erreurs.grainesParPoquet = 'Entrez un nombre entier entre 1 et 20.'
  if (!entier(d.plantsGardes)) erreurs.plantsGardes = 'Entrez un nombre entier entre 1 et 20.'
  else if (!erreurs.grainesParPoquet && d.plantsGardes > d.grainesParPoquet)
    erreurs.plantsGardes = 'On ne peut pas garder plus de plants que de graines semées.'
  if (!positif(d.pmg)) erreurs.pmg = 'Entrez un poids supérieur à 0.'
  return erreurs
}

/**
 * poquets/ha = 100 000 000 ÷ (entre lignes × entre poquets), écartements en cm
 * kg/ha = poquets/ha × graines par poquet × PMG ÷ 1 000 000
 */
export function calculerPoquets(d: DonneesPoquets): ResultatPoquets | null {
  if (Object.keys(verifierPoquets(d)).length > 0) return null
  const poquetsParHectare = CM2_PAR_HECTARE / (d.entreLignes * d.entrePoquets)
  const grainesParHectare = poquetsParHectare * d.grainesParPoquet
  return {
    poquetsParHectare,
    plantsParHectare: poquetsParHectare * d.plantsGardes,
    grainesParHectare,
    kgParHectare: (grainesParHectare * d.pmg) / 1_000_000,
  }
}

/**
 * Préréglages pour le Bénin, tirés des fiches techniques. Le PMG varie selon la variété :
 * c'est une valeur moyenne, à remplacer par celle de votre lot.
 */
export const culturesPoquets = {
  mais: {
    nom: 'Maïs',
    entreLignes: 80, entrePoquets: 40, grainesParPoquet: 2, plantsGardes: 2, pmg: 300,
    source: 'Fiche technique INRAB (Yallou et al., 2010) : 80 × 40 cm, 2 graines par poquet, environ 20 kg/ha.',
  },
  sorgho: {
    nom: 'Sorgho',
    entreLignes: 80, entrePoquets: 40, grainesParPoquet: 6, plantsGardes: 2, pmg: 30,
    source: "Pas de fiche béninoise trouvée : valeurs des fiches de la sous-région (80 × 40 cm, 5 à 7 graines, démariage à 2 ou 3 plants). À confirmer pour votre zone.",
  },
  niebe: {
    nom: 'Niébé',
    entreLignes: 60, entrePoquets: 40, grainesParPoquet: 3, plantsGardes: 2, pmg: 200,
    source: 'Fiche technique UAC (2018) : 60 × 40 cm, 2 à 3 graines par poquet, 20 à 30 kg/ha. Démariage à 2 plants : valeur courante, non précisée par la fiche.',
  },
  arachide: {
    nom: 'Arachide',
    entreLignes: 40, entrePoquets: 15, grainesParPoquet: 1, plantsGardes: 1, pmg: 350,
    source: 'Fiche IFDC : 40 × 15 cm pour les petites graines (Spanish, Valencia), une graine décortiquée par poquet, 50 à 60 kg/ha.',
  },
} as const

export type CulturePoquets = keyof typeof culturesPoquets
