/* Éditeur de devis : numérotation des sections, déplacements, reprise d'un devis, échéancier ; puis l'onglet dans la fiche demande. */
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { lineNums, sectionTotals, canMove, moveLine, duplicateLine, removeLine, ECH_PRESETS, echPreset, echPresetOf, echSum, echOk, echMessage, echMontants, reprendreDevis, devisSources, cleanDevis, REPRISE_KEYS } from '../src/lib/devis';
import { validate, devisTotals, type Ligne } from '../src/shared';
import type { Devis, Mission, Client } from '../src/shared';
import { seed } from '../src/mocks/seed';
import { sim, reset } from '../src/mocks/node';
import { queue, cache } from '../src/lib/queue';
import { useStore } from '../src/store/store';
import { useUI } from '../src/store/ui';
import { Drawer } from '../src/drawers/Drawer';
import { Toasts } from '../src/components/ui';
import { EXEMPLE_DEVIS, EXEMPLE_PDF } from '../src/lib/exemples';
import { repriseSources, EXEMPLE_SOURCE } from '../src/lib/devis';
import { ExempleBanner } from '../src/screens/Today';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const S = (d: string): Ligne => ({ type: 'section', d });
const L = (d: string, q = 1, pu = 100): Ligne => ({ d, q, u: 'forfait', pu });
const names = (ls: Ligne[]) => ls.map((l) => l.d);

describe('éditeur de devis : lignes et sections', () => {
  it('numérotation : A, A1, A2, B, B1… ; lignes libres en tête numérotées 1, 2', () => {
    expect(lineNums([S('Accueil'), L('a'), L('b'), S('Véhicules'), L('c')])).toEqual(['A', 'A1', 'A2', 'B', 'B1']);
    expect(lineNums([L('x'), L('y'), S('Expériences'), L('z')])).toEqual(['1', '2', 'A', 'A1']);
    expect(lineNums([])).toEqual([]);
    const many = Array.from({ length: 28 }, (_, i) => S('s' + i)); expect(lineNums(many).slice(24)).toEqual(['Y', 'Z', 'AA', 'AB']);
  });
  it('sous-totaux par section, sections ignorées dans le total du devis', () => {
    const ls = [S('A'), L('a', 2, 100), L('b', 1, 50.5), S('B'), L('c', 3, 10), S('vide')];
    expect(sectionTotals(ls)).toEqual({ 0: 250.5, 3: 30, 5: 0 });
    expect(devisTotals({ lignes: ls, tva: 20 } as Devis)).toMatchObject({ ht: 280.5, ttc: 336.6 });
  });
  it('monter / descendre une ligne : échange avec sa voisine, peut changer de section ; bornes inactives', () => {
    const ls = [S('A'), L('a1'), L('a2'), S('B'), L('b1')];
    expect(moveLine(ls, 2, -1)).toEqual({ lignes: [S('A'), L('a2'), L('a1'), S('B'), L('b1')], index: 1 });
    expect(names(moveLine(ls, 2, 1).lignes)).toEqual(['A', 'a1', 'B', 'a2', 'b1']);
    expect(canMove(ls, 4, 1)).toBe(false); expect(moveLine(ls, 4, 1)).toEqual({ lignes: ls, index: 4 });
    expect(canMove([L('x')], 0, -1)).toBe(false);
    expect(ls.map((l) => l.d)).toEqual(['A', 'a1', 'a2', 'B', 'b1']); /* liste d'origine intacte */
  });
  it('monter / descendre une section : tout le bloc se déplace, jamais au-dessus des lignes libres de tête', () => {
    const ls = [S('A'), L('a1'), L('a2'), S('B'), L('b1'), S('C')];
    expect(moveLine(ls, 3, -1)).toMatchObject({ index: 0 }); expect(names(moveLine(ls, 3, -1).lignes)).toEqual(['B', 'b1', 'A', 'a1', 'a2', 'C']);
    const d = moveLine(ls, 0, 1); expect(names(d.lignes)).toEqual(['B', 'b1', 'A', 'a1', 'a2', 'C']); expect(d.index).toBe(2);
    expect(canMove(ls, 5, 1)).toBe(false); expect(canMove(ls, 0, -1)).toBe(false);
    const libres = [L('x'), S('A'), L('a1')]; expect(canMove(libres, 1, -1)).toBe(false); expect(canMove(libres, 0, 1)).toBe(true);
  });
  it('dupliquer une ligne (copie indépendante) ou une section avec ses lignes ; supprimer une section garde ses lignes', () => {
    const ls = [S('A'), { ...L('a1'), note: 'précision' }, S('B'), L('b1')];
    const r = duplicateLine(ls, 1); expect(names(r.lignes)).toEqual(['A', 'a1', 'a1', 'B', 'b1']); expect(r.index).toBe(2); expect(r.lignes[2]).not.toBe(r.lignes[1]); expect(r.lignes[2].note).toBe('précision');
    const s = duplicateLine(ls, 0); expect(names(s.lignes)).toEqual(['A', 'a1', 'A', 'a1', 'B', 'b1']); expect(s.index).toBe(2); expect(lineNums(s.lignes)).toEqual(['A', 'A1', 'B', 'B1', 'C', 'C1']);
    expect(names(removeLine(ls, 2))).toEqual(['A', 'a1', 'b1']);
  });
  it('nettoyage avant enregistrement : lignes vides retirées, sections et précisions gardées, validité en nombre', () => {
    const dv = cleanDevis({ lignes: [S('A'), { d: '', q: 1, u: 'forfait', pu: '', note: '' }, { d: 'Chauffeur', q: 1, pu: 90, note: '  ', type: 'ligne' }], echeancier: [{ pct: '', label: '' }], planning: [{ quand: '', quoi: '' }], inclus: [' ', 'Eau'], objet: '  ', validite: '20' } as unknown as Devis);
    expect(dv.lignes).toEqual([S('A'), { d: 'Chauffeur', q: 1, pu: 90 }]); expect(dv.echeancier).toBeUndefined(); expect(dv.planning).toBeUndefined(); expect(dv.inclus).toEqual(['Eau']); expect(dv.objet).toBeUndefined(); expect(dv.validite).toBe(20);
  });
});

