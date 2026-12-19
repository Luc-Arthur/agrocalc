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
  poquets: {
    formule: 'poquets/ha = 100 000 000 ÷ (entre lignes × entre poquets), écartements en cm ; densité (plants/ha) = poquets/ha × plants gardés au démariage ; semences (kg/ha) = poquets/ha × graines par poquet × PMG ÷ 1 000 000',
    cles: {
      entreLignes: 'Écartement entre les lignes (cm)',
      entrePoquets: 'Écartement entre les poquets sur la ligne (cm)',
      grainesParPoquet: 'Graines semées par poquet',
      plantsGardes: 'Plants gardés par poquet au démariage',
      pmg: 'Poids de mille grains, PMG (g)',
      surfaceHa: 'Surface à emblaver (ha)',
      poquetsParHectare: 'Poquets par hectare',
      plantsParHectare: 'Densité après démariage (plants/ha)',
      grainesParHectare: 'Graines à semer par hectare',
      kgParHectare: 'Semences à prévoir (kg/ha)',
    },
    consigne:
      "Semis manuel en poquets, courant au Bénin : on sème plusieurs graines par trou puis on démarie. La densité s'exprime en plants par hectare après démariage. Le nombre de graines par poquet dépend de la qualité de la semence.",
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
    cles: {
      besoinN: "Besoin en azote, N (kg/ha)",
      besoinP: 'Besoin en phosphore, P₂O₅ (kg/ha)',
      besoinK: 'Besoin en potassium, K₂O (kg/ha)',
      teneurN: "Teneur en N de l'engrais (%)",
      teneurP: "Teneur en P₂O₅ de l'engrais (%)",
      teneurK: "Teneur en K₂O de l'engrais (%)",
      surfaceHa: 'Surface de la parcelle (ha)',
      doseKgHa: "Engrais à apporter (kg/ha)",
      sacsParHa: 'Sacs de 50 kg par hectare',
      complementN: 'Complément en urée, 45 % N (kg/ha)',
      complementP: 'Complément en superphosphate triple, 46 % P₂O₅ (kg/ha)',
      complementK: 'Complément en chlorure de potassium, 60 % K₂O (kg/ha)',
      excesN: 'N apporté au-delà du besoin (kg/ha)',
      excesP: 'P₂O₅ apporté au-delà du besoin (kg/ha)',
      excesK: 'K₂O apporté au-delà du besoin (kg/ha)',
      totalKg: "Engrais pour toute la parcelle (kg)",
    },
  },
  conversions: {
    formule: '1 ha = 10 000 m² ; 1 alqueire paulista = 2,42 ha ; 1 alqueire mineiro = 4,84 ha ; 1 acre ≈ 0,405 ha ; sacs/ha × poids du sac = kg/ha',
    cles: {
      surfaceHa: 'Surface (ha)',
      surfaceM2: 'Surface (m²)',
      surfaceAlqueirePaulista: 'Surface (alqueires paulistas)',
      surfaceAlqueireMineiro: 'Surface (alqueires mineiros)',
      surfaceAcre: 'Surface (acres)',
      rendementScHa: 'Rendement (sacs/ha)',
      rendementKgHa: 'Rendement (kg/ha)',
      rendementTHa: 'Rendement (t/ha)',
      poidsSacKg: "Poids d'un sac (kg)",
    },
  },
  irrigation: {
    formule: 'ETc = ET₀ × Kc ; lame brute = (ETc × jours − pluie) ÷ efficacité ; durée = lame brute ÷ intensité (débit ÷ surface par émetteur)',
    cles: {
      et0: 'Évapotranspiration de référence, ET₀ (mm/jour)',
      kc: 'Coefficient cultural, Kc',
      intervalle: 'Jours entre deux arrosages',
      pluie: "Pluie utile sur l'intervalle (mm)",
      efficacite: "Efficacité du système d'irrigation (%)",
      debit: "Débit d'un émetteur (L/h)",
      espacementLigne: 'Espacement entre émetteurs sur la ligne (m)',
      espacementEntreLignes: 'Espacement entre lignes (m)',
      surfaceHa: 'Surface de la parcelle (ha)',
      etcMmJour: 'Besoin de la culture, ETc (mm/jour)',
      lameNetteMm: 'Eau à apporter après la pluie, lame nette (mm)',
      lameBruteMm: 'Eau à appliquer avec les pertes, lame brute (mm)',
      intensiteMmH: "Intensité d'arrosage (mm/h)",
      dureeMinutes: "Temps d'arrosage (minutes)",
      volumeM3Ha: "Volume d'eau par arrosage (m³/ha)",
      volumeTotalM3: "Volume d'eau pour toute la parcelle (m³)",
    },
  },
}

const nombreFr = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 6 })

/** « Saturation par bases actuelle, V₁ (%) : 40 » ; une clé inconnue garde son nom (déjà limité à un identifiant). */
export function ligneDonnee(calculateur: Calculateur, cle: string, valeur: number): string {
  return `- ${FICHES[calculateur].cles[cle] ?? cle} : ${nombreFr.format(valeur)}`
}
