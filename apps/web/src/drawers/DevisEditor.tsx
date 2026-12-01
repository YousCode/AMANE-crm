/* Éditeur de devis de la fiche demande : en-tête (objet, nature, délai, réf., validité), lignes et sections,
   blocs repliables (échéancier, planning, inclus, non inclus, conditions) et reprise d'un devis existant. */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type React from 'react';
import s from './Drawer.module.css';
import { Icon } from '../components/Icon';
import { Fold } from '../components/ui';
import { byId } from '../store/store';
import { UNITES, devisTotals, type Ligne, type EtapePlanning } from '../shared';
import type { Devis, Mission } from '../shared';
import type { useData } from '../lib/hooks';
import { fmtE2 } from '../lib/format';
import { lineNums, sectionTotals, lineHT, isSection, canMove, moveLine, duplicateLine, removeLine, newLine, newSection, ECH_PRESETS, echPreset, echPresetOf, echSum, echMessage, echMontants, repriseSources, EXEMPLE_SOURCE } from '../lib/devis';
import { EXEMPLE_DEVIS } from '../lib/exemples';

type Upd = (k: string, v: unknown) => void;
type Errs = Record<string, string>;
const E = (errs: Errs, k: string) => errs['devis.' + k] || '';
const numVal = (v: string) => (v === '' ? '' : +v);
const NATURES = ['Prestation de services', 'Organisation de séjour', 'Mise à disposition avec chauffeur', 'Location de véhicule', 'Conciergerie et réservations'];

/** Zone de texte d'une ligne qui grandit avec son contenu (désignations longues lisibles sur téléphone) ; Entrée ne crée pas de saut de ligne. */
function AutoText(props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const r = useRef<HTMLTextAreaElement>(null);
  const fit = () => { const el = r.current; if (!el || !el.scrollHeight) return; el.style.height = 'auto'; el.style.height = el.scrollHeight + 2 + 'px'; };
  useLayoutEffect(fit, [props.value]);
  useEffect(() => { const el = r.current; if (!el || typeof ResizeObserver === 'undefined') return; let w = el.clientWidth; const ro = new ResizeObserver(() => { if (el.clientWidth !== w) { w = el.clientWidth; fit(); } }); ro.observe(el); return () => ro.disconnect(); }, []);
  return <textarea ref={r} rows={1} {...props} onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault(); props.onKeyDown?.(e); }} />;
}

/** En-tête du devis : objet (défaut : titre de la demande), nature, délai, référence, validité. */
export function DevisHead({ dv, titre, upd, errs }: { dv: Devis; titre: string; upd: Upd; errs: Errs }) {
  const txt = (k: 'nature' | 'delai' | 'ref', label: string, ph: string, list?: string) => <div className={`f ${s['h_' + k]}`}><label htmlFor={`f_devis_${k}`}>{label}</label><input id={`f_devis_${k}`} value={String(dv[k] || '')} placeholder={ph} list={list} autoComplete="off" onChange={(e) => upd(`devis.${k}`, e.target.value)} aria-invalid={!!E(errs, k)} />{E(errs, k) && <span className="err">{E(errs, k)}</span>}</div>;
  return <div className={s.dvHead} data-testid="dv-head">
    <div className={`f ${s.h_objet}`}><label htmlFor="f_devis_objet">Objet</label><input id="f_devis_objet" value={dv.objet || ''} placeholder={titre || 'Objet du devis'} onChange={(e) => upd('devis.objet', e.target.value)} aria-invalid={!!E(errs, 'objet')} />{E(errs, 'objet') && <span className="err">{E(errs, 'objet')}</span>}</div>
    {txt('ref', 'Réf.', 'Séjour VIP')}
    {txt('nature', 'Nature', 'Prestation de services', 'dvNatures')}<datalist id="dvNatures">{NATURES.map((x) => <option key={x} value={x} />)}</datalist>
    {txt('delai', 'Délai', '5 jours')}
    <div className={`f ${s.h_validite}`}><label htmlFor="f_devis_validite">Validité</label><span className={s.sfx}><input id="f_devis_validite" aria-label="Validité (jours)" type="number" inputMode="numeric" min={1} max={365} step={1} value={dv.validite ?? ''} placeholder="15" onChange={(e) => upd('devis.validite', numVal(e.target.value))} aria-invalid={!!E(errs, 'validite')} /><span aria-hidden="true">jours</span></span>{E(errs, 'validite') && <span className="err">{E(errs, 'validite')}</span>}</div>
  </div>;
}