describe('éditeur de devis : échéancier', () => {
  it('préréglages en un clic : 30 / 70, 30 / 40 / 30, 100 % ; chacun fait 100 % et se reconnaît', () => {
    expect(ECH_PRESETS.map((p) => p.label)).toEqual(['30 / 70', '30 / 40 / 30', '100 % à la commande']);
    for (const p of ECH_PRESETS) { const e = echPreset(p.id); expect(echSum(e)).toBe(100); expect(echOk(e)).toBe(true); expect(echPresetOf(e)).toBe(p.id); expect(e.every((x) => x.label)).toBe(true); }
    const e = echPreset('30-70'); e[0].pct = 40; expect(echPresetOf(e)).toBe(''); expect(echPreset('30-70')[0].pct).toBe(30); /* copie, pas de référence partagée */
  });
  it('somme ≠ 100 % : message clair, et la validation refuse ; vide = pas d’échéancier', () => {
    expect(echMessage([{ pct: 30, label: 'Signature' }, { pct: 60, label: 'Arrivée' }])).toBe('Les échéances totalisent 90 % : il manque 10 %.');
    expect(echMessage([{ pct: 50, label: 'a' }, { pct: 70, label: 'b' }])).toBe('Les échéances totalisent 120 % : 20 % de trop.');
    expect(echOk([])).toBe(true); expect(echMessage(undefined)).toBe('');
    const v = validate.devis({ lignes: [L('a')], echeancier: [{ pct: 30, label: 'Signature' }, { pct: 60, label: 'Arrivée' }] }); expect(v.ok).toBe(false); expect(v.errors.echeancier).toMatch(/90 %/);
    expect(validate.devis({ lignes: [L('a')], echeancier: echPreset('30-40-30') }).ok).toBe(true);
  });
  it('montant TTC de chaque échéance, la dernière absorbe l’arrondi', () => {
    const dv = { lignes: [L('a', 1, 1000.01)], tva: 20, echeancier: echPreset('30-40-30') } as Devis;
    const m = echMontants(dv); expect(m).toEqual([360, 480, 360.01]); expect(m.reduce((a, b) => a + b, 0)).toBeCloseTo(devisTotals(dv).ttc, 2);
  });
});

