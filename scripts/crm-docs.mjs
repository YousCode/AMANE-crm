// Paquet « AmaneDocs » du CRM historique : une seule source pour les devis, factures et carnets de séjour.
// Empaquette (esbuild, IIFE) les fonctions pures de packages/shared (docs.js, rules.js, i18n.js, devis-edit.js,
// exemples.js…) en `window.AmaneDocs`, puis l'injecte dans crm/index.html entre les marqueurs
//   /* @amane-docs:debut … */   …   /* @amane-docs:fin */
// Lancer après toute modification de ces fichiers : npm run build:crm-docs (aussi lancé par npm run build:vercel).
// Le test packages/shared/test/crm-docs.test.js échoue tant que le bloc injecté n'est pas à jour.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const SHARED = path.join(ROOT, 'packages/shared');
export const CRM = path.join(ROOT, 'crm/index.html');
export const SELF = fileURLToPath(import.meta.url);
export const COMMAND = 'npm run build:crm-docs';

/** Ce que le CRM historique utilise ; le reste du paquet partagé n'est pas embarqué. */
export const ENTRY = `export { devisDoc, carnetDoc, docShell, devisRows, echeancierAmounts, maisonInfo, fmtId, MAISON_FIELDS } from './docs.js';
export { devisTotals, docLang, round2 } from './rules.js';
export { UNITES, DEVIS_ST } from './constants.js';
export { lineNums, sectionTotals, canMove, moveLine, duplicateLine, ECH_PRESETS, echSum, echOk, echMessage, REPRISE_KEYS, reprendreDevis } from './devis-edit.js';
export { EXEMPLE_DEVIS, EXEMPLE_NUMERO, EXEMPLE_TITRE, EXEMPLE_PDF_PATH } from './exemples.js';
`;

const START_RE = /\/\* @amane-docs:debut[^*]*\*\//;
const END = '/* @amane-docs:fin */';
const norm = (s) => String(s).replace(/\r\n/g, '\n');
const sha = (s) => crypto.createHash('sha256').update(norm(s)).digest('hex').slice(0, 16);

/** Fichiers de packages/shared atteints depuis ENTRY (imports relatifs « ./x.js »), triés. Sans esbuild. */
export function sourceFiles() {
  const seen = new Set();
  const walk = (code) => {
    for (const m of code.matchAll(/(?:^|\n)\s*(?:import|export)\b[^;'"]*?from\s+['"](\.\/[^'"]+)['"]/g)) {
      const f = path.join(SHARED, m[1]);
      if (seen.has(f)) continue;
      seen.add(f);
      walk(fs.readFileSync(f, 'utf8'));
    }
  };
  walk(ENTRY);
  return [...seen].sort();
}

/** Empreinte des sources (fichiers partagés + ce script) : change dès qu'une source du paquet change. */
export function sourcesHash() {
  const files = [...sourceFiles(), SELF];
  return sha(files.map((f) => `${path.relative(ROOT, f).split(path.sep).join('/')}\n${norm(fs.readFileSync(f, 'utf8'))}`).join('\n\0\n'));
}

/** Bloc injecté actuellement dans crm/index.html : { head, code, sources, bloc } ou null. */
export function readBlock(html = fs.readFileSync(CRM, 'utf8')) {
  const m = START_RE.exec(html);
  if (!m) return null;
  const end = html.indexOf(END, m.index);
  if (end < 0) return null;
  const head = m[0];
  const code = html.slice(m.index + head.length, end);
  const g = (k) => (new RegExp(k + ' ([0-9a-f]{16})').exec(head) || [])[1] || '';
  return { start: m.index, end: end + END.length, head, code, sources: g('sources'), bloc: g('bloc') };
}

/** Vérifie la fraîcheur du bloc : liste des problèmes (vide = à jour). */
export function check(html) {
  const b = readBlock(html);
  if (!b) return ['marqueurs /* @amane-docs:debut */ … /* @amane-docs:fin */ absents de crm/index.html'];
  const out = [];
  if (b.sources !== sourcesHash()) out.push('les sources de packages/shared ont changé depuis la dernière injection');
  if (b.bloc !== sha(b.code)) out.push('le bloc injecté a été modifié à la main');
  return out;
}

/** Empaquette ENTRY en IIFE `AmaneDocs` (esbuild, présent dans node_modules via Vite). */
export async function bundle() {
  let esbuild;
  try { esbuild = await import('esbuild'); } catch {
    throw new Error('esbuild introuvable : lancez « npm install » à la racine (esbuild arrive avec Vite, apps/web).');
  }
  const r = await esbuild.build({
    stdin: { contents: ENTRY, resolveDir: SHARED, sourcefile: 'amane-docs.js', loader: 'js' },
    bundle: true, write: false, format: 'iife', globalName: 'AmaneDocs', platform: 'browser', target: 'es2019',
    minify: true, legalComments: 'none', charset: 'utf8', logLevel: 'silent',
  });
  // Dans une balise <script> en ligne : jamais « </script » ni « <!-- » littéraux.
  return r.outputFiles[0].text.trim().replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--');
}

/** Construit le bloc et l'injecte dans crm/index.html (avant le script principal la première fois). */
export async function inject() {
  const code = `\n${await bundle()}\n`;
  const head = `/* @amane-docs:debut — généré par « ${COMMAND} » depuis packages/shared (ne pas modifier à la main) · sources ${sourcesHash()} · bloc ${sha(code)} */`;
  const block = head + code + END;
  let html = fs.readFileSync(CRM, 'utf8');
  const b = readBlock(html);
  if (b) html = html.slice(0, b.start) + block + html.slice(b.end);
  else {
    const anchor = '\n<script>\n(function(){';
    const i = html.indexOf(anchor);
    if (i < 0) throw new Error('crm/index.html : script principal introuvable.');
    html = html.slice(0, i) + `\n<script>${block}</script>` + html.slice(i);
  }
  fs.writeFileSync(CRM, html);
  return { bytes: Buffer.byteLength(code), html };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  inject().then(({ bytes }) => {
    const left = check();
    if (left.length) { console.error('crm/index.html : ' + left.join(' ; ')); process.exit(1); }
    console.log(`crm/index.html : AmaneDocs injecté (${(bytes / 1024).toFixed(1)} Ko, sources ${sourcesHash()}).`);
  }).catch((e) => { console.error(e.message || e); process.exit(1); });
}
