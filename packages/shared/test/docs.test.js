import { test } from 'node:test';
import assert from 'node:assert/strict';
import { devisDoc, carnetDoc, maisonInfo, maisonMissing, docShell, programmeSteps, MAISON_FIELDS, devisRows, echeancierAmounts, fmtId, devisTotals } from '../index.js';

const maison = { raison: 'Amane SAS', adresse: '12 avenue Montaigne, 75008 Paris', siren: '123 456 789', tva: 'FR12123456789', iban: 'FR76 3000 6000 0112 3456 7890 189', bic: 'AGRIFRPP', tel: '+33 1 00 00 00 00', email: 'bonjour@amane.paris' };
const client = { nom: 'Jean Dupont', hotel: 'Plaza Athénée', langue: 'FR', tel: '+33600000000' };
const mission = {
  titre: 'Urus 3 jours', responsable: 'aziz', debut: '2026-11-20T10:00', fin: '2026-11-22T18:00',
  devis: { numero: 'D-2026-0007', date: '2026-11-03', factureNumero: 'F-2026-0003', factureDate: '2026-11-05', statut: 'accepte', remise: 0, tva: 20,
    lignes: [{ d: 'Lamborghini Urus <SE>', q: 3, u: 'jour', pu: 1000 }], paiements: [{ date: '2026-11-05', montant: 3600, moyen: 'virement' }] },
  programme: [{ dt: '2026-11-21T20:00', type: 'restaurant', partenaireId: 'p2' }, { dt: '2026-11-20T10:00', type: 'transfert', lieu: 'CDG' }],
};

test('maisonInfo : nettoie, complète par les valeurs par défaut ; maisonMissing liste les mentions légales absentes', () => {
  assert.equal(MAISON_FIELDS.length, 13);
  const m = maisonInfo({ raison: '  Amane SAS ', iban: '' }, { iban: 'FR76 ENV', bic: 'ENVBIC' });
  assert.equal(m.raison, 'Amane SAS');
  assert.equal(m.iban, 'FR76 ENV', 'IBAN vide → défaut (variable d’environnement)');
  assert.equal(m.siren, '');
  assert.deepEqual(maisonMissing(m), ['adresse', 'siren', 'tva']);
  assert.deepEqual(maisonMissing(maison), []);
});

test('facture A4 : mentions légales, totaux, acquittée, échappement, thème bordeaux', () => {
  const html = devisDoc({ mission, client, kind: 'facture', maison });
  assert.ok(html.startsWith('<!doctype html><html lang="fr" dir="ltr">'));
  assert.ok(html.includes('<h1>Facture</h1>') && html.includes('F-2026-0003'));
  assert.ok(html.includes('SIREN 123 456 789') && html.includes('TVA FR12123456789') && html.includes('Amane SAS'));
  assert.ok(html.includes('FR76 3000 6000 0112 3456 7890 189') && html.includes('AGRIFRPP'));
  assert.ok(html.includes('Lamborghini Urus &lt;SE&gt;'), 'désignation échappée');
  assert.ok(/3\s?600,00\s€/.test(html), 'TTC 3 600,00 €');
  assert.ok(html.includes('Acquittée'), 'facture soldée');
  assert.ok(html.includes('Devis D-2026-0007'), 'référence du devis');
  assert.ok(html.includes('Échéance 05/12/2026'), 'échéance à 30 jours');
  assert.ok(html.includes('Votre interlocuteur : Aziz'));
  assert.ok(html.includes('#5B1622') && html.includes('#F6F1E8') && html.includes('#B8955C'));
  assert.ok(html.includes('M452 -6 L560 -6'), 'le A à serrure');
  assert.ok(html.includes('Arrive as a <em>Guest</em>. Leave with a <em>Story</em>.'));
  assert.ok(!html.includes('class="ph"'));
});

test('devis : pages client sans « [SIREN] », usage interne avec champs à compléter visibles', () => {
  const pub = devisDoc({ mission, client: { ...client, langue: 'EN' }, kind: 'devis', maison: {} });
  assert.ok(pub.includes('<h1>Quotation</h1>') && pub.includes('Valid until 18/11/2026'));
  assert.ok(!pub.includes('[SIREN]') && !pub.includes('class="ph"'), 'aucun gabarit vide montré au client');
  assert.ok(!pub.includes('Acquittée') && !pub.includes('Paid</span>'));
  const int = devisDoc({ mission, client, kind: 'devis', maison: {}, placeholders: true });
  assert.ok(int.includes('[SIREN]') && int.includes('[Raison sociale]') && int.includes('[IBAN]'));
});

