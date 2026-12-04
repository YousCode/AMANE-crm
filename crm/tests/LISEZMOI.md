# Tests du CRM

`node crm/tests/e2e.js` : parcours complet (Playwright) avec une base partagée simulée (`mock.js`).

`node crm/tests/e2e-devis.js` : devis premium (gabarit partagé `window.AmaneDocs`, sections, précisions, échéancier,
reprise de l’exemple D-2026-0003, aperçu, bandeau « Exemple », ancien devis, téléphone 390 px).
Le paquet `AmaneDocs` est injecté dans `crm/index.html` par `npm run build:crm-docs` (voir `scripts/crm-docs.mjs`).
