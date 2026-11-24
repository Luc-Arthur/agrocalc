/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** URL du relais IA (worker/), sans /expliquer. Absente : le bouton « Expliquer » est masqué. */
  readonly VITE_IA_URL?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