test('arabe : RTL, polices arabes, textes traduits', () => {
  const html = devisDoc({ mission, client: { nom: 'خالد', langue: 'AR' }, kind: 'devis', maison });
  assert.ok(html.includes('<html lang="ar" dir="rtl">') && html.includes('Amiri') && html.includes('عرض سعر') && html.includes('صادر عن'));
});

test('carnet de séjour : étapes triées par jour, partenaire, interlocuteur, pied non légal', () => {
  assert.deepEqual(programmeSteps(mission).map((x) => x.type), ['transfert', 'restaurant']);
  const html = carnetDoc({ mission, client: { ...client, langue: 'ES' }, partenaires: [{ id: 'p2', nom: 'Le Meurice', adresse: '228 rue de Rivoli' }], maison });
  assert.ok(html.includes('Programa de su estancia') && html.includes('Estimado/a Jean Dupont:'));
  assert.ok(html.indexOf('Traslado') < html.indexOf('Restaurante'), 'ordre chronologique');
  assert.ok(html.includes('Le Meurice') && html.includes('228 rue de Rivoli') && html.includes('20:00'));
  assert.ok(!html.includes('SIREN'), 'pas de mentions légales sur le carnet');
  assert.ok(html.includes('bonjour@amane.paris'));
});

test('docShell : contenu « after » sous la feuille, masqué à l’impression', () => {
  const html = docShell({ lang: 'FR', title: 'X', body: '<p>b</p>', after: '<form id="accept"></form>' });
  assert.ok(html.includes('<div class="after"><form id="accept"></form></div>'));
  assert.ok(html.includes('.bar,.after{display:none}'));
});

// ---------- gabarit détaillé : sections, échéancier, planning, client pro, pagination ----------

const sec = (d) => ({ type: 'section', d });
const proDevis = {
  numero: 'D-2026-0003', date: '2026-12-01', statut: 'envoye', tva: 20, validite: 15,
  objet: 'Site premium & CRM', nature: 'Prestation de services', delai: '9 semaines', ref: 'Site + CRM',
  lignes: [
    { d: 'Ligne libre', q: 1, u: 'forfait', pu: 100 },
    sec('Cadrage & conception'), { d: 'Atelier', q: 1, u: 'forfait', pu: 450, note: 'Réunion de lancement' }, { d: 'Maquettes', q: 2, u: 'page', pu: 300 },
    sec('Site'), { d: 'Pages', q: 8, u: 'page', pu: 250 },
  ],
  echeancier: [{ pct: 30, label: 'À la signature' }, { pct: 40, label: 'Maquettes' }, { pct: 30, label: 'Mise en ligne' }],
  planning: [{ quand: 'Sem. 1', quoi: 'Cadrage', note: 'validation client' }], inclus: ['Code source'], exclus: ['Hébergement'],
  conditions: 'Le client fournit les textes.',
};
const proClient = { societe: 'Delacroix SAS', forme: 'SAS', siren: '552100554', adresse: '8 rue de la Paix, 75002 Paris', nom: 'Claire Delacroix', email: 'claire@delacroix.fr', tel: '+33 1 42 00 00 00', tvaIntra: 'FR40552100554', langue: 'FR' };
const fullMaison = { ...maison, raison: 'AMANE AGENCY SAS', siren: '133180562', rcs: 'Paris', siret: '13318056200018', capital: '10 000 €', titulaire: 'AMANE AGENCY', site: 'amane.paris' };

test('devisRows : sections A, B… avec sous-totaux, lignes A1, A2…, lignes hors section 1, 2… ; totaux sans les sections', () => {
  const r = devisRows(proDevis);
  assert.deepEqual(r.map((x) => x.code), ['1', 'A', 'A1', 'A2', 'B', 'B1']);
  assert.deepEqual(r.filter((x) => x.type === 'section').map((x) => x.total), [1050, 2000]);
  assert.equal(r[3].section, 'A');
  assert.equal(devisTotals(proDevis).ht, 3150);
  const html = devisDoc({ mission: { responsable: 'amel', devis: proDevis }, client: proClient, maison: fullMaison });
  assert.ok(/<tr class="sec" data-s="A"><td colspan="4"><span class="sl">A<\/span><span class="stt">Cadrage &amp; conception<\/span><\/td><td class="n">1\s050,00\s€<\/td><\/tr>/.test(html), 'intertitre A et sous-total');
  assert.ok(html.includes('<span class="no">A2</span>') && html.includes('<span class="no">1</span>'));
  assert.ok(html.includes('<div class="nt">Réunion de lancement</div>'), 'note sous la désignation');
  assert.ok(html.includes('<td class="u">pages</td>') && html.includes('<td class="u">forfait</td>'), 'unité au pluriel');
  assert.ok(html.includes('data-suite="(suite)"'));
});

