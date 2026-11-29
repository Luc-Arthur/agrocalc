// Ce que signifie chaque donnée envoyée par le site, pour que le modèle ne devine pas.
// Sans ces libellés, un modèle a pris V₁/V₂ pour un pH et le PRNT pour un rendement.
import type { Calculateur } from './validation'

interface FicheCalculateur {
  /** Formule réellement utilisée par AgroCalc */
  formule: string
  /** Libellé, avec unité, de chaque clé connue */
  cles: Record<string, string>
  /** Consigne propre à ce calculateur, ajoutée au prompt système */
  consigne?: string
}

export const FICHES: Record<Calculateur, FicheCalculateur> = {
  semis: {
    formule: 'kg/ha = (plantes/ha × PMG) ÷ (1 000 000 × germination × pureté) ; par mètre de rang : plantes/ha × écartement (m) ÷ 10 000',
    cles: {
      population: 'Population visée (plantes/ha)',
      ecartement: 'Écartement entre rangs (cm)',
      pmg: 'Poids de mille grains, PMG (g)',
      germination: 'Taux de germination (%)',
      purete: 'Pureté du lot (%)',
      kgParHectare: 'Semences à prévoir (kg/ha)',
      grainesParMetre: 'Graines à semer par mètre de rang',
      plantesParMetre: 'Plantes visées par mètre de rang',
      partViablePourcent: 'Part de semences viables, germination × pureté (%)',
    },
  },
  chaulage: {
    formule: 'NC (t/ha) = (V₂ − V₁) × CTC ÷ PRNT, pour la couche 0–20 cm (méthode de la saturation par bases)',
    cles: {
      v1: 'Saturation par bases actuelle, V₁ (%)',
      v2: 'Saturation par bases visée, V₂ (%)',
      ctc: "Capacité d'échange cationique à pH 7, CTC ou T (cmolc/dm³)",
      prnt: 'PRNT du calcaire, son pouvoir de neutralisation réel (%)',
      surfaceHa: 'Surface de la parcelle (ha)',
      tHa: 'Calcaire commercial à apporter (t/ha)',
      tHaPur: 'Équivalent en calcaire à PRNT 100 % (t/ha)',
      totalT: 'Calcaire pour toute la parcelle (t)',
    },
    // Même avec les libellés, un modèle a écrit « l'objectif de pH » pour V₂
    consigne: 'V₁ et V₂ sont des saturations par bases en %, jamais un pH. Ne parle pas de pH.',
  },
  fumure: {
    formule: 'kg/ha de formule = besoin (kg/ha) × 100 ÷ teneur (%) ; la plus petite dose est retenue, le reste est complété par des engrais simples',
    cles: {},
  },
  conversions: {
    formule: '1 ha = 10 000 m² ; 1 alqueire paulista = 2,42 ha ; 1 alqueire mineiro = 4,84 ha ; 1 sac = 60 kg (50 kg pour le riz)',
    cles: {},
  },
  irrigation: {
    formule: 'ETc = ET₀ × Kc ; lame brute = (ETc × jours − pluie) ÷ efficacité ; durée = lame brute ÷ intensité (débit ÷ surface par émetteur)',
    cles: {},
  },
}

const nombreFr = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 6 })

/** « Saturation par bases actuelle, V₁ (%) : 40 » ; une clé inconnue garde son nom (déjà limité à un identifiant). */
export function ligneDonnee(calculateur: Calculateur, cle: string, valeur: number): string {
  return `- ${FICHES[calculateur].cles[cle] ?? cle} : ${nombreFr.format(valeur)}`
}
