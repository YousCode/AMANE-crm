import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fresh, call, H, login } from './helpers.js';

const MISSION = { titre: 'G 63', statut: 'confirmee', montant: 1200, acompte: 400, devis: { numero: 'D-1', lignes: [{ d: 'G 63', q: 1, pu: 1000 }], tva: 20 } };

test('Par défaut, Evan voit les montants et les devis comme toute l’équipe', async () => {
  delete process.env.SANS_CHIFFRES;
  fresh();
  const amel = await login('amel', '1234');
  await call(H.doc, { method: 'PUT', url: '/api/doc/missions/m1', cookie: amel, body: MISSION });
  const evan = await login('evan', '4321');
  const s = await call(H.sync, { url: '/api/sync', cookie: evan });
  const m = s.json.changes.missions.find((x) => x.id === 'm1');
  assert.equal(m.montant, 1200);
  assert.equal(m.devis.numero, 'D-1');
  const me = await call(H.auth, { url: '/api/auth/me', cookie: evan });
  assert.equal(me.json.user.sansChiffres, undefined);
  // Evan rédige un devis : le montant est bien enregistré.
  const e = await call(H.doc, { method: 'PUT', url: '/api/doc/missions/m1', cookie: evan, body: { ...MISSION, montant: 1500 } });
  assert.equal(e.status, 200);
  const a = await call(H.sync, { url: '/api/sync', cookie: amel });
  assert.equal(a.json.changes.missions.find((x) => x.id === 'm1').montant, 1500);
});

test('SANS_CHIFFRES=evan : il ne reçoit aucun chiffre et ne peut pas en changer ; Amel voit tout', async () => {
  process.env.SANS_CHIFFRES = 'evan';
  try {
    fresh();
    const amel = await login('amel', '1234');
    const put = await call(H.doc, { method: 'PUT', url: '/api/doc/missions/m1', cookie: amel, body: MISSION });
    assert.equal(put.status, 200);
    await call(H.doc, { method: 'PUT', url: '/api/doc/vehicules/v1', cookie: amel, body: { nom: 'Urus', tarifJour: 1500, journal: [{ date: '2026-11-01', type: 'entretien', libelle: 'Pneus', cout: 900 }] } });

    const evan = await login('evan', '4321');
    const me = await call(H.auth, { url: '/api/auth/me', cookie: evan });
    assert.equal(me.json.user.sansChiffres, true);
    const s = await call(H.sync, { url: '/api/sync', cookie: evan });
    assert.equal(s.status, 200);
    const m = s.json.changes.missions.find((x) => x.id === 'm1');
    assert.equal(m.titre, 'G 63');
    for (const k of ['montant', 'acompte', 'devis']) assert.equal(m[k], undefined, k);
    const v = s.json.changes.vehicules.find((x) => x.id === 'v1');
    assert.equal(v.tarifJour, undefined);
    assert.equal(v.journal[0].cout, undefined);
    assert.equal(v.journal[0].libelle, 'Pneus');
    assert.deepEqual(s.json.compteurs, {});

    // Evan enregistre la mission (planning) avec un faux montant : les chiffres en base restent intacts.
    const e = await call(H.doc, { method: 'PUT', url: '/api/doc/missions/m1', cookie: evan, body: { titre: 'G 63 — mariage', statut: 'confirmee', montant: 1 } });
    assert.equal(e.status, 200);
    const a = await call(H.sync, { url: '/api/sync', cookie: amel });
    const m2 = a.json.changes.missions.find((x) => x.id === 'm1');
    assert.equal(m2.titre, 'G 63 — mariage');
    assert.equal(m2.montant, 1200);
    assert.equal(m2.devis.numero, 'D-1');

    const f = await call(H.sync, { url: '/api/flotte/rentabilite', cookie: evan });
    assert.equal(f.status, 403);
  } finally {
    delete process.env.SANS_CHIFFRES;
  }
});