test('échéancier : montants au centime, la dernière échéance absorbe l’arrondi', () => {
  const dv = { tva: 20, lignes: [{ d: 'x', q: 1, pu: 1000.01 }], echeancier: [{ pct: 33.33, label: 'a' }, { pct: 33.33, label: 'b' }, { pct: 33.34, label: 'c' }] };
  const ttc = devisTotals(dv).ttc;
  const e = echeancierAmounts(dv);
  assert.equal(ttc, 1200.01);
  assert.deepEqual(e.map((x) => x.montant), [399.96, 399.96, 400.09]);
  assert.equal(Math.round(e.reduce((x, y) => x + y.montant, 0) * 100), Math.round(ttc * 100));
  assert.deepEqual(echeancierAmounts({ lignes: [] }), []);
  const html = devisDoc({ mission: { devis: proDevis }, client: proClient, maison: fullMaison });
  assert.ok(html.includes('Échéancier de paiement') && /4\s950,00\s€ <span class="tl">TTC<\/span>/.test(html) === false, 'montants du devis');
  assert.ok(/30\s%/.test(html) && /1\s134,00\s€ <span class="tl">TTC<\/span>/.test(html) && /1\s512,00\s€/.test(html));
  assert.ok(html.includes('Chaque échéance donne lieu à une facture.'));
});

test('client professionnel : identité, mentions B2B, objet, planning, inclus, signatures, pied légal complet', () => {
  const html = devisDoc({ mission: { responsable: 'amel', devis: proDevis }, client: proClient, maison: fullMaison });
  assert.ok(html.includes('<b>Delacroix SAS</b>SAS · SIREN 552 100 554<br>8 rue de la Paix, 75002 Paris<br>Claire Delacroix · claire@delacroix.fr<br>+33 1 42 00 00 00<br>TVA FR40552100554'));
  assert.ok(html.includes('133 180 562 RCS Paris · SIRET 133 180 562 00018'), 'SIREN/SIRET lisibles');
  assert.ok(html.includes('Votre interlocutrice : Amel'));
  assert.ok(html.includes('Site premium <em class="amp">&amp;</em> CRM'), 'esperluette en italique');
  assert.ok(html.includes('<span class="fl">Nature</span>') && html.includes('9 semaines') && html.includes('Site + CRM'));
  assert.ok(html.includes('Pas d’escompte') && html.includes('3 fois le taux d’intérêt légal') && /40\s€ pour frais de recouvrement/.test(html) && html.includes('L441-10'));
  assert.ok(html.includes('<p class="cp">Le client fournit les textes.</p>'), 'conditions particulières');
  assert.ok(html.includes('Devis valable 15 jours.') && html.includes('Valable jusqu’au 16/12/2026'));
  assert.ok(html.includes('Planning prévisionnel') && html.includes('<small>· validation client</small>') && html.includes('Inclus') && html.includes('Non inclus'));
  assert.ok(html.includes('Titulaire AMANE AGENCY') && html.includes('Référence à rappeler : <span class="mono">D-2026-0003</span>'));
  assert.ok(html.includes('Pour Amane') && html.includes('AMANE AGENCY — Amel') && html.includes('Date, signature et mention « Bon pour accord »'));
  assert.ok(html.includes('SAS au capital de 10 000 €') && html.includes('amane.paris'));
  assert.ok(html.includes('data-next="Suite du devis page {n} →"') && html.includes('<template class="top2">') && html.includes('Devis D-2026-0003</div><div class="meta">01/12/2026 → 16/12/2026 · Suite</div>'));
  assert.ok(html.includes('<span class="pn" data-sep=" · "></span>'), 'numéro de page rempli par la pagination');
  assert.ok(!html.includes('class="ph"'));
});

test('client particulier : pas de SIREN ni de mentions B2B, acompte et dépôt de garantie', () => {
  const html = devisDoc({ mission: { devis: { ...proDevis, echeancier: [] } }, client: { nom: 'Jean Dupont', hotel: 'Plaza Athénée', pays: 'France', langue: 'FR' }, maison: {}, placeholders: true });
  assert.ok(html.includes('<b>Jean Dupont</b>Plaza Athénée, France'));
  assert.ok(!html.includes('[Forme juridique]') && !html.includes('SIREN 5') && !html.includes('escompte'));
  assert.ok(html.includes('Acompte de 30 % à la confirmation') && html.includes('Dépôt de garantie'));
  const sched = devisDoc({ mission: { devis: proDevis }, client: { nom: 'Jean', langue: 'FR' }, maison: {} });
  assert.ok(sched.includes('Règlement selon l’échéancier ci-dessus.'));
});