describe('éditeur de devis : reprendre un devis existant', () => {
  const src: Devis = { numero: 'D-2026-0012', statut: 'accepte', date: '2026-11-20', factureNumero: 'F-2026-0007', factureDate: '2026-11-25', shareToken: 'tok', vuAt: '2026-11-21T10:00:00Z', acceptedAt: '2026-11-21T11:00:00Z', objet: 'Séjour Al-Rashid', ref: 'R1', validite: 30, nature: 'Organisation de séjour', delai: '5 jours', remise: 10, tva: 10,
    lignes: [S('Accueil'), { ...L('Accueil VIP', 1, 650), note: 'Au pied de l’avion' }], paiements: [{ date: '2026-11-21', montant: 500, moyen: 'virement' }], echeancier: echPreset('30-70'), planning: [{ quand: 'Jour 1', quoi: 'Arrivée' }], inclus: ['Eau'], exclus: ['Achats'], conditions: 'Annulation 14 jours.' };
  it('copie la structure, jamais numéro, statut, dates, règlements, facture ni lien', () => {
    const n = reprendreDevis(src);
    expect(n).toMatchObject({ statut: 'brouillon', lignes: src.lignes, echeancier: src.echeancier, planning: src.planning, inclus: ['Eau'], exclus: ['Achats'], conditions: 'Annulation 14 jours.', nature: 'Organisation de séjour', delai: '5 jours', paiements: [], tva: 10, remise: 0 });
    for (const k of ['numero', 'date', 'factureNumero', 'factureDate', 'shareToken', 'vuAt', 'acceptedAt', 'objet', 'ref', 'validite']) expect(n).not.toHaveProperty(k);
    n.lignes[1].d = 'modifié'; expect(src.lignes[1].d).toBe('Accueil VIP'); /* copie profonde */
    expect([...REPRISE_KEYS].sort()).toEqual(['conditions', 'delai', 'echeancier', 'exclus', 'inclus', 'lignes', 'nature', 'planning']);
  });
  it('sur un devis existant : garde son numéro, son statut, ses règlements et son lien', () => {
    const cible: Devis = { numero: 'D-2026-0020', statut: 'envoye', date: '2026-12-01', lignes: [L('ancienne')], paiements: [{ montant: 100 }], shareToken: 'abc', remise: 5, tva: 20, objet: 'Mon objet', planning: [{ quand: 'x', quoi: 'y' }] };
    const n = reprendreDevis({ ...src, planning: undefined }, cible);
    expect(n).toMatchObject({ numero: 'D-2026-0020', statut: 'envoye', date: '2026-12-01', paiements: [{ montant: 100 }], shareToken: 'abc', remise: 5, tva: 20, objet: 'Mon objet', lignes: src.lignes, conditions: src.conditions });
    expect(n.planning).toBeUndefined(); expect(n).not.toHaveProperty('factureNumero');
  });
  it('recherche par client, titre ou numéro ; devis sans ligne et devis courant exclus', () => {
    const ms = [{ id: 'm1', titre: 'Séjour printemps', clientId: 'c1', statut: 'proposition', devis: { numero: 'D-2026-0014', date: '2026-11-30', lignes: [S('A'), L('Van', 2, 100)] } }, { id: 'm2', titre: 'G 63 soirée', clientId: 'c2', statut: 'confirmee', devis: { numero: 'D-2026-0013', date: '2026-11-28', lignes: [L('G 63')] } }, { id: 'm3', titre: 'Vide', clientId: 'c2', statut: 'nouvelle', devis: { lignes: [S('seule')] } }] as unknown as Mission[];
    const cs = [{ id: 'c1', nom: 'Famille Al-Rashid' }, { id: 'c2', nom: 'M. Laurent Delaunay', societe: 'Delaunay Conseil' }] as Client[];
    expect(devisSources(ms, cs, '', null).map((x) => x.id)).toEqual(['m1', 'm2']);
    expect(devisSources(ms, cs, 'rashid', null)[0]).toMatchObject({ id: 'm1', client: 'Famille Al-Rashid', numero: 'D-2026-0014', n: 1, ht: 200 });
    expect(devisSources(ms, cs, '0013', null).map((x) => x.id)).toEqual(['m2']); expect(devisSources(ms, cs, 'sejour', null).map((x) => x.id)).toEqual(['m1']); expect(devisSources(ms, cs, 'delaunay conseil', null).map((x) => x.id)).toEqual(['m2']);
    expect(devisSources(ms, cs, '', 'm1').map((x) => x.id)).toEqual(['m2']);
  });
  it('le devis riche des données de démo passe la validation', () => {
    const vip = seed().missions.find((m) => m.id === 'm_vip') as unknown as Mission; const dv = vip.devis as Devis;
    expect(validate.devis(dv)).toEqual({ ok: true, errors: {} }); expect(validate.mission(vip as never).ok).toBe(true);
    expect(lineNums(dv.lignes).filter((x) => /^[A-Z]$/.test(x))).toEqual(['A', 'B', 'C', 'D']); expect(echSum(dv.echeancier)).toBe(100);
    expect(devisTotals(dv).ttc).toBe(vip.montant); expect(validate.client(seed().clients.find((c) => c.id === 'c_nova')).ok).toBe(true);
  });
});