/** Lignes et sections : numérotation A, A1, A2…, sous-total par section, précision sous la ligne, monter / descendre / dupliquer / supprimer.
    Ordinateur : icônes sur la ligne ; téléphone : un bouton « … » ouvre les mêmes actions en toutes lettres. */
export function LignesEditor({ ls, upd, errs, onPrefill }: { ls: Ligne[]; upd: Upd; errs: Errs; onPrefill?: () => void }) {
  const nums = lineNums(ls); const st = sectionTotals(ls); const box = useRef<HTMLDivElement>(null); const [focus, setFocus] = useState<[number, string] | null>(null); const [menu, setMenu] = useState<number | null>(null);
  useEffect(() => { if (!focus) return; const row = box.current?.querySelector(`[data-i="${focus[0]}"]`); const el = row?.querySelector<HTMLElement>(`[data-act="${focus[1]}"]`); (el && !(el as HTMLButtonElement).disabled && el.offsetParent !== null ? el : row?.querySelector<HTMLElement>('[data-act="d"]'))?.focus(); setFocus(null); }, [focus]);
  const set = (next: Ligne[]) => upd('devis.lignes', next);
  const add = (l: Ligne) => { set([...ls, l]); setMenu(null); setFocus([ls.length, 'd']); };
  const ops = (i: number, viaMenu: boolean) => ({
    note: () => { upd(`devis.lignes.${i}.note`, ''); setMenu(null); setFocus([i, 'noteIn']); },
    mv: (dir: -1 | 1) => { const r = moveLine(ls, i, dir); set(r.lignes); if (viaMenu) setMenu(r.index); setFocus([r.index, (viaMenu ? 'm-' : '') + (dir < 0 ? 'up' : 'down')]); },
    dup: () => { const r = duplicateLine(ls, i); set(r.lignes); setMenu(null); setFocus([r.index, 'd']); },
    rm: () => { set(removeLine(ls, i)); setMenu(null); setFocus([Math.max(0, i - 1), 'd']); },
  });
  const what = (i: number) => (isSection(ls[i]) ? `la section ${nums[i]}` : `la ligne ${nums[i]}`);
  const icons = (i: number, l: Ligne) => { const sec = isSection(l); const o = ops(i, false); const w = what(i);
    return <div className={s.dlActs}>
      {!sec && l.note === undefined && <button type="button" className={s.dlNoteBtn} data-act="note" onClick={o.note} aria-label={`Ajouter une précision à ${w}`}><Icon k="plus" />Précision</button>}
      <button type="button" className={s.ib} data-act="up" aria-label={`Monter ${w}`} title="Monter" disabled={!canMove(ls, i, -1)} onClick={() => o.mv(-1)}><Icon k="chevUp" /></button>
      <button type="button" className={s.ib} data-act="down" aria-label={`Descendre ${w}`} title="Descendre" disabled={!canMove(ls, i, 1)} onClick={() => o.mv(1)}><Icon k="chevDown" /></button>
      <button type="button" className={s.ib} data-act="dup" aria-label={`Dupliquer ${w}`} title={sec ? 'Dupliquer la section et ses lignes' : 'Dupliquer'} onClick={o.dup}><Icon k="copy" /></button>
      <button type="button" className={`${s.ib} ${s.ibDel}`} data-act="rm" aria-label={`Supprimer ${w}`} title={sec ? 'Retirer l’intertitre (les lignes restent)' : 'Supprimer'} onClick={o.rm}><Icon k="close" /></button>
    </div>; };
  const more = (i: number) => <button type="button" className={`${s.ib} ${s.more}`} data-act="more" aria-label={`Actions sur ${what(i)}`} aria-expanded={menu === i} onClick={() => setMenu(menu === i ? null : i)}><Icon k="more" w={2.4} /></button>;
  const menuRow = (i: number, l: Ligne) => { if (menu !== i) return null; const sec = isSection(l); const o = ops(i, true); const w = what(i);
    return <div className={s.menu} role="group" aria-label={`Actions sur ${w}`}>
      {!sec && l.note === undefined && <button type="button" className="btn sm ghost" data-act="m-note" onClick={o.note}><Icon k="plus" />Précision</button>}
      <button type="button" className="btn sm ghost" data-act="m-up" disabled={!canMove(ls, i, -1)} onClick={() => o.mv(-1)} aria-label={`Monter ${w}`}><Icon k="chevUp" />Monter</button>
      <button type="button" className="btn sm ghost" data-act="m-down" disabled={!canMove(ls, i, 1)} onClick={() => o.mv(1)} aria-label={`Descendre ${w}`}><Icon k="chevDown" />Descendre</button>
      <button type="button" className="btn sm ghost" data-act="m-dup" onClick={o.dup} aria-label={`Dupliquer ${w}`}><Icon k="copy" />Dupliquer</button>
      <button type="button" className="btn sm ghost danger" data-act="m-rm" onClick={o.rm} aria-label={`Supprimer ${w}`}><Icon k="close" />{sec ? 'Retirer l’intertitre' : 'Supprimer'}</button>
    </div>; };
  return <>
    <div ref={box} className={s.dlList} data-testid="dv-lignes">
      {ls.length ? ls.map((l, i) => {
        const err = ['d', 'q', 'u', 'pu', 'note', 'type'].map((k) => E(errs, `lignes.${i}.${k}`)).concat(E(errs, `lignes.${i}`)).filter(Boolean).join(' ');
        if (isSection(l)) return <div key={i} data-i={i} className={s.ds} data-testid={`dv-s-${i}`}>
          <span className={s.dsN} aria-hidden="true">{nums[i]}</span>
          <AutoText className={s.dsT} data-act="d" aria-label={`Titre de la section ${nums[i]}`} placeholder="Titre de la section" value={l.d || ''} onChange={(e) => upd(`devis.lignes.${i}.d`, e.target.value)} aria-invalid={!!err} />
          <span className={`${s.dsTot} num`} title="Sous-total HT de la section">{fmtE2(st[i] || 0)}</span>
          <div className={s.dsA}>{icons(i, l)}{more(i)}</div>
          {menuRow(i, l)}
          {err && <span className={s.dlErr} role="alert">{err}</span>}
        </div>;
        const units = UNITES.some((u) => u.id === (l.u || 'forfait')) ? UNITES : [...UNITES, { id: String(l.u), label: String(l.u) }];
        return <div key={i} data-i={i} className={s.dl} data-testid={`dv-l-${i}`}>
          <span className={`${s.dlN} num`} aria-hidden="true">{nums[i]}</span>
          <AutoText className={s.dlD} data-act="d" aria-label={`Désignation ${nums[i]}`} placeholder="Désignation" value={l.d || ''} onChange={(e) => upd(`devis.lignes.${i}.d`, e.target.value)} aria-invalid={!!E(errs, `lignes.${i}.d`)} />
          <span className={`${s.dlT} num`} title="Total HT de la ligne">{fmtE2(lineHT(l))}</span>
          <div className={s.dlM}>
            <input className={s.dlQ} aria-label={`Quantité ${nums[i]}`} type="number" step="any" inputMode="decimal" value={l.q ?? ''} onChange={(e) => upd(`devis.lignes.${i}.q`, numVal(e.target.value))} aria-invalid={!!E(errs, `lignes.${i}.q`)} />
            <select className={s.dlU} aria-label={`Unité ${nums[i]}`} value={l.u || 'forfait'} onChange={(e) => upd(`devis.lignes.${i}.u`, e.target.value)}>{units.map((u) => <option key={u.id} value={u.id}>{u.label}</option>)}</select>
            <span className={`${s.dlPu} ${s.sfx}`}><input aria-label={`Prix unitaire HT ${nums[i]}`} type="number" step="any" inputMode="decimal" placeholder="PU HT" value={l.pu ?? ''} onChange={(e) => upd(`devis.lignes.${i}.pu`, numVal(e.target.value))} aria-invalid={!!E(errs, `lignes.${i}.pu`)} /><span aria-hidden="true">€</span></span>
            {icons(i, l)}{more(i)}
          </div>
          {l.note !== undefined && <div className={s.dlNote}><AutoText data-act="noteIn" aria-label={`Précision ${nums[i]}`} placeholder="Précision, en petit sous la désignation" value={l.note || ''} onChange={(e) => upd(`devis.lignes.${i}.note`, e.target.value)} /><button type="button" className={s.ib} aria-label={`Retirer la précision de la ligne ${nums[i]}`} title="Retirer la précision" onClick={() => { upd(`devis.lignes.${i}.note`, undefined); setFocus([i, 'note']); }}><Icon k="close" /></button></div>}
          {menuRow(i, l)}
          {err && <span className={s.dlErr} role="alert">{err}</span>}
        </div>;
      }) : <p className="muted" style={{ margin: 0 }}>Aucune ligne. Ajoutez une ligne, ou une section pour regrouper les prestations (A, B, C…).</p>}
    </div>
    <div className={s.acts}><button className="btn sm" type="button" onClick={() => add(newLine())} data-testid="dv-add-ligne"><Icon k="plus" />Ligne</button><button className="btn sm" type="button" onClick={() => add(newSection())} data-testid="dv-add-section"><Icon k="plus" />Section</button>{onPrefill && <button className="btn sm ghost" type="button" onClick={onPrefill}>Pré-remplir depuis la demande</button>}</div>
  </>;
}

