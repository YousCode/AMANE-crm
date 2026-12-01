// Éditeur de devis : logique pure partagée par le back-office React (apps/web) et le CRM historique (crm/index.html,
// via le paquet AmaneDocs). Une section (`type: 'section'`) est un intertitre sans montant ; les lignes qui la suivent
// lui appartiennent jusqu'à la section suivante. Aucune dépendance au navigateur ni à Node.
import { round2 } from './rules.js';

const isSec = (l) => Boolean(l && l.type === 'section');
const clone = (o) => JSON.parse(JSON.stringify(o));
const letter = (n) => { let s = ''; n += 1; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };

/** Numéro affiché de chaque ligne : « A », « B »… pour une section, « A1 », « A2 »… pour ses lignes, « 1 », « 2 »… avant toute section. */
export function lineNums(ls) {
  let sec = -1, n = 0;
  return (ls || []).map((l) => { if (isSec(l)) { sec++; n = 0; return letter(sec); } n++; return sec < 0 ? String(n) : letter(sec) + n; });
}

/** Sous-total HT de chaque section (indexé par la position de la section). */
export function sectionTotals(ls) {
  const out = {}; let cur = -1;
  (ls || []).forEach((l, i) => { if (isSec(l)) { cur = i; out[i] = 0; } else if (cur >= 0) out[cur] = round2(out[cur] + round2((+(l && l.q) || 0) * (+(l && l.pu) || 0))); });
  return out;
}

/** Fin (exclue) du bloc d'une section : index de la section suivante ou fin de liste. */
export function blockEnd(ls, i) { let j = i + 1; while (j < ls.length && !isSec(ls[j])) j++; return j; }
/** Début du bloc de section qui précède `i` (ou -1). */
function prevSection(ls, i) { for (let j = i - 1; j >= 0; j--) if (isSec(ls[j])) return j; return -1; }

/** Peut-on monter (`dir = -1`) / descendre (`dir = 1`) l'élément `i` ? Une section se déplace avec ses lignes, d'un bloc de section à l'autre. */
export function canMove(ls, i, dir) {
  if (!ls || i < 0 || i >= ls.length) return false;
  if (!isSec(ls[i])) return dir < 0 ? i > 0 : i < ls.length - 1;
  return dir < 0 ? prevSection(ls, i) >= 0 : blockEnd(ls, i) < ls.length;
}

/**
 * Monte (`dir = -1`) ou descend (`dir = 1`) l'élément `i`.
 * Ligne : échange avec sa voisine (elle peut ainsi passer d'une section à l'autre).
 * Section : tout le bloc (intertitre + lignes) passe avant le bloc précédent ou après le suivant.
 * Renvoie la nouvelle liste et la nouvelle position de l'élément déplacé.
 */
export function moveLine(ls, i, dir) {
  const a = [...(ls || [])];
  if (!canMove(a, i, dir)) return { lignes: a, index: i };
  if (!isSec(a[i])) { const j = i + dir; [a[i], a[j]] = [a[j], a[i]]; return { lignes: a, index: j }; }
  const end = blockEnd(a, i); const block = a.slice(i, end);
  if (dir < 0) { const p = prevSection(a, i); return { lignes: [...a.slice(0, p), ...block, ...a.slice(p, i), ...a.slice(end)], index: p }; }
  const nEnd = blockEnd(a, end); return { lignes: [...a.slice(0, i), ...a.slice(end, nEnd), ...block, ...a.slice(nEnd)], index: i + (nEnd - end) };
}

/** Duplique une ligne (copie juste après) ou une section avec toutes ses lignes (copie après le bloc). */
export function duplicateLine(ls, i) {
  ls = ls || [];
  if (i < 0 || i >= ls.length) return { lignes: [...ls], index: i };
  const end = isSec(ls[i]) ? blockEnd(ls, i) : i + 1; const copy = clone(ls.slice(i, end));
  return { lignes: [...ls.slice(0, end), ...copy, ...ls.slice(end)], index: end };
}

/* ---------- échéancier ---------- */
/** Préréglages d'échéancier proposés en un clic. */
export const ECH_PRESETS = Object.freeze([
  { id: '30-70', label: '30 / 70', items: [{ pct: 30, label: 'À la signature du devis' }, { pct: 70, label: 'Avant le début de la prestation' }] },
  { id: '30-40-30', label: '30 / 40 / 30', items: [{ pct: 30, label: 'À la signature du devis' }, { pct: 40, label: 'À mi-parcours' }, { pct: 30, label: 'À la fin de la prestation' }] },
  { id: '100', label: '100 % à la commande', items: [{ pct: 100, label: 'À la commande' }] },
].map((p) => Object.freeze({ ...p, items: Object.freeze(p.items.map((x) => Object.freeze(x))) })));
/** Somme des parts (en %). */
export const echSum = (e) => round2((e || []).reduce((s, x) => s + (+(x && x.pct) || 0), 0));
/** L'échéancier est-il juste ? Vide = pas d'échéancier (accepté) ; sinon la somme doit valoir 100 %. */
export const echOk = (e) => !(e || []).length || Math.abs(echSum(e) - 100) < 0.01;
/** Message clair quand la somme ne fait pas 100 % (sinon chaîne vide). */
export function echMessage(e) {
  if (echOk(e)) return ''; const s = echSum(e); const d = round2(Math.abs(100 - s)).toLocaleString('fr-FR');
  return `Les échéances totalisent ${s.toLocaleString('fr-FR')} % : ${s < 100 ? `il manque ${d} %` : `${d} % de trop`}.`;
}

/* ---------- reprise d'un devis existant ---------- */
/** Champs de structure copiés d'un devis à l'autre ; jamais numéro, statut, dates, règlements, facture ni lien. */
export const REPRISE_KEYS = Object.freeze(['lignes', 'echeancier', 'planning', 'inclus', 'exclus', 'conditions', 'nature', 'delai']);
/**
 * Devis bâti sur la structure de `src` : lignes, sections et précisions, échéancier, planning, inclus, non inclus,
 * conditions, nature, délai. Le devis cible garde son numéro, son statut, ses dates, ses règlements et son lien de partage.
 */
export function reprendreDevis(src, cible) {
  src = src || {};
  const base = cible ? clone(cible) : { statut: 'brouillon', lignes: [], remise: 0, tva: src.tva == null || src.tva === '' ? 20 : src.tva, paiements: [] };
  for (const k of REPRISE_KEYS) { const v = src[k]; if (v === undefined || v === null || v === '') delete base[k]; else base[k] = clone(v); }
  if (!base.lignes) base.lignes = [];
  if (!base.statut) base.statut = 'brouillon';
  if (!base.paiements) base.paiements = [];
  return base;
}
