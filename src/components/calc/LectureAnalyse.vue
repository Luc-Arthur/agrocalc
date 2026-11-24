<script setup lang="ts">
import { ref, useId, watch } from 'vue'
import { formaterCourt } from '../../calculs/format'
import { CARACTERES_MAX_ANALYSE, ErreurIA, extraireAnalyse, MESSAGES, urlIA, type ValeursAnalyse } from '../../ia/client'

// « Remplir depuis mon analyse de sol » : l'IA repère V % et CTC dans le texte collé,
// l'utilisateur les vérifie, et rien n'est reporté dans les champs sans son accord.
const emit = defineEmits<{ utiliser: [valeurs: { v1?: number; ctc?: number }] }>()

// Sans relais configuré, le composant n'apparaît pas du tout
const actif = urlIA() !== undefined
const id = useId()

const ouvert = ref(false)
const texte = ref('')
const chargement = ref(false)
const erreur = ref('')
const trouve = ref<ValeursAnalyse | null>(null)
const reporte = ref('')
let demande: AbortController | null = null

function oublierLecture() {
  demande?.abort()
  demande = null
  chargement.value = false
  erreur.value = ''
  trouve.value = null
}

// Le texte change : les valeurs lues ne lui correspondent plus
watch(texte, oublierLecture)

function basculer() {
  ouvert.value = !ouvert.value
  reporte.value = ''
  if (!ouvert.value) oublierLecture()
}

async function lire() {
  if (!texte.value.trim() || chargement.value) return
  oublierLecture()
  const controleur = new AbortController()
  demande = controleur
  chargement.value = true
  try {
    const valeurs = await extraireAnalyse(texte.value, { signal: controleur.signal })
    if (demande === controleur) trouve.value = valeurs
  } catch (e) {
    if (demande !== controleur) return // demande annulée entre-temps
    erreur.value = e instanceof ErreurIA ? e.message : MESSAGES.indisponible
  } finally {
    if (demande === controleur) {
      chargement.value = false
      demande = null
    }
  }
}

function utiliser() {
  const t = trouve.value
  if (!t || (t.v1 === null && t.ctc === null)) return
  emit('utiliser', { ...(t.v1 !== null ? { v1: t.v1 } : {}), ...(t.ctc !== null ? { ctc: t.ctc } : {}) })
  reporte.value =
    t.v1 !== null && t.ctc !== null
      ? 'V₁ et CTC ont été reportées dans les champs ci-dessous.'
      : t.v1 !== null
        ? 'V₁ a été reportée ci-dessous ; complétez la CTC à la main.'
        : 'La CTC a été reportée ci-dessous ; complétez V₁ à la main.'
  ouvert.value = false
  texte.value = ''
}
</script>

<template>
  <div v-if="actif" class="mb-4 min-w-0">
    <button
      type="button"
      class="inline-flex min-h-12 items-center gap-2 text-left font-bold text-pencil underline decoration-2 underline-offset-[3px]"
      :aria-expanded="ouvert"
      :aria-controls="`${id}-zone`"
      @click="basculer"
    >
      <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h9l4 4v14H6zM14 3v5h5M9 13h7M9 17h5" /></svg>
      Remplir depuis mon analyse de sol
    </button>
    <p v-if="reporte" class="mt-1 text-sm leading-5 text-ink-2" role="status">{{ reporte }}</p>

    <div v-if="ouvert" :id="`${id}-zone`" class="mt-2 grid min-w-0 gap-3 border-2 border-ink bg-paper-2 p-4">
      <div class="min-w-0">
        <label :for="`${id}-texte`" class="mb-2 flex justify-between gap-2 text-[15px] font-bold leading-5">
          <span>Texte de votre analyse</span>
          <span class="mono font-normal text-ink-2">{{ texte.length }} / {{ CARACTERES_MAX_ANALYSE }}</span>
        </label>
        <textarea
          :id="`${id}-texte`"
          v-model="texte"
          rows="6"
          :maxlength="CARACTERES_MAX_ANALYSE"
          class="mono block w-full min-w-0 resize-y rounded border-2 border-line bg-paper p-3 text-sm leading-5 outline-none focus:border-ink focus:outline-3 focus:outline-offset-2 focus:outline-pencil"
          placeholder="Collez ici le rapport du laboratoire, ou au moins les lignes « V % » et « CTC pH 7 »."
          :aria-describedby="`${id}-aide`"
        />
        <p :id="`${id}-aide`" class="mt-1.5 text-sm leading-5 text-ink-2">
          Le texte est envoyé à un service d'IA pour être lu. Retirez votre nom et votre adresse avant de le coller.
        </p>
      </div>

      <button
        type="button"
        class="inline-flex h-14 w-full items-center justify-center gap-2 rounded border-2 border-ink bg-paper px-3 font-bold hover:bg-paper-2 disabled:opacity-50 disabled:hover:bg-paper"
        :disabled="!texte.trim() || chargement"
        :aria-busy="chargement"
        @click="lire"
      >
        <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" /><path d="M15.5 15.5L21 21" /></svg>
        {{ chargement ? 'Lecture en cours…' : "Lire l'analyse" }}
      </button>

      <div aria-live="polite" class="min-w-0">
        <p v-if="erreur" class="text-sm font-bold text-danger" role="alert">{{ erreur }}</p>

        <p v-else-if="trouve && trouve.v1 === null && trouve.ctc === null" class="note">
          <svg class="icon !size-5 text-ink" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 11v6M12 7v.5" /></svg>
          <span>
            <b class="text-ink">Aucune valeur trouvée.</b> Ni la saturation par bases (V %) ni la CTC à pH 7 n'ont été repérées dans ce texte.
            Vérifiez le texte collé, ou remplissez les champs à la main.
          </span>
        </p>

        <div v-else-if="trouve" class="panel p-4">
          <p class="kicker">Valeurs trouvées</p>
          <dl class="mt-2 border-t-[1.5px] border-dashed border-line">
            <div class="result-row">
              <dt>Saturation actuelle (V₁)</dt>
              <dd v-if="trouve.v1 !== null" class="mono text-lg font-semibold">{{ formaterCourt(trouve.v1) }} <span class="text-ink-2">%</span></dd>
              <dd v-else class="text-ink-2">non trouvée</dd>
            </div>
            <div class="result-row">
              <dt>CTC à pH 7</dt>
              <dd v-if="trouve.ctc !== null" class="mono text-lg font-semibold">{{ formaterCourt(trouve.ctc) }} <span class="text-ink-2">cmolc/dm³</span></dd>
              <dd v-else class="text-ink-2">non trouvée</dd>
            </div>
          </dl>
          <p class="kicker mt-3">Lu par IA, à comparer avec votre analyse</p>
          <div class="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
            <button type="button" class="inline-flex h-14 items-center justify-center gap-2 rounded border-2 border-ink bg-ink px-3 font-bold text-paper" @click="utiliser">
              <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12l5 5 9-10" /></svg>
              Utiliser ces valeurs
            </button>
            <button type="button" class="inline-flex h-14 items-center justify-center rounded border-2 border-ink bg-paper px-4 font-bold hover:bg-paper-2" @click="trouve = null">
              Annuler
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
