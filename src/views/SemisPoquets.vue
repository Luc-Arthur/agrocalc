<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import Avertissement from '../components/calc/Avertissement.vue'
import ChampNombre from '../components/calc/ChampNombre.vue'
import EnTete from '../components/calc/EnTete.vue'
import ExplicationIA from '../components/calc/ExplicationIA.vue'
import ListeCalculateurs from '../components/calc/ListeCalculateurs.vue'
import ModeSemis from '../components/calc/ModeSemis.vue'
import { formater, formaterCourt, lireNombre } from '../calculs/format'
import { calculerPoquets, culturesPoquets, verifierPoquets, type CulturePoquets } from '../calculs/poquets'
import { arrondir } from '../ia/client'

// Départ : maïs selon la fiche INRAB
const culture = ref<CulturePoquets>('mais')
const saisie = reactive({ entreLignes: '80', entrePoquets: '40', grainesParPoquet: '2', plantsGardes: '2', pmg: '300', surface: '' })

function choisirCulture() {
  const c = culturesPoquets[culture.value]
  saisie.entreLignes = String(c.entreLignes)
  saisie.entrePoquets = String(c.entrePoquets)
  saisie.grainesParPoquet = String(c.grainesParPoquet)
  saisie.plantsGardes = String(c.plantsGardes)
  saisie.pmg = String(c.pmg)
}

const donnees = computed(() => ({
  entreLignes: lireNombre(saisie.entreLignes),
  entrePoquets: lireNombre(saisie.entrePoquets),
  grainesParPoquet: lireNombre(saisie.grainesParPoquet),
  plantsGardes: lireNombre(saisie.plantsGardes),
  pmg: lireNombre(saisie.pmg),
}))
const erreurs = computed(() => verifierPoquets(donnees.value))
const resultat = computed(() => calculerPoquets(donnees.value))

// Surface facultative : pour connaître les totaux de la parcelle
const surface = computed(() => lireNombre(saisie.surface))
const erreurSurface = computed(() => (saisie.surface.trim() === '' || surface.value > 0 ? undefined : 'Entrez une surface supérieure à 0.'))
const avecSurface = computed(() => !!resultat.value && saisie.surface.trim() !== '' && !erreurSurface.value)

const kg = computed(() => (resultat.value ? formater(resultat.value.kgParHectare, 1) : '—'))
const entier = (v: number) => formater(Math.round(v))
const densite = computed(() => (resultat.value ? entier(resultat.value.plantsParHectare) : '—'))

const resume = computed(() => {
  if (!resultat.value) return ''
  const r = resultat.value
  const d = donnees.value
  return [
    `Densité de semis (${culturesPoquets[culture.value].nom.toLowerCase()}, en poquets) : ${densite.value} plants/ha après démariage`,
    `${entier(r.poquetsParHectare)} poquets/ha · ${kg.value} kg de semences/ha`,
    avecSurface.value ? `Pour ${formaterCourt(surface.value)} ha : ${formater(r.kgParHectare * surface.value, 1)} kg de semences, ${entier(r.poquetsParHectare * surface.value)} poquets` : '',
    `${formaterCourt(d.entreLignes)} × ${formaterCourt(d.entrePoquets)} cm · ${d.grainesParPoquet} graines par poquet, ${d.plantsGardes} gardés · PMG ${formaterCourt(d.pmg)} g`,
    'Calculé avec AgroCalc : https://luc-arthur.github.io/agrocalc/#/semis/poquets',
  ]
    .filter(Boolean)
    .join('\n')
})

// Données envoyées à l'IA : uniquement des nombres, arrondis comme à l'écran
const donneesIA = computed(() =>
  resultat.value ? { ...donnees.value, ...(avecSurface.value ? { surfaceHa: surface.value } : {}) } : null,
)
const resultatIA = computed(() =>
  resultat.value
    ? {
        poquetsParHectare: arrondir(resultat.value.poquetsParHectare, 0),
        plantsParHectare: arrondir(resultat.value.plantsParHectare, 0),
        grainesParHectare: arrondir(resultat.value.grainesParHectare, 0),
        kgParHectare: arrondir(resultat.value.kgParHectare, 1),
      }
    : null,
)

const copie = ref(false)
async function copier() {
  if (!resume.value) return
  try {
    await navigator.clipboard.writeText(resume.value)
    copie.value = true
    setTimeout(() => (copie.value = false), 1500)
  } catch {
    window.prompt('Copiez le résultat :', resume.value)
  }
}
</script>

