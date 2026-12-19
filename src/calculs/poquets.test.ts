import { describe, expect, it } from 'vitest'
import { calculerPoquets, culturesPoquets, verifierPoquets } from './poquets'

const base = { entreLignes: 80, entrePoquets: 40, grainesParPoquet: 2, plantsGardes: 2, pmg: 300 }

describe('semis en poquets', () => {
  it('maïs 80 × 40 cm, 2 graines : 31 250 poquets et 18,75 kg/ha', () => {
    const r = calculerPoquets(base)!
    expect(r.poquetsParHectare).toBeCloseTo(31_250)
    expect(r.plantsParHectare).toBeCloseTo(62_500)
    expect(r.grainesParHectare).toBeCloseTo(62_500)
    expect(r.kgParHectare).toBeCloseTo(18.75)
  })

  it('le démariage réduit les plants, pas les graines à prévoir', () => {
    const r = calculerPoquets({ ...base, grainesParPoquet: 3, plantsGardes: 2 })!
    expect(r.grainesParHectare).toBeCloseTo(93_750)
    expect(r.plantsParHectare).toBeCloseTo(62_500)
    expect(r.kgParHectare).toBeCloseTo(28.125)
  })

  it('refuse de garder plus de plants que de graines', () => {
    expect(verifierPoquets({ ...base, grainesParPoquet: 2, plantsGardes: 3 }).plantsGardes).toBeDefined()
    expect(calculerPoquets({ ...base, grainesParPoquet: 2, plantsGardes: 3 })).toBeNull()
  })

  it('refuse les écartements nuls et les nombres de graines non entiers', () => {
    const e = verifierPoquets({ ...base, entreLignes: 0, grainesParPoquet: 2.5 })
    expect(e.entreLignes).toBeDefined()
    expect(e.grainesParPoquet).toBeDefined()
  })

  it('les préréglages restent dans les fourchettes des fiches techniques', () => {
    const kg = (c: keyof typeof culturesPoquets) => calculerPoquets(culturesPoquets[c])!.kgParHectare
    expect(kg('mais')).toBeGreaterThanOrEqual(15)
    expect(kg('mais')).toBeLessThanOrEqual(25)
    expect(kg('niebe')).toBeGreaterThanOrEqual(20)
    expect(kg('niebe')).toBeLessThanOrEqual(30)
    expect(kg('arachide')).toBeGreaterThanOrEqual(50)
    expect(kg('arachide')).toBeLessThanOrEqual(60)
    expect(kg('sorgho')).toBeGreaterThan(4)
    expect(kg('sorgho')).toBeLessThan(10)
  })
})