/** Liste simple de textes (inclus, non inclus) : chaque puce modifiable, ajout par Entrée ou bouton. */
function Puces({ k, items, upd, ph, mark }: { k: 'inclus' | 'exclus'; items: string[]; upd: Upd; ph: string; mark: string }) {
  const [v, setV] = useState(''); const add = () => { if (!v.trim()) return; upd(`devis.${k}`, [...items, v.trim()]); setV(''); };
  return <>
    {items.map((x, i) => <div key={i} className={s.pu}><span className={s.puM} aria-hidden="true">{mark}</span><AutoText aria-label={`${k === 'inclus' ? 'Inclus' : 'Non inclus'} ${i + 1}`} value={x} onChange={(e) => upd(`devis.${k}.${i}`, e.target.value)} /><button type="button" className="x-s" aria-label="Retirer" onClick={() => upd(`devis.${k}`, items.filter((_, j) => j !== i))}><Icon k="close" /></button></div>)}
    <div className={s.pu}><span className={s.puM} aria-hidden="true">+</span><input placeholder={ph} aria-label={ph} value={v} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} data-testid={`dv-${k}-in`} /><button className="btn sm" type="button" onClick={add}>Ajouter</button></div>
  </>;
}

/** Blocs avancés repliables : échéancier, planning, inclus, non inclus, conditions particulières (fermés quand vides). */
export function DevisFolds({ dv, upd, errs }: { dv: Devis; upd: Upd; errs: Errs }) {
  const ech = dv.echeancier || []; const mt = echMontants(dv); const pre = echPresetOf(ech); const msg = echMessage(ech); const sum = echSum(ech);
  const eErr = E(errs, 'echeancier') || ech.map((_, i) => E(errs, `echeancier.${i}.pct`) || E(errs, `echeancier.${i}.label`)).find(Boolean) || '';
  const pl = (dv.planning || []) as EtapePlanning[]; const pErr = E(errs, 'planning') || pl.map((_, i) => E(errs, `planning.${i}.quoi`)).find(Boolean) || '';
  const inc = dv.inclus || [], exc = dv.exclus || []; const cond = dv.conditions || '';
  const nb = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;
  return <div className={s.folds}>
    <Fold title="Échéancier" meta={ech.length ? <span style={{ color: msg ? 'var(--bad)' : undefined }}>{ech.map((x) => +x.pct || 0).join(' / ')} %</span> : 'Facultatif'} open={ech.length > 0} force={!!eErr} testid="fold-echeancier">
      <div className="seg wrap" role="group" aria-label="Préréglages d’échéancier">{ECH_PRESETS.map((p) => <button key={p.id} type="button" aria-pressed={pre === p.id} onClick={() => upd('devis.echeancier', echPreset(p.id))} data-testid={`ech-${p.id}`}>{p.label}</button>)}</div>
      {ech.map((x, i) => <div key={i} className={s.ech} data-testid={`ech-row-${i}`}>
        <span className={`${s.echP} ${s.sfx}`}><input type="number" step="any" inputMode="decimal" aria-label={`Part de l’échéance ${i + 1} (%)`} value={x.pct ?? ''} onChange={(e) => upd(`devis.echeancier.${i}.pct`, numVal(e.target.value))} aria-invalid={!!E(errs, `echeancier.${i}.pct`)} /><span aria-hidden="true">%</span></span>
        <input className={s.echL} aria-label={`Moment de l’échéance ${i + 1}`} placeholder="À la signature du devis" value={x.label || ''} onChange={(e) => upd(`devis.echeancier.${i}.label`, e.target.value)} aria-invalid={!!E(errs, `echeancier.${i}.label`)} />
        <span className={`${s.echM} num`}>{fmtE2(mt[i])} <small>TTC</small></span>
        <button type="button" className="x-s" aria-label={`Supprimer l’échéance ${i + 1}`} onClick={() => upd('devis.echeancier', ech.filter((_, j) => j !== i))}><Icon k="close" /></button>
      </div>)}
      <div><button className="btn sm" type="button" onClick={() => upd('devis.echeancier', [...ech, { pct: sum < 100 ? Math.round((100 - sum) * 100) / 100 : '', label: '' }])}><Icon k="plus" />Échéance</button></div>
      {ech.length ? (msg ? <div className="warn-box" role="alert" data-testid="ech-alert"><Icon k="alert" /><span>{msg}</span></div> : <p className={s.okLine}><Icon k="check" size={14} />Total 100 % · {fmtE2(devisTotals(dv).ttc)} TTC</p>) : <p className="muted" style={{ margin: 0 }}>Un préréglage en un clic, ou vos propres échéances. Chacune figure sur le devis avec son montant TTC.</p>}
      {eErr && !msg && <span className={s.dlErr} role="alert">{eErr}</span>}
    </Fold>
    <Fold title="Planning prévisionnel" meta={pl.length ? nb(pl.length, 'étape', 'étapes') : 'Facultatif'} open={pl.length > 0} force={!!pErr} testid="fold-planning">
      {pl.map((x, i) => <div key={i} className={s.plR}>
        <input className={s.plQd} aria-label={`Quand, étape ${i + 1}`} placeholder="Jour 1" value={x.quand || ''} onChange={(e) => upd(`devis.planning.${i}.quand`, e.target.value)} />
        <AutoText className={s.plQo} aria-label={`Quoi, étape ${i + 1}`} placeholder="Accueil au Bourget, installation" value={x.quoi || ''} onChange={(e) => upd(`devis.planning.${i}.quoi`, e.target.value)} aria-invalid={!!E(errs, `planning.${i}.quoi`)} />
        <input className={s.plNt} aria-label={`Précision, étape ${i + 1}`} placeholder="Précision (facultatif)" value={x.note || ''} onChange={(e) => upd(`devis.planning.${i}.note`, e.target.value)} />
        <button type="button" className={`x-s ${s.plX}`} aria-label={`Supprimer l’étape ${i + 1}`} onClick={() => upd('devis.planning', pl.filter((_, j) => j !== i))}><Icon k="close" /></button>
      </div>)}
      <div><button className="btn sm" type="button" onClick={() => upd('devis.planning', [...pl, { quand: pl.length ? '' : 'Jour 1', quoi: '', note: '' }])}><Icon k="plus" />Étape</button></div>
      {pErr && <span className={s.dlErr} role="alert">{pErr}</span>}
    </Fold>
    <Fold title="Inclus" meta={inc.length ? nb(inc.length, 'élément', 'éléments') : 'Facultatif'} open={inc.length > 0} force={!!E(errs, 'inclus')} testid="fold-inclus">
      <Puces k="inclus" items={inc} upd={upd} ph="Ex. Eau et presse à bord, attente illimitée" mark="◆" />
      {E(errs, 'inclus') && <span className={s.dlErr}>{E(errs, 'inclus')}</span>}
    </Fold>
    <Fold title="Non inclus" meta={exc.length ? nb(exc.length, 'élément', 'éléments') : 'Facultatif'} open={exc.length > 0} force={!!E(errs, 'exclus')} testid="fold-exclus">
      <Puces k="exclus" items={exc} upd={upd} ph="Ex. Billets d’avion, achats personnels" mark="◇" />
      {E(errs, 'exclus') && <span className={s.dlErr}>{E(errs, 'exclus')}</span>}
    </Fold>
    <Fold title="Conditions particulières" meta={cond.trim() ? (cond.trim().length > 34 ? cond.trim().slice(0, 32) + '…' : cond.trim()) : 'Facultatif'} open={!!cond.trim()} force={!!E(errs, 'conditions')} testid="fold-conditions">
      <div className="f full"><label htmlFor="f_devis_conditions">Affichées avant les conditions générales</label><textarea id="f_devis_conditions" value={cond} onChange={(e) => upd('devis.conditions', e.target.value)} placeholder="Annulation gratuite jusqu’à 7 jours avant l’arrivée ; au-delà, l’acompte reste acquis." /></div>
    </Fold>
  </div>;
}