test('placeholders : client pro aux champs vides et maison incomplète affichent des repères', () => {
  const html = devisDoc({ mission: { devis: proDevis }, client: { societe: 'Raison sociale du client', langue: 'FR' }, maison: {}, placeholders: true });
  for (const x of ['[Forme juridique]', '[SIREN]', '[Adresse]', '[Contact]', '[E-mail]', '[Téléphone]', '[Raison sociale]', '[IBAN]', '[BIC]', '[TVA intracom.]']) assert.ok(html.includes(x), x);
  const pub = devisDoc({ mission: { devis: proDevis }, client: { societe: 'Raison sociale du client', langue: 'FR' }, maison: {} });
  assert.ok(!pub.includes('class="ph"') && !pub.includes('[SIREN]'));
});

test('ancien devis : document court, sans blocs vides', () => {
  const html = devisDoc({ mission: { titre: 'Urus', devis: { numero: 'D-2026-0001', date: '2026-11-03', lignes: [{ d: 'Urus', q: 3, u: 'jour', pu: 1000 }] } }, client, maison });
  for (const x of ['Échéancier', 'Planning', 'Inclus', 'class="sec"', 'Nature', 'class="cp"', '(suite)</small>']) assert.ok(!html.includes(x), x);
  assert.ok(html.includes('<span class="no">1</span>') && html.includes('<td class="u">jours</td>') && html.includes('<div class="objet kwn solo">'));
  assert.ok(html.includes('Pour Amane'), 'signatures du devis');
  const fac = devisDoc({ mission: { titre: 'Urus', devis: { factureNumero: 'F-1', lignes: [{ d: 'Urus', q: 1, pu: 10 }] } }, client, maison, kind: 'facture' });
  assert.ok(!fac.includes('Pour Amane') && !fac.includes('Bon pour accord'), 'pas de signature sur la facture');
  const empty = devisDoc({ mission: {}, client: {}, maison: {} });
  assert.ok(!empty.includes('<table class="lines"') && !empty.includes('class="objet'));
});

test('échappement HTML de tous les champs saisis', () => {
  const x = '<img src=x onerror=alert(1)>';
  const html = devisDoc({ mission: { titre: x, devis: { objet: x, nature: x, delai: x, ref: x, conditions: x, lignes: [sec(x), { d: x, note: x, q: 1, u: x, pu: 1 }], echeancier: [{ pct: 100, label: x }], planning: [{ quand: x, quoi: x, note: x }], inclus: [x], exclus: [x] } },
    client: { societe: x, forme: x, siren: x, adresse: x, nom: x, email: x, tel: x, tvaIntra: x }, maison: Object.fromEntries(MAISON_FIELDS.map((f) => [f.k, x])), placeholders: true });
  assert.ok(!html.includes('<img'), 'aucune balise injectée');
  assert.ok(html.includes('&lt;img src=x onerror=alert(1)&gt;'));
});

test('arabe : RTL, isolement bidi des données latines, flèches inversées', () => {
  const html = devisDoc({ mission: { responsable: 'amel', devis: { ...proDevis, objet: 'إقامة' } }, client: { nom: 'خالد', tel: '+966 50 000 0000', langue: 'AR' }, maison: fullMaison });
  assert.ok(html.includes('<html lang="ar" dir="rtl">') && html.includes('جدول الدفعات') && html.includes('غير مشمول'));
  assert.ok(html.includes('<bdi>133 180 562 RCS Paris · SIRET 133 180 562 00018</bdi>') && html.includes('<bdi>+966 50 000 0000</bdi>'));
  assert.ok(html.includes('data-next="يتبع عرض السعر في الصفحة {n} ←"') && html.includes(' ← '));
  assert.ok(html.includes('letter-spacing:0'), 'pas d’espacement des lettres sur l’arabe');
});

test('pagination : script inline, feuille continue sans JS, impression une feuille par page', () => {
  const html = devisDoc({ mission, client, kind: 'devis', maison });
  assert.ok(html.includes('<div class="sheet src"') && html.includes("matchMedia('(min-width: 210mm)')") && html.includes('beforeprint'));
  assert.ok(html.includes('.pages .sheet{width:210mm;max-width:none;height:297mm'));
  assert.ok(html.includes('.pages .sheet:last-child{break-after:auto'));
  assert.ok(!/<script>[^]*SIREN[^]*<\/script>/.test(html));
  assert.equal(fmtId('133180562', 9), '133 180 562');
  assert.equal(fmtId('13318056200018', 14), '133 180 562 00018');
  assert.equal(fmtId('RCS 123', 9), 'RCS 123');
  const carnet = carnetDoc({ mission, client, maison });
  assert.ok(carnet.includes('data-next="Suite du programme page {n} →"') && carnet.includes('class="day kwn"'));
});
