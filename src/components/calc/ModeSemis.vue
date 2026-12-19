<script setup lang="ts">
// Bascule entre le semis en ligne (semoir) et le semis en poquets (à la main)
defineProps<{ actif: 'ligne' | 'poquets' }>()
</script>

<template>
  <nav class="grid grid-cols-2 gap-2" aria-label="Mode de semis">
    <RouterLink to="/semis" class="chip-btn inline-flex flex-col justify-center py-2 text-left leading-tight" :aria-pressed="actif === 'ligne'" :aria-current="actif === 'ligne' ? 'page' : undefined">
      En ligne<small class="font-sans text-[13px] font-normal opacity-80">semoir, population visée</small>
    </RouterLink>
    <RouterLink to="/semis/poquets" class="chip-btn inline-flex flex-col justify-center py-2 text-left leading-tight" :aria-pressed="actif === 'poquets'" :aria-current="actif === 'poquets' ? 'page' : undefined">
      En poquets<small class="font-sans text-[13px] font-normal opacity-80">à la main, avec démariage</small>
    </RouterLink>
  </nav>
</template>
