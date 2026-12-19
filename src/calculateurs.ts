// Liste des calculateurs : utilisée par le menu, l'accueil et les pages
export interface Calculateur {
  slug: string
  index: string
  titre: string
  description: string
  unite: string
  formule: string
  disponible: boolean
}

export const calculateurs: Calculateur[] = [
  {
    slug: 'semis',
    index: '01',
    titre: 'Densité de semis',
    description: 'plants par hectare et semences à prévoir, en ligne ou en poquets',
    unite: 'pl/ha',
    formule: 'pl/ha = poquets/ha × plants gardés',
    disponible: true,
  },
  {
    slug: 'chaulage',
    index: '02',
    titre: 'Chaulage',
    description: 't de calcaire par hectare · saturation par bases',
    unite: 't/ha',
    formule: 'NC = (V₂ − V₁) × CTC ÷ PRNT',
    disponible: true,
  },
  {
    slug: 'fumure',
    index: '03',
    titre: 'Fumure NPK',
    description: "kg d'engrais commercial par hectare, ex. 04-14-08",
    unite: 'kg/ha',
    formule: 'kg/ha = besoin (kg/ha) × 100 ÷ teneur (%)',
    disponible: true,
  },
  {
    slug: 'conversions',
    index: '04',
    titre: 'Conversions',
    description: 'hectare, m², alqueire, acre, sacs par hectare',
    unite: 'ha ⇄ m²',
    formule: '1 ha = 10 000 m² · 1 alq. SP = 2,42 ha · 1 sc = 60 kg',
    disponible: true,
  },
  {
    slug: 'irrigation',
    index: '05',
    titre: 'Irrigation',
    description: "besoin en eau (mm/jour) et temps d'arrosage",
    unite: 'mm · h',
    formule: 'ETc = ET₀ × Kc · durée = lame ÷ intensité',
    disponible: true,
  },
]
