/* Éditeur de devis : logique pure (numérotation des sections, déplacements, reprise d'un devis, échéancier).
   Une section (`type: 'section'`) est un intertitre sans montant ; les lignes qui la suivent lui appartiennent jusqu'à la section suivante.
   Le cœur (numérotation, déplacements, préréglages, reprise) vient de @amane/shared (packages/shared/devis-edit.js),
   partagé avec le CRM historique. */
import { devisTotals, type Ligne, type Echeance } from '../shared';
import * as SH from '../shared';
import type { Devis, Mission, Client } from '../shared';
import { clone, r2, norm } from './format';
import { EXEMPLE_DEVIS, EXEMPLE_TITRE, EXEMPLE_MISSION_ID } from './exemples';

export const isSection = (l?: Ligne | null) => !!l && l.type === 'section';
export const lineHT = (l: Ligne) => (isSection(l) ? 0 : r2((+(l.q ?? 0) || 0) * (+(l.pu ?? 0) || 0)));

/** Numéro affiché de chaque ligne : « A », « B »… pour une section, « A1 », « A2 »… pour ses lignes, « 1 », « 2 »… avant toute section. */
export const lineNums: (ls: Ligne[]) => string[] = SH.lineNums;
/** Sous-total HT de chaque section (indexé par la position de la section). */
export const sectionTotals: (ls: Ligne[]) => Record<number, number> = SH.sectionTotals;
/** Fin (exclue) du bloc d'une section : index de la section suivante ou fin de liste. */
export const blockEnd: (ls: Ligne[], i: number) => number = SH.blockEnd;
/** Peut-on monter / descendre l'élément `i` ? Une section se déplace avec ses lignes, d'un bloc de section à l'autre. */
export const canMove: (ls: Ligne[], i: number, dir: -1 | 1) => boolean = SH.canMove;
/** Monte (`dir = -1`) ou descend (`dir = 1`) l'élément `i` ; une section emmène ses lignes. */
export const moveLine: (ls: Ligne[], i: number, dir: -1 | 1) => { lignes: Ligne[]; index: number } = SH.moveLine;
/** Duplique une ligne (copie juste après) ou une section avec toutes ses lignes (copie après le bloc). */
export const duplicateLine: (ls: Ligne[], i: number) => { lignes: Ligne[]; index: number } = SH.duplicateLine;

/** Retire une ligne ; pour une section, seul l'intertitre part : ses lignes rejoignent la section précédente. */
export const removeLine = (ls: Ligne[], i: number): Ligne[] => ls.filter((_, j) => j !== i);

/** Ligne vide à saisir : ajoutée en fin de liste, donc dans la dernière section. */
export const newLine = (): Ligne => ({ d: '', q: 1, u: 'forfait', pu: '' });
export const newSection = (): Ligne => ({ type: 'section', d: '' });

/* ---------- échéancier ---------- */
export const ECH_PRESETS: readonly { id: string; label: string; items: readonly Echeance[] }[] = SH.ECH_PRESETS;
export const echPreset = (id: string): Echeance[] => clone((ECH_PRESETS.find((p) => p.id === id) || ECH_PRESETS[0]).items) as Echeance[];
/** Préréglage correspondant exactement à l'échéancier (pour le surligner), sinon ''. */
export const echPresetOf = (e?: Echeance[]) => ECH_PRESETS.find((p) => (e || []).length === p.items.length && p.items.every((x, i) => +(e![i].pct) === +x.pct))?.id || '';
export const echSum: (e?: Echeance[]) => number = SH.echSum;
/** L'échéancier est-il juste ? Vide = pas d'échéancier (accepté) ; sinon la somme doit valoir 100 %. */
export const echOk: (e?: Echeance[]) => boolean = SH.echOk;
/** Message clair quand la somme ne fait pas 100 %. */
export const echMessage: (e?: Echeance[]) => string = SH.echMessage;
/** Montant TTC de chaque échéance ; la dernière absorbe l'arrondi quand la somme fait 100 %. */
export function echMontants(dv: Devis): number[] {
  const e = dv.echeancier || []; const ttc = devisTotals(dv).ttc; const out = e.map((x) => r2(ttc * (+x.pct || 0) / 100));
  if (out.length && echOk(e)) out[out.length - 1] = r2(ttc - out.slice(0, -1).reduce((s, x) => s + x, 0));
  return out;
}