<template>
  <div
    class="mx-auto grid max-w-[1440px] grid-cols-1 gap-5 px-4 pb-8 pt-4 lg:grid-cols-[248px_minmax(0,1fr)_minmax(0,472px)] lg:items-start lg:gap-10 lg:px-12 lg:pb-12 lg:pt-8"
  >
    <ListeCalculateurs />

    <div class="contents lg:grid lg:min-w-0 lg:gap-7">
      <EnTete index="01" titre="Densité de semis" sous-titre="Semis en poquets : plants par hectare après démariage" class="order-1 lg:order-none" />
      <ModeSemis actif="poquets" class="order-1 lg:order-none" />

      <!-- Vos données -->
      <section class="order-3 lg:order-none" aria-labelledby="titre-donnees">
        <h2 id="titre-donnees" class="kicker mb-3">Vos données</h2>
        <div class="grid grid-cols-1 gap-[18px] lg:grid-cols-2 lg:gap-x-6 lg:gap-y-5">
          <div class="lg:col-span-2">
            <label for="culture" class="mb-2 flex justify-between text-[15px] font-bold leading-5">
              <span>Culture</span><span class="font-normal text-ink-2">valeurs des fiches techniques du Bénin</span>
            </label>
            <div class="relative flex h-16 items-center rounded border-2 border-line bg-paper focus-within:border-ink focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-pencil">
              <select id="culture" v-model="culture" class="h-full w-full min-w-0 appearance-none bg-transparent pl-4 pr-14 text-[22px] font-bold outline-none" @change="choisirCulture">
                <option v-for="(c, cle) in culturesPoquets" :key="cle" :value="cle">{{ c.nom }}</option>
              </select>
              <svg class="icon pointer-events-none absolute right-4" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
            </div>
            <p class="mt-2 text-sm leading-5 text-ink-2">{{ culturesPoquets[culture].source }}</p>
          </div>
          <ChampNombre id="entre-lignes" v-model="saisie.entreLignes" label="Entre les lignes" unite="cm" :erreur="erreurs.entreLignes" />
          <ChampNombre id="entre-poquets" v-model="saisie.entrePoquets" label="Entre les poquets" aide="sur la ligne" unite="cm" :erreur="erreurs.entrePoquets" />
          <ChampNombre id="graines" v-model="saisie.grainesParPoquet" label="Graines par poquet" unite="graines" indication="2 à 3 selon la qualité de la semence : plus elle germe mal, plus on en met." :erreur="erreurs.grainesParPoquet" />
          <ChampNombre id="plants" v-model="saisie.plantsGardes" label="Plants gardés au démariage" unite="plants" :erreur="erreurs.plantsGardes" />
          <ChampNombre id="pmg" v-model="saisie.pmg" label="Poids de mille grains" aide="PMG" unite="g" indication="Moyenne indicative : pesez 1 000 graines de votre lot pour plus de précision." :erreur="erreurs.pmg" />
          <ChampNombre id="surface" v-model="saisie.surface" label="Surface à emblaver" aide="facultatif" unite="ha" indication="Pour connaître les totaux de la parcelle." :erreur="erreurSurface" />
        </div>
      </section>

      <!-- Formule -->
      <section class="order-4 border-2 border-ink bg-paper-2 p-5 lg:order-none" aria-labelledby="titre-formule">
        <h2 id="titre-formule" class="kicker">Formule</h2>
        <p class="mono mt-3 border-[1.5px] border-line bg-paper px-3.5 py-3 text-base font-semibold leading-[26px] [overflow-wrap:anywhere]">
          poquets/ha = 100 000 000 ÷ (entre lignes × entre poquets)<br />plants/ha = poquets/ha × plants gardés<br />kg/ha = poquets × graines par poquet × PMG ÷ 1 000 000
        </p>
        <p v-if="resultat" class="mono mt-3 text-base leading-[26px] text-ink-2 [overflow-wrap:anywhere]">
          = 100 000 000 ÷ ({{ formaterCourt(donnees.entreLignes) }} × {{ formaterCourt(donnees.entrePoquets) }}) = {{ entier(resultat.poquetsParHectare) }} poquets<br />
          = {{ entier(resultat.poquetsParHectare) }} × {{ donnees.plantsGardes }} = <b class="highlight font-semibold">{{ densite }} plants/ha</b><br />
          = {{ entier(resultat.poquetsParHectare) }} × {{ donnees.grainesParPoquet }} × {{ formaterCourt(donnees.pmg) }} ÷ 1 000 000 =
          <b class="font-semibold text-ink">{{ kg }} kg/ha</b>
        </p>
        <p class="mt-3 text-base leading-6">
          Un hectare fait 100 m × 100 m, soit 100 millions de cm². Chaque poquet occupe un rectangle « entre lignes × entre poquets ».
          On sème plusieurs graines par poquet pour compenser celles qui ne lèvent pas, puis on démarie : les plants en trop sont arrachés
          pour ne garder que les plus vigoureux, en général 2 par poquet. La densité s'exprime donc en plants par hectare, après démariage.
        </p>
      </section>
    </div>

    <!-- Résultat -->
    <div class="order-2 grid gap-4 lg:sticky lg:top-24 lg:order-none">
      <section class="panel p-5 lg:p-7" aria-live="polite" aria-labelledby="titre-resultat">
        <p class="flex justify-between gap-2">
          <span id="titre-resultat" class="kicker">Densité après démariage</span>
          <span class="kicker">{{ culturesPoquets[culture].nom }}</span>
        </p>
        <p class="mt-3.5 flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <span
            class="mono -ml-1.5 inline-block -rotate-[0.6deg] rounded-[3px] bg-marker px-2.5 pb-1 pt-0.5 text-[64px] font-semibold leading-[64px] tracking-[-0.04em] text-on-marker lg:text-[84px] lg:leading-[84px]"
            >{{ densite }}</span
          >
          <span class="mono text-[22px] font-semibold lg:text-[26px]">plants/ha<small class="block text-[15px] font-medium text-ink-2">{{ donnees.plantsGardes }} par poquet</small></span>
        </p>

        <dl v-if="resultat" class="mt-4 border-t-[1.5px] border-dashed border-line">
          <div class="result-row">
            <dt>Poquets par hectare</dt>
            <dd class="mono text-lg font-semibold">{{ entier(resultat.poquetsParHectare) }}</dd>
          </div>
          <div class="result-row">
            <dt>Graines à semer</dt>
            <dd class="mono text-lg font-semibold">{{ entier(resultat.grainesParHectare) }} <span class="text-ink-2">/ha</span></dd>
          </div>
          <div class="result-row">
            <dt>Semences à prévoir</dt>
            <dd class="mono text-lg font-semibold">{{ kg }} <span class="text-ink-2">kg/ha</span></dd>
          </div>
          <template v-if="avecSurface">
            <div class="result-row">
              <dt>Semences pour {{ formaterCourt(surface) }} ha</dt>
              <dd class="mono text-lg font-semibold">{{ formater(resultat.kgParHectare * surface, 1) }} <span class="text-ink-2">kg</span></dd>
            </div>
            <div class="result-row">
              <dt>Poquets pour {{ formaterCourt(surface) }} ha</dt>
              <dd class="mono text-lg font-semibold">{{ entier(resultat.poquetsParHectare * surface) }}</dd>
            </div>
          </template>
        </dl>
        <p v-if="resultat && donnees.plantsGardes < donnees.grainesParPoquet" class="mt-3 text-[15px] leading-5">
          <b>Démariage :</b> gardez {{ donnees.plantsGardes }} plant{{ donnees.plantsGardes > 1 ? 's' : '' }} par poquet, environ 15 jours après le semis.
        </p>

        <button
          type="button"
          class="mt-[18px] inline-flex h-14 w-full items-center justify-center gap-2 rounded border-2 px-3 font-bold disabled:opacity-50"
          :class="copie ? 'border-on-marker bg-marker text-on-marker' : 'border-ink bg-ink text-paper'"
          :disabled="!resultat"
          @click="copier"
        >
          <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="9" width="11" height="11" /><path d="M15 9V4H4v11h5" /></svg>
          {{ copie ? 'Copié' : 'Copier le résultat' }}
        </button>
        <ExplicationIA class="mt-2" calculateur="poquets" :donnees="donneesIA" :resultat="resultatIA" />
      </section>
      <Avertissement class="hidden lg:flex" />
    </div>

    <Avertissement class="order-5 lg:hidden" />
  </div>
</template>