/** « Reprendre un devis existant » : recherche par client, titre ou numéro ; copie la structure, jamais numéro, statut, dates ni règlements. */
export function Reprise({ D, curId, dv, onApply, onClose }: { D: ReturnType<typeof useData>; curId: string | null; dv?: Devis | null; onApply: (src: Devis, m: Mission) => void; onClose: () => void }) {
  const [q, setQ] = useState(''); const [pick, setPick] = useState<string | null>(null);
  const res = repriseSources(D.missions, D.clients, q, curId); const n = (dv?.lignes || []).filter((l) => !isSection(l) && String(l.d || '').trim()).length;
  const apply = (id: string) => { if (id === EXEMPLE_SOURCE) { onApply(EXEMPLE_DEVIS, { id: EXEMPLE_SOURCE, titre: 'le devis exemple', statut: 'proposition' } as Mission); return; } const m = byId(D.missions, id); if (m?.devis) onApply(m.devis as Devis, m); };
  const pm = pick ? res.find((r) => r.id === pick) : null;
  return <div className={`panel ${s.rep}`} data-testid="dv-reprise">
    <div className={s.repH}><span className="label">Reprendre un devis existant</span><button type="button" className="x-s" aria-label="Fermer la reprise" onClick={onClose}><Icon k="close" /></button></div>
    <input className="inp" type="search" autoFocus placeholder="Client, titre ou numéro" aria-label="Rechercher un devis à reprendre" value={q} onChange={(e) => { setQ(e.target.value); setPick(null); }} data-testid="dv-reprise-q" />
    <div className={s.repL}>{res.length ? res.map((r) => <button key={r.id} type="button" className={`${s.repI}${r.exemple ? ' ' + s.repEx : ''}`} aria-pressed={pick === r.id} onClick={() => (n ? setPick(r.id) : apply(r.id))} data-testid={`rep-${r.id}`}><span className={s.repT}><b dir="auto">{r.titre || 'Sans titre'}</b><span>{[r.numero, r.client, `${r.n} ligne${r.n > 1 ? 's' : ''}`].filter(Boolean).join(' · ')}</span></span><span className="num">{fmtE2(r.ht)} <small>HT</small></span></button>) : <p className="muted" style={{ margin: 0 }}>Aucun devis ne correspond.</p>}</div>
    {pm && <div className="note" role="alert" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}><span style={{ flex: '1 1 200px' }}>Remplacer {n > 1 ? `les ${n} lignes actuelles` : 'la ligne actuelle'} par la structure de « {pm.titre} » ?</span><button className="btn sm primary" type="button" onClick={() => apply(pm.id)} data-testid="rep-ok">Remplacer</button><button className="btn sm ghost" type="button" onClick={() => setPick(null)}>Annuler</button></div>}
    <p className="muted" style={{ margin: 0 }}>Copie les lignes, sections et précisions, l’échéancier, le planning, l’inclus et le non inclus, les conditions, la nature et le délai. Jamais le numéro, le statut, les dates, les règlements ni le lien.</p>
  </div>;
}
