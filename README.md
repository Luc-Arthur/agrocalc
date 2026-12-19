# 🌱 AgroCalc

Calculateurs agronomiques en ligne : **densité de semis (en ligne ou en poquets), chaulage, fumure NPK, conversions d'unités et irrigation**. On entre ses valeurs, le résultat s'affiche tout de suite, avec la formule utilisée.

🔗 **Démo :** [luc-arthur.github.io/agrocalc](https://luc-arthur.github.io/agrocalc/)

> 🚧 **En construction.** Projet de ma série « un projet par semaine ». Je suis étudiant en agronomie à l'UFSM (Santa Maria, Brésil) et développeur web.

---

## 🗺️ Feuille de route

- [x] Structure de l'application et mise en ligne automatique sur GitHub Pages
- [x] Densité de semis en ligne : kg de semences par hectare, graines par mètre de rang
- [x] Densité de semis en poquets : plants par hectare après démariage, préréglages béninois (maïs, sorgho, niébé, arachide) — suite au retour d'un ingénieur agronome
- [x] Chaulage : t de calcaire par hectare (saturation par bases), jauge de saturation
- [x] Fumure NPK : kg d'engrais commercial par hectare, compléments en engrais simples, bilan par nutriment
- [x] Conversions : hectare, m², alqueire, acre, sacs par hectare, surfaces dessinées à l'échelle
- [x] Irrigation : besoin en eau (mm/jour) et temps d'arrosage — idée proposée en commentaire LinkedIn
- [ ] Interface en français et en portugais
- [ ] Tests des formules et version 1.0

## 🛠️ Stack

Vue 3 (Composition API) · TypeScript · Vue Router · Tailwind CSS 4 · Vite · Vitest · GitHub Actions + GitHub Pages

## 🚀 Lancer en local

```bash
git clone https://github.com/Luc-Arthur/agrocalc.git
cd agrocalc
npm install
npm run dev
npm test   # tests des formules
```

## 🤖 Déployer le relais IA

Le dossier [`worker/`](worker/) contient un Cloudflare Worker qui relaie les demandes d'explication vers un LLM compatible OpenAI. La clé d'API reste dans le Worker : elle n'apparaît ni dans le site, ni dans le dépôt. L'IA explique un résultat déjà calculé, elle ne calcule jamais de dose.

- Route `POST /expliquer`, corps `{ calculateur, donnees, resultat }` (nombres uniquement, 30 clés et 4 Ko au maximum), réponse `{ texte }` ou `{ erreur }`.
- Route `POST /extraire`, corps `{ texte }` (2 000 caractères au maximum) : repère V % et CTC dans une analyse de sol collée, réponse `{ v1, ctc }`. Une valeur hors plage ou absente du texte devient `null`, et le site demande toujours confirmation avant de remplir les champs.
- Appels acceptés seulement depuis `https://luc-arthur.github.io` et `http://localhost:5173`, 10 requêtes par minute et par IP.

**En local**, avec FreeLLMAPI ou tout autre serveur compatible OpenAI :

```bash
cd worker
npm install
cp .dev.vars.example .dev.vars   # renseigner LLM_BASE_URL (http://localhost:…/v1), LLM_MODEL, LLM_API_KEY
npm run dev                      # relais sur http://localhost:8787
curl -X POST http://localhost:8787/expliquer \
  -H "Origin: http://localhost:5173" -H "Content-Type: application/json" \
  -d '{"calculateur":"chaulage","donnees":{"v1":40,"v2":70,"ctc":10,"prnt":80},"resultat":{"tHa":3.75}}'
```

**En production** :

```bash
cd worker
npx wrangler login                   # connexion au compte Cloudflare
# renseigner LLM_BASE_URL et LLM_MODEL du fournisseur dans wrangler.toml ([vars])
npx wrangler secret put LLM_API_KEY  # la clé est demandée au clavier, jamais écrite dans un fichier
npx wrangler deploy                  # affiche l'URL du relais : https://agrocalc-ia.<compte>.workers.dev
```

`npm test` (dans `worker/`) lance les tests du relais : validation, CORS, limite de débit, délai et masquage des erreurs.

## ⚠️ Avertissement

Les résultats sont des estimations à visée pédagogique. Ils ne remplacent pas une analyse de sol ni les recommandations officielles de votre région (par exemple le Manuel de calagem et adubação RS/SC).

---

**Luc-Arthur LAWALE** · [LinkedIn](https://www.linkedin.com/in/luc-arthur-lawale-00a489334)
