import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fresh, call, H, login, at } from './helpers.js';
import { rappelRapports, bilanRapports, joursRapport, isoDow } from '../src/lib/rapports.js';

const MAIL_ENV = { BREVO_API_KEY: 'xkeysib-test', MAIL_FROM_EMAIL: 'equipe@amane.paris', PUBLIC_URL: 'https://amane.paris' };

function capterMails() {
  const mails = [];
  const avant = globalThis.fetch;
  globalThis.fetch = async (u, init = {}) => {
    if (String(u).startsWith('https://api.brevo.com/')) { mails.push(JSON.parse(init.body)); return new Response('{"messageId":"x"}', { status: 201 }); }
    return avant(u, init);
  };
  return mails;
}

test('RAPPORTS : Evan travaille lundi, mardi, mercredi par défaut', () => {
  assert.deepEqual(joursRapport(undefined), { evan: [1, 2, 3] });
  assert.deepEqual(joursRapport('evan:1-2-3, inconnu:1, aziz:5'), { evan: [1, 2, 3], aziz: [5] });
  assert.equal(isoDow('2026-11-30'), 1); // lundi
  assert.equal(isoDow('2026-12-06'), 7); // dimanche
});

test('Compte rendu : chacun écrit le sien, jamais celui d’un autre', async () => {
  fresh();
  const evan = await login('evan', '4321');
  const amel = await login('amel', '1234');
  const ok = await call(H.doc, { method: 'PUT', url: '/api/doc/rapports/evan-2026-12-01', cookie: evan, body: { fait: 'Planning de la semaine', envoyeAt: '2026-12-01T16:30:00.000Z', user: 'amel', date: '1999-01-01' } });
  assert.equal(ok.status, 200);
  const s = await call(H.sync, { url: '/api/sync', cookie: amel });
  const r = s.json.changes.rapports.find((x) => x.id === 'evan-2026-12-01');
  assert.equal(r.user, 'evan');
  assert.equal(r.date, '2026-12-01');
  assert.equal(r.fait, 'Planning de la semaine');
  const vol = await call(H.doc, { method: 'PUT', url: '/api/doc/rapports/evan-2026-12-01', cookie: amel, body: { fait: 'faux' } });
  assert.equal(vol.status, 403);
  const del = await call(H.doc, { method: 'DELETE', url: '/api/doc/rapports/evan-2026-12-01', cookie: amel });
  assert.equal(del.status, 403);
  const bad = await call(H.doc, { method: 'PUT', url: '/api/doc/rapports/evan-demain', cookie: evan, body: { fait: 'x' } });
  assert.equal(bad.status, 403);
  // Les tâches d'équipe : tout le monde peut en créer et les déplacer.
  const t = await call(H.doc, { method: 'PUT', url: '/api/doc/taches/t1', cookie: amel, body: { titre: 'Relancer le carrossier', resp: 'evan', colonne: 'afaire' } });
  assert.equal(t.status, 200);
  const t2 = await call(H.doc, { method: 'PUT', url: '/api/doc/taches/t1', cookie: evan, body: { titre: 'Relancer le carrossier', resp: 'evan', colonne: 'fait' } });
  assert.equal(t2.status, 200);
});

test('16 h 45 : rappel à Evan un mardi sans compte rendu, rien le jeudi ni s’il l’a envoyé', async () => {
  const { db } = fresh(MAIL_ENV);
  const mails = capterMails();
  await db.collection('users').insertOne({ _id: 'evan', email: 'evan@example.com' });
  await db.collection('users').insertOne({ _id: 'youssouf', email: 'yc@example.com' });

  at('2026-12-03T15:45:00Z'); // jeudi 16 h 45 à Paris : Evan ne travaille pas
  assert.deepEqual((await rappelRapports(db)).envoyes, []);

  at('2026-12-01T15:45:00Z'); // mardi 16 h 45
  const r = await rappelRapports(db);
  assert.deepEqual(r.envoyes, ['evan']);
  assert.equal(mails.length, 1);
  assert.equal(mails[0].to[0].email, 'evan@example.com');
  assert.match(mails[0].subject, /Evan, ton compte rendu de 17 h/);
  assert.match(mails[0].htmlContent, /amane\.paris\/crm#taches/);
  assert.deepEqual((await rappelRapports(db)).envoyes, [], 'un seul rappel par jour');

  // 18 h : pas de compte rendu → le bilan le signale à Youssouph.
  at('2026-12-01T17:00:00Z');
  const b = await bilanRapports(db);
  assert.equal(b.envoye, true);
  assert.equal(b.manquants, 1);
  assert.equal(mails[1].to[0].email, 'yc@example.com');
  assert.match(mails[1].subject, /1 manquant/);

  // Le mercredi, Evan l'a envoyé avant 16 h 45 : pas de rappel, et le bilan reprend son texte.
  await db.collection('rapports').insertOne({ _id: 'evan-2026-12-02', user: 'evan', date: '2026-12-02', fait: 'Devis Dubaï <envoyé>', termine: ['Relancer le carrossier'], bloquant: '', demain: 'Planning G 63', envoyeAt: '2026-12-02T15:20:00.000Z' });
  at('2026-12-02T15:45:00Z');
  assert.deepEqual((await rappelRapports(db)).envoyes, []);
  at('2026-12-02T17:00:00Z');
  const b2 = await bilanRapports(db);
  assert.equal(b2.manquants, 0);
  const last = mails[mails.length - 1];
  assert.match(last.htmlContent, /Devis Dubaï &lt;envoyé&gt;/);
  assert.match(last.htmlContent, /Relancer le carrossier/);
  assert.match(last.htmlContent, /16:20/);
});