/* ---------- reprise d'un devis existant ---------- */
/** Champs de structure copiés d'un devis à l'autre ; jamais numéro, statut, dates, règlements, facture ni lien. */
export const REPRISE_KEYS = SH.REPRISE_KEYS;
/**
 * Nouveau devis bâti sur la structure de `src` : lignes, sections et précisions, échéancier, planning, inclus, non inclus,
 * conditions, nature, délai. Le devis cible garde son numéro, son statut, ses dates, ses règlements et son lien de partage.
 */
export const reprendreDevis = (src: Devis, cible?: Devis | null): Devis => SH.reprendreDevis(src, cible) as Devis;

export interface DevisSource { id: string; titre: string; client: string; numero: string; ht: number; n: number; date: string; exemple?: boolean }
/** Identifiant de la source « devis exemple » dans la reprise (toujours proposée en premier, sans dépendre des données). */
export const EXEMPLE_SOURCE = '__exemple';
/** Devis réutilisables (au moins une ligne), filtrés par client, titre, objet ou numéro ; le plus récent d'abord. */
export function devisSources(ms: Mission[], cs: Client[], q: string, excl?: string | null, max = 8): DevisSource[] {
  const nq = norm(q).trim(); const words = nq.split(/\s+/).filter(Boolean);
  return ms.filter((m) => m.id !== excl && m.devis && (m.devis.lignes || []).some((l) => !isSection(l) && String(l.d || '').trim()))
    .map((m) => { const dv = m.devis as Devis; const c = cs.find((x) => x.id === m.clientId); return { id: m.id, titre: String(dv.objet || m.titre || ''), client: String(c?.nom || ''), numero: String(dv.numero || ''), ht: devisTotals(dv).ht, n: (dv.lignes || []).filter((l) => !isSection(l)).length, date: String(dv.date || m.debut || ''), hay: norm([c?.nom, c?.societe, m.titre, dv.objet, dv.numero, dv.factureNumero].join(' ')) }; })
    .filter((x) => words.every((w) => x.hay.includes(w)))
    .sort((a, b) => b.date.localeCompare(a.date)).slice(0, max)
    .map(({ hay: _h, ...x }) => x);
}
/** Sources de la reprise : le devis exemple D-2026-0003 en premier (s'il correspond à la recherche), puis les devis des demandes. */
export function repriseSources(ms: Mission[], cs: Client[], q: string, excl?: string | null, max = 8): DevisSource[] {
  const words = norm(q).trim().split(/\s+/).filter(Boolean); const hay = norm(`${EXEMPLE_TITRE} exemple modele site internet premium crm ${EXEMPLE_DEVIS.objet}`);
  const ex: DevisSource[] = words.every((w) => hay.includes(w)) ? [{ id: EXEMPLE_SOURCE, titre: EXEMPLE_TITRE, client: 'Modèle de la maison', numero: '', ht: devisTotals(EXEMPLE_DEVIS).ht, n: EXEMPLE_DEVIS.lignes.filter((l) => !isSection(l)).length, date: '', exemple: true }] : [];
  return [...ex, ...devisSources(ms.filter((m) => m.id !== EXEMPLE_MISSION_ID), cs, q, excl, max)];
}

/* ---------- nettoyage avant enregistrement ---------- */
/** Retire les entrées vides (lignes sans désignation ni prix ni précision, échéances, étapes, puces) ; garde les sections. */
export function cleanDevis(dv: Devis): Devis {
  dv.lignes = (dv.lignes || []).filter((l) => isSection(l) || String(l.d || '').trim() || +(l.pu ?? 0) || String(l.note || '').trim());
  dv.lignes.forEach((l) => { if (!String(l.note || '').trim()) delete l.note; if (!isSection(l)) delete l.type; });
  if (dv.echeancier) { dv.echeancier = dv.echeancier.filter((e) => String(e.pct ?? '').trim() !== '' || String(e.label || '').trim()); if (!dv.echeancier.length) delete dv.echeancier; }
  if (dv.planning) { dv.planning = dv.planning.filter((e) => String(e.quand || '').trim() || String(e.quoi || '').trim() || String(e.note || '').trim()); if (!dv.planning.length) delete dv.planning; }
  for (const k of ['inclus', 'exclus'] as const) { if (dv[k]) { dv[k] = dv[k]!.map((x) => String(x || '').trim()).filter(Boolean); if (!dv[k]!.length) delete dv[k]; } }
  for (const k of ['objet', 'nature', 'delai', 'ref', 'conditions'] as const) { if (typeof dv[k] === 'string') { dv[k] = (dv[k] as string).trim(); if (!dv[k]) delete dv[k]; } }
  if (dv.validite === '' || dv.validite == null) delete dv.validite; else if (/^\d+$/.test(String(dv.validite).trim())) dv.validite = +dv.validite;
  return dv;
}
