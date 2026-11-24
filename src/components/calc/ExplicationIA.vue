<script setup lang="ts">
import { onUnmounted, ref, watch } from 'vue'
import { ErreurIA, expliquer, MESSAGES, urlIA, type CalculateurIA } from '../../ia/client'

// Bouton « Expliquer ce résultat » : l'IA commente un résultat déjà calculé, sans jamais le recalculer.
// null pour les données ou le résultat = pas de résultat valide : le bouton est désactivé.
const props = defineProps<{
  calculateur: CalculateurIA
  donnees: Record<string, number> | null
  resultat: Record<string, number> | null
}>()

// Sans relais configuré, le composant n'apparaît pas du tout
const actif = urlIA() !== undefined

const chargement = ref(false)
const texte = ref('')
const erreur = ref('')
let demande: AbortController | null = null

function effacer() {
  demande?.abort()
  demande = null
  chargement.value = false
  texte.value = ''
  erreur.value = ''
}

// Les données changent : l'explication affichée ne correspond plus, on l'efface
watch(() => JSON.stringify([props.calculateur, props.donnees, props.resultat]), effacer)
onUnmounted(() => demande?.abort())

async function demander() {
  if (!props.donnees || !props.resultat || chargement.value) return
  effacer()
  const controleur = new AbortController()
  demande = controleur
  chargement.value = true
  try {
    const reponse = await expliquer(props.calculateur, props.donnees, props.resultat, { signal: controleur.signal })
    if (demande === controleur) texte.value = reponse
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
</script>

<template>
  <div v-if="actif" class="grid gap-3">
    <button
      type="button"
      class="inline-flex h-14 w-full items-center justify-center gap-2 rounded border-2 border-ink bg-paper px-3 font-bold hover:bg-paper-2 disabled:opacity-50 disabled:hover:bg-paper"
      :disabled="!donnees || !resultat || chargement"
      :aria-busy="chargement"
      @click="demander"
    >
      <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v11H10l-6 4zM8 9h8M8 12h5" /></svg>
      {{ chargement ? 'Explication en cours…' : 'Expliquer ce résultat' }}
    </button>

    <div aria-live="polite">
      <div v-if="texte" class="note">
        <svg class="icon !size-5 text-ink" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v11H10l-6 4z" /></svg>
        <div class="min-w-0">
          <p class="whitespace-pre-line text-[15px] leading-[22px] text-ink [overflow-wrap:anywhere]">{{ texte }}</p>
          <p class="kicker mt-2">Généré par IA, à vérifier</p>
        </div>
      </div>
      <p v-else-if="erreur" class="text-sm font-bold text-danger" role="alert">{{ erreur }}</p>
    </div>
  </div>
</template>
