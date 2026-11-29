import { describe, expect, it } from 'vitest'
import { construireMessage, PROMPT_SYSTEME, promptSysteme, retirerRaisonnement } from './llm'
import { ligneDonnee } from './libelles'

describe('libellés envoyés au modèle', () => {
  it('décrit V₁, la CTC et le PRNT pour ce qu\'ils sont (et non un pH ou un rendement)', () => {
    const message = construireMessage({ calculateur: 'chaulage', donnees: { v1: 40, v2: 70, ctc: 10, prnt: 80 }, resultat: { tHa: 3.75 } })
    expect(message).toContain('- Saturation par bases actuelle, V₁ (%) : 40')
    expect(message).toContain("- Capacité d'échange cationique à pH 7, CTC ou T (cmolc/dm³) : 10")
    expect(message).toContain('- PRNT du calcaire, son pouvoir de neutralisation réel (%) : 80')
    expect(message).toContain('- Calcaire commercial à apporter (t/ha) : 3,75')
    expect(message).toContain('Formule utilisée : NC (t/ha) = (V₂ − V₁) × CTC ÷ PRNT')
  })

  it('garde le nom brut d\'une clé inconnue', () => {
    expect(ligneDonnee('fumure', 'dose', 500)).toBe('- dose : 500')
  })

  it('décrit aussi les clés de fumure, conversions et irrigation', () => {
    expect(ligneDonnee('fumure', 'complementK', 25.5)).toBe('- Complément en chlorure de potassium, 60 % K₂O (kg/ha) : 25,5')
    expect(ligneDonnee('conversions', 'surfaceAlqueirePaulista', 1)).toBe('- Surface (alqueires paulistas) : 1')
    expect(ligneDonnee('irrigation', 'dureeMinutes', 115)).toBe("- Temps d'arrosage (minutes) : 115")
  })
})

describe('prompt système par calculateur', () => {
  it('ajoute au chaulage que V₁ et V₂ ne sont jamais un pH', () => {
    expect(promptSysteme('chaulage')).toBe(`${PROMPT_SYSTEME} V₁ et V₂ sont des saturations par bases en %, jamais un pH. Ne parle pas de pH.`)
  })

  it('garde le prompt commun pour un calculateur sans consigne', () => {
    expect(promptSysteme('semis')).toBe(PROMPT_SYSTEME)
  })
})

describe('retirerRaisonnement', () => {
  it('retire les blocs <think> ou <thinking>, et coupe un bloc jamais refermé', () => {
    expect(retirerRaisonnement('<think>a</think> B')).toBe('B')
    expect(retirerRaisonnement('<THINKING>a\nb</THINKING>\nB')).toBe('B')
    expect(retirerRaisonnement('A <think>raisonnement coupé')).toBe('A')
    expect(retirerRaisonnement('Texte normal.')).toBe('Texte normal.')
  })
})
