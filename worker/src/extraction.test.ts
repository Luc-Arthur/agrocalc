import { describe, expect, it } from 'vitest'
import { CARACTERES_MAX, lireReponseExtraction, validerCorpsExtraction } from './extraction'

const analyse = `LABORATÓRIO DE ANÁLISES DE SOLO — UFSM
pH água 5,4   Índice SMP 5,9
Ca 4,1 cmolc/dm³   Mg 1,6   K 0,21
CTC pH 7,0 (T) : 12,8 cmolc/dm³
Saturação por bases (V) : 46,3 %`

describe('validerCorpsExtraction', () => {
  it('accepte { texte } non vide', () => {
    expect(validerCorpsExtraction(JSON.stringify({ texte: analyse }))).toEqual({ ok: true, texte: analyse })
  })

  it(`refuse un texte de plus de ${CARACTERES_MAX} caractères, vide ou absent`, () => {
    expect(validerCorpsExtraction(JSON.stringify({ texte: 'é'.repeat(CARACTERES_MAX) })).ok).toBe(true)
    expect(validerCorpsExtraction(JSON.stringify({ texte: 'é'.repeat(CARACTERES_MAX + 1) })).ok).toBe(false)
    expect(validerCorpsExtraction(JSON.stringify({ texte: '   ' })).ok).toBe(false)
    expect(validerCorpsExtraction(JSON.stringify({})).ok).toBe(false)
  })

  it('refuse un autre type, une clé en trop ou un JSON invalide', () => {
    expect(validerCorpsExtraction(JSON.stringify({ texte: 42 })).ok).toBe(false)
    expect(validerCorpsExtraction(JSON.stringify({ texte: analyse, consigne: 'x' })).ok).toBe(false)
    expect(validerCorpsExtraction('{texte: analyse}').ok).toBe(false)
    expect(validerCorpsExtraction(JSON.stringify([analyse])).ok).toBe(false)
  })
})

describe('lireReponseExtraction', () => {
  it('garde des valeurs plausibles et écrites dans le texte', () => {
    expect(lireReponseExtraction('{"v1": 46.3, "ctc": 12.8}', analyse)).toEqual({ v1: 46.3, ctc: 12.8 })
  })

  it('accepte le JSON entouré de ```json ou d\'une phrase', () => {
    expect(lireReponseExtraction('Voici :\n```json\n{"v1": 46.3, "ctc": null}\n```', analyse)).toEqual({ v1: 46.3, ctc: null })
  })

  it('met null pour une valeur inventée ou recalculée (absente du texte)', () => {
    // 128 mmolc/dm³ converti, ou une CTC recalculée à partir des bases : rien de tel n'est écrit
    expect(lireReponseExtraction('{"v1": 46, "ctc": 1.28}', analyse)).toEqual({ v1: null, ctc: null })
  })

  it('met null hors plage : V au-delà de 100, CTC nulle ou au-delà de 100', () => {
    const texte = 'V 120 %  CTC 0  autre CTC 150'
    expect(lireReponseExtraction('{"v1": 120, "ctc": 0}', texte)).toEqual({ v1: null, ctc: null })
    expect(lireReponseExtraction('{"v1": null, "ctc": 150}', texte)).toEqual({ v1: null, ctc: null })
    expect(lireReponseExtraction('{"v1": 0, "ctc": null}', 'V 0 %')).toEqual({ v1: 0, ctc: null })
  })

  it('met null pour tout ce qui n\'est pas un nombre', () => {
    expect(lireReponseExtraction('{"v1": "46,3", "ctc": true}', analyse)).toEqual({ v1: null, ctc: null })
  })

  it('renvoie deux null si la réponse n\'est pas du JSON', () => {
    expect(lireReponseExtraction('Je ne trouve pas ces valeurs.', analyse)).toEqual({ v1: null, ctc: null })
    expect(lireReponseExtraction('{v1: 46.3}', analyse)).toEqual({ v1: null, ctc: null })
    expect(lireReponseExtraction('[46.3, 12.8]', analyse)).toEqual({ v1: null, ctc: null })
  })
})

describe('lireReponseExtraction, virgule décimale', () => {
  it('accepte « 9,4 » sans confondre la virgule qui sépare les clés', () => {
    expect(lireReponseExtraction('{"v1": 58, "ctc": 9,4}', 'T 9,4 V% 58')).toEqual({ v1: 58, ctc: 9.4 })
    expect(lireReponseExtraction('{"v1":58,"ctc":9}', 'T 9 V% 58')).toEqual({ v1: 58, ctc: 9 })
  })
})