describe('éditeur de devis : onglet de la fiche demande', () => {
  async function fresh() { cleanup(); reset(); const t = new Date().toISOString(); (['missions', 'clients'] as const).forEach((c) => sim.state().db[c].forEach((d) => { d.updatedAt = t; })); await queue.clear(); await cache.clear(); useUI.setState({ drawer: null, toasts: [], filters: { mine: false, svc: '', q: '', week: 0, todo: '', fm: 0 } }); useStore.setState({ user: null, auth: 'boot', since: '', ready: false, offline: false, pending: 0, clients: [], missions: [], vehicules: [], services: [], partenaires: [], reglages: [], conversations: [], messages: [], feed: null, compteurs: {} }); await useStore.getState().login('amel', '1234'); await wait(80); }
  beforeEach(fresh);
  const ui = () => render(<MemoryRouter><Drawer /><Toasts /></MemoryRouter>);
  const lab = (t: string | RegExp) => screen.getByLabelText(t);

  it('devis riche : numéros A1…, sous-totaux, précisions, échéancier ouvert ; déplacer une section la renumérote', async () => {
    ui(); useUI.getState().openDrawer('mission', 'm_vip', 'devis');
    await waitFor(() => expect(screen.getByTestId('dv-lignes')).toBeInTheDocument());
    expect(lab('Titre de la section A')).toHaveValue('Accueil & transferts'); expect(lab('Désignation A1')).toHaveValue('Accueil VIP au Bourget'); expect((lab('Précision A1') as HTMLInputElement).value).toMatch(/pied de l’avion/);
    expect(screen.getByTestId('dv-s-0')).toHaveTextContent(/1\s210,00\s€/); expect(lab('Moment de l’échéance 1')).toHaveValue('À la signature du devis');
    expect(screen.getByTestId('ech-30-70')).toHaveAttribute('aria-pressed', 'true'); expect(screen.getByTestId('ech-row-0')).toHaveTextContent(/7\s819,20\s€/);
    fireEvent.click(screen.getByRole('button', { name: 'Monter la section B' }));
    expect(lab('Titre de la section A')).toHaveValue('Véhicules & chauffeur'); expect(lab('Désignation A1')).toHaveValue('Mercedes Classe V VIP'); expect(lab('Désignation B1')).toHaveValue('Accueil VIP au Bourget');
    expect(screen.getByRole('button', { name: 'Monter la section A' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Descendre la ligne B1' })); expect(lab('Désignation B1')).toHaveValue('Transfert Le Bourget → Plaza Athénée'); expect(lab('Désignation B2')).toHaveValue('Accueil VIP au Bourget');
  });

  it('créer : section, ligne avec précision, échéancier 30 / 70 ; somme ≠ 100 % signalée ; enregistrer numérote et garde tout', async () => {
    ui(); useUI.getState().openDrawer('mission', 'm_shop', 'devis');
    await waitFor(() => expect(screen.getByTestId('dv-new')).toBeInTheDocument()); fireEvent.click(screen.getByTestId('dv-new'));
    fireEvent.change(lab('Délai'), { target: { value: '1 jour' } });
    fireEvent.click(screen.getByTestId('dv-add-section')); fireEvent.change(lab('Titre de la section A'), { target: { value: 'Shopping' } });
    fireEvent.click(screen.getByTestId('dv-add-ligne')); fireEvent.change(lab('Désignation A1'), { target: { value: 'Interprète mandarin' } }); fireEvent.change(lab('Prix unitaire HT A1'), { target: { value: '400' } });
    fireEvent.click(within(screen.getByTestId('dv-l-2')).getByRole('button', { name: /Ajouter une précision/ })); fireEvent.change(lab('Précision A1'), { target: { value: 'Demi-journée, rendez-vous au Ritz' } });
    expect(screen.queryByTestId('fold-echeancier')).toHaveTextContent('Facultatif'); fireEvent.click(within(screen.getByTestId('fold-echeancier')).getByRole('button', { name: /Échéancier/ }));
    fireEvent.click(screen.getByTestId('ech-30-70')); expect(screen.queryByTestId('ech-alert')).toBeNull();
    fireEvent.change(lab('Part de l’échéance 2 (%)'), { target: { value: '60' } }); expect(screen.getByTestId('ech-alert')).toHaveTextContent('Les échéances totalisent 90 % : il manque 10 %.');
    fireEvent.click(screen.getByTestId('save')); await waitFor(() => expect(screen.getByText(/totalisent 90 %/, { selector: '.toast, [class*="toast"] *, div' })).toBeInTheDocument());
    expect(sim.state().db.missions.get('m_shop')!.devis).toBeFalsy();
    fireEvent.change(lab('Part de l’échéance 2 (%)'), { target: { value: '70' } }); fireEvent.click(screen.getByTestId('save'));
    await waitFor(() => expect(screen.getByTestId('dv-num')).toHaveTextContent(/^D-\d{4}-\d{4}$/));
    const dv = sim.state().db.missions.get('m_shop')!.devis as Devis;
    expect(dv.delai).toBe('1 jour'); expect(dv.echeancier).toEqual([{ pct: 30, label: 'À la signature du devis' }, { pct: 70, label: 'Avant le début de la prestation' }]);
    const i = dv.lignes.findIndex((l) => l.type === 'section'); expect(dv.lignes[i]).toEqual({ type: 'section', d: 'Shopping' }); expect(dv.lignes[i + 1]).toMatchObject({ d: 'Interprète mandarin', pu: 400, note: 'Demi-journée, rendez-vous au Ritz' });
  });

  it('erreur de validation affichée à côté du champ : section sans titre, validité hors bornes', async () => {
    ui(); useUI.getState().openDrawer('mission', 'm_vip', 'devis'); await waitFor(() => expect(screen.getByTestId('dv-lignes')).toBeInTheDocument());
    fireEvent.change(lab('Titre de la section C'), { target: { value: '' } }); fireEvent.change(lab('Validité (jours)'), { target: { value: '400' } });
    fireEvent.click(screen.getByTestId('save'));
    await waitFor(() => expect(within(screen.getByTestId('dv-s-8')).getByRole('alert')).toHaveTextContent('Titre de section requis.'));
    expect(screen.getByTestId('dv-head')).toHaveTextContent('Validité : un nombre de jours entre 1 et 365.'); expect(lab('Titre de la section C')).toHaveAttribute('aria-invalid', 'true');
  });

  it('reprendre un devis existant : structure copiée, numéro et règlements du devis courant gardés', async () => {
    ui(); useUI.getState().openDrawer('mission', 'm_g63', 'devis'); await waitFor(() => expect(screen.getByTestId('dv-reprendre')).toBeInTheDocument());
    fireEvent.click(screen.getByTestId('dv-reprendre')); fireEvent.change(screen.getByTestId('dv-reprise-q'), { target: { value: 'printemps' } });
    fireEvent.click(screen.getByTestId('rep-m_vip')); fireEvent.click(screen.getByTestId('rep-ok'));
    await waitFor(() => expect(lab('Titre de la section D')).toHaveValue('Coordination'));
    expect(screen.getByTestId('dv-num')).toHaveTextContent('D-2026-0013'); expect(screen.getByTestId('fold-planning')).toHaveTextContent('5 étapes'); expect(lab('Délai')).toHaveValue('5 jours'); expect(lab('Objet')).toHaveValue('');
    expect(screen.getAllByLabelText('Montant du règlement').length).toBeGreaterThan(0);
  });
});

describe('devis exemple D-2026-0003 (PDF modèle)', () => {
  it('totaux 13 750 / 2 750 / 16 500, validation, sections A–D comme le PDF', () => {
    expect(devisTotals(EXEMPLE_DEVIS)).toMatchObject({ ht: 13750, tva: 2750, ttc: 16500 }); expect(validate.devis(EXEMPLE_DEVIS)).toEqual({ ok: true, errors: {} });
    const n = lineNums(EXEMPLE_DEVIS.lignes); expect(n.filter((x) => /^[A-Z]$/.test(x))).toEqual(['A', 'B', 'C', 'D']); expect(n[n.length - 1]).toBe('D2'); expect(n).toContain('C7'); expect(n).toContain('B6');
    expect(Object.values(sectionTotals(EXEMPLE_DEVIS.lignes))).toEqual([2550, 5000, 5550, 650]);
    expect(EXEMPLE_DEVIS).toMatchObject({ numero: 'D-2026-0003', nature: 'Prestation de services', delai: '9 semaines', ref: 'Site + CRM', validite: 15 }); expect(echMontants(EXEMPLE_DEVIS)).toEqual([4950, 6600, 4950]);
    expect(EXEMPLE_PDF).toBe('/exemples/devis-exemple-D-2026-0003.pdf');
  });
  it('« Reprendre un devis existant » le propose en premier, sans dépendre des données ; la reprise ne copie pas son numéro', () => {
    expect(repriseSources([], [], '', null)[0]).toMatchObject({ id: EXEMPLE_SOURCE, titre: 'Exemple — Site premium & CRM (D-2026-0003)', ht: 13750, n: 18 });
    expect(repriseSources([], [], 'crm', null)).toHaveLength(1); expect(repriseSources([], [], 'rashid', null)).toHaveLength(0);
    const S0 = seed(); const r = repriseSources(S0.missions as never, S0.clients as never, '', null); expect(r[0].id).toBe(EXEMPLE_SOURCE); expect(r.filter((x) => x.id === 'm_exemple')).toHaveLength(0);
    expect(reprendreDevis(EXEMPLE_DEVIS)).not.toHaveProperty('numero');
  });
  it('démo : demande exemple D-2026-0003 et tâche du jour pour Amel et Youssouf', () => {
    const m = seed().missions.find((x) => x.id === 'm_exemple') as unknown as Mission; expect((m.devis as Devis).numero).toBe('D-2026-0003'); expect(validate.mission(m as never).ok).toBe(true);
    expect((m.taches || []).map((t) => t.resp).sort()).toEqual(['amel', 'youssouf']); expect(seed().clients.find((c) => c.id === m.clientId)!.nom).toMatch(/Exemple/);
  });
  it('bandeau « Exemple » : Amel et Youssouf, fermeture mémorisée par personne ; pas pour Aziz', () => {
    localStorage.clear(); const D = { missions: [], clients: [], vehicules: [], partenaires: [], services: [] };
    const r = render(<MemoryRouter><ExempleBanner me="amel" D={D} /></MemoryRouter>); expect(screen.getByTestId('exemple-banner')).toHaveTextContent('Nouveau modèle de devis : D-2026-0003');
    fireEvent.click(screen.getByTestId('exemple-fermer')); expect(screen.queryByTestId('exemple-banner')).toBeNull(); r.unmount();
    render(<MemoryRouter><ExempleBanner me="amel" D={D} /></MemoryRouter>); expect(screen.queryByTestId('exemple-banner')).toBeNull(); cleanup();
    render(<MemoryRouter><ExempleBanner me="youssouf" D={D} /></MemoryRouter>); expect(screen.getByTestId('exemple-banner')).toBeInTheDocument(); cleanup();
    render(<MemoryRouter><ExempleBanner me="aziz" D={D} /></MemoryRouter>); expect(screen.queryByTestId('exemple-banner')).toBeNull(); localStorage.clear();
  });
});
