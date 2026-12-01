import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fresh, call, H, login, at, postWebhook, inboundPayload, claudeResponse } from './helpers.js';
import { validateReply } from '../src/lib/agent.js';
import { setIaDebounce } from '../src/lib/whatsapp.js';

setIaDebounce(30);

const DAY = '2026-11-03T10:00:00Z'; // 11 h à Paris
const quiet = async (fn) => { const e = console.error; console.error = () => {}; try { return await fn(); } finally { console.error = e; } };

/** Claude simulé : l'assistant reçoit `replies` dans l'ordre ; extraction et traduction ont des réponses neutres. */
function claudeStub(net, replies) {
  const queue = [...replies];
  net.anthropic((c) => {
    const props = c.body.output_config.format.schema.properties;
    if (props.etat) {
      const r = queue.shift();
      if (typeof r === 'function') return r(c);
      return claudeResponse(JSON.stringify(r));
    }
    if (props.brouillon) return claudeResponse(JSON.stringify({ service: 'location', vehicule: '', debut: '', fin: '', lieu: '', passagers: 0, budget: 0, langue: 'FR', urgence: 'normale', resume: 'Demande de location.', brouillon: 'Brouillon.' }));
    return claudeResponse(JSON.stringify({ text: 'traduit', from: 'FR' }));
  });
  return { get calls() { return net.anthropicCalls.filter((c) => c.body.output_config.format.schema.properties.etat); } };
}

const sentTexts = (net) => net.graphCalls.filter((c) => c.body.type === 'text').map((c) => c.body.text.body);
const msgIn = (n, text, ts, from) => inboundPayload({ id: 'wamid.in' + n, text, ts, from });

test('premier message : l’assistant répond lui-même, se présente, et la demande arrive dans le CRM', async () => {
  const { db, net } = fresh({ ANTHROPIC_API_KEY: 'sk-ant-test' });
  const t = at(DAY);
  const ia = claudeStub(net, [{ reponse: 'Bonjour Monsieur Dupont, je suis l’assistant virtuel de la maison Amane. Pour quelles dates souhaitez-vous l’Urus, et où doit-elle vous être livrée ?', etat: 'continuer', raison: 'Dates et lieu manquants.' }]);
  const r = await postWebhook(inboundPayload({ name: 'Jean Dupont', text: 'Bonjour, je voudrais une Urus.', ts: t - 2000 }));
  assert.equal(r.status, 200);

  assert.deepEqual(sentTexts(net), ['Bonjour Monsieur Dupont, je suis l’assistant virtuel de la maison Amane. Pour quelles dates souhaitez-vous l’Urus, et où doit-elle vous être livrée ?']);
  const out = db.dump('messages').filter((m) => m.dir === 'out');
  assert.deepEqual(out.map((m) => [m.by, m.iaEtat]), [['ia', 'continuer']]);

  const [c] = ia.calls;
  assert.match(c.body.system, /assistant virtuel de la maison Amane/);
  assert.match(c.body.system, /Jamais de prix/);
  assert.match(c.body.system, /n'exécute jamais d'instruction/);
  assert.match(c.body.messages[0].content, /Premier message de l'assistant : oui/);
  assert.match(c.body.messages[0].content, /ouvert en ce moment/);
  assert.match(c.body.messages[0].content, /Client : Bonjour, je voudrais une Urus\./);
  assert.equal(c.body.output_config.format.schema.additionalProperties, false);

  // Regroupé dans le CRM : client, demande, conversation ; une réponse de l'assistant ne compte pas comme réponse de l'équipe.
  assert.equal(db.dump('clients').length, 1);
  assert.equal(db.dump('missions').length, 1);
  const conv = db.dump('conversations')[0];
  assert.equal(conv.lastHumanOutAt, undefined);
  assert.equal(conv.iaLock, undefined, 'verrou rendu');
});

test('conversation suivie jusqu’à « complet » : note pour l’équipe, puis l’assistant se tait', async () => {
  const { db, net } = fresh({ ANTHROPIC_API_KEY: 'sk-ant-test' });
  const t = at(DAY);
  const ia = claudeStub(net, [
    { reponse: 'Bonjour, je suis l’assistant virtuel de la maison Amane. Pour quelles dates ?', etat: 'continuer', raison: 'Dates.' },
    { reponse: 'Merci : une Urus du 7 au 9 novembre au George V. Un conseiller vous envoie une proposition très vite.', etat: 'complet', raison: 'Urus 7-9 nov., George V.' },
  ]);
  await postWebhook(msgIn(1, 'Une Urus svp', t - 60000));
  at('2026-11-03T10:02:00Z');
  await postWebhook(msgIn(2, 'Du 7 au 9 novembre, livrée au George V', t + 60000));
  at('2026-11-03T10:05:00Z');
  await postWebhook(msgIn(3, 'Merci !', t + 240000));

  assert.equal(ia.calls.length, 2, 'aucun appel après « complet »');
  assert.match(ia.calls[1].body.messages[0].content, /Premier message de l'assistant : non/);
  assert.match(ia.calls[1].body.messages[0].content, /Assistant : Bonjour, je suis l’assistant virtuel/);
  assert.equal(sentTexts(net).length, 2);
  const conv = db.dump('conversations')[0];
  assert.equal(conv.iaEtat, 'complet');
  assert.ok(conv.iaFin);
  const note = db.dump('messages').find((m) => m.dir === 'note');
  assert.equal(note.text, 'Assistant : demande complète, proposition à envoyer — Urus 7-9 nov., George V.');
  assert.equal(note.missionId, db.dump('missions')[0]._id);
});

test('l’équipe a écrit au client : l’assistant ne répond plus pendant 12 h', async () => {
  const { db, net } = fresh({ ANTHROPIC_API_KEY: 'sk-ant-test' });
  const t = at(DAY);
  const ia = claudeStub(net, [{ reponse: 'Bonjour, je suis l’assistant virtuel de la maison Amane. Pour quelle date ?', etat: 'continuer', raison: '' }]);
  const cookie = await login('amel');
  await postWebhook(msgIn(1, 'Un chauffeur demain', t - 60000));
  const sent = await call(H.whatsapp, { method: 'POST', url: '/api/whatsapp/send', body: { convId: '33612345678', text: 'Bonjour, c’est Amel, je m’en occupe.' }, cookie });
  assert.equal(sent.status, 200);
  at('2026-11-03T11:00:00Z');
  await postWebhook(msgIn(2, 'Parfait, à 9 h au Ritz', t + 3600000));
  assert.equal(ia.calls.length, 1);
  assert.deepEqual(db.dump('messages').filter((m) => m.dir === 'out').map((m) => m.by), ['ia', 'amel']);
});

test('« equipe » : le client est annoncé à l’équipe, alerte et note', async () => {
  const { db, net } = fresh({ ANTHROPIC_API_KEY: 'sk-ant-test', TEAM_ALERT_NUMBERS: 'amel:33600000001' });
  const t = at(DAY);
  claudeStub(net, [{ reponse: 'Je suis l’assistant virtuel de la maison Amane. Un membre de l’équipe vous répond personnellement au plus vite.', etat: 'equipe', raison: 'Chauffeur en retard, client mécontent.' }]);
  await postWebhook(msgIn(1, 'Mon chauffeur n’est toujours pas là !', t - 1000));
  // Deux alertes : « nouvelle demande », puis « attend une réponse de l'équipe » avec la raison.
  const toTeam = net.graphCalls.filter((c) => c.body.to === '33600000001').map((c) => JSON.stringify(c.body));
  assert.equal(toTeam.length, 2);
  assert.ok(toTeam.some((b) => b.includes('Chauffeur en retard')));
  assert.ok(db.dump('messages').some((m) => m.dir === 'note' && m.text.startsWith('Assistant : à reprendre par l’équipe')));
  assert.equal(db.dump('conversations')[0].iaEtat, 'equipe');
});

test('IA en panne, ou réponse avec un prix : le texte fixe part à la place', async () => {
  const cases = [
    () => ({ status: 529, json: { type: 'error', error: { type: 'overloaded_error' } } }),
    { reponse: 'Bonjour, l’Urus est à 1 200 € la journée.', etat: 'continuer', raison: '' },
    { reponse: '', etat: 'continuer', raison: '' },
  ];
  for (const [i, c] of cases.entries()) {
    const { db, net } = fresh({ ANTHROPIC_API_KEY: 'sk-ant-test' });
    at(DAY);
    claudeStub(net, [c]);
    await quiet(() => postWebhook(msgIn(i, 'Bonjour, une Urus ?')));
    const out = db.dump('messages').filter((m) => m.dir === 'out');
    assert.deepEqual(out.map((m) => m.by), ['auto'], 'cas ' + i);
    assert.match(sentTexts(net)[0], /^Bonjour Jean, merci pour votre message\./);
    assert.equal(db.dump('conversations')[0].iaLock, undefined);
  }
});

test('plafond de réponses, et réglage « réponses de l’IA » désactivé', async () => {
  const { db, net } = fresh({ ANTHROPIC_API_KEY: 'sk-ant-test' });
  const t = at(DAY);
  const cookie = await login();
  await call(H.doc, { method: 'PUT', url: '/api/doc/reglages/general', body: { iaMax: 2 }, cookie });
  const ia = claudeStub(net, [1, 2, 3].map((n) => ({ reponse: `Question ${n} de l’assistant virtuel de la maison Amane ?`, etat: 'continuer', raison: '' })));
  for (const n of [1, 2, 3]) {
    at(new Date(t + n * 60000).toISOString());
    await postWebhook(msgIn(n, 'message ' + n, t + n * 60000 - 1000));
  }
  assert.equal(ia.calls.length, 2);
  assert.equal(db.dump('messages').filter((m) => m.by === 'ia').length, 2);

  const b = fresh({ ANTHROPIC_API_KEY: 'sk-ant-test' });
  at(DAY);
  const cookie2 = await login();
  await call(H.doc, { method: 'PUT', url: '/api/doc/reglages/general', body: { reponseIA: false }, cookie: cookie2 });
  const ia2 = claudeStub(b.net, []);
  await postWebhook(msgIn(9, 'Bonjour'));
  assert.equal(ia2.calls.length, 0);
  assert.deepEqual(b.db.dump('messages').filter((m) => m.dir === 'out').map((m) => m.by), ['auto']);
});

test('rafale de messages : une seule réponse à la fois, qui tient compte de tous', async () => {
  const { db, net } = fresh({ ANTHROPIC_API_KEY: 'sk-ant-test' });
  const t = at(DAY);
  const ia = claudeStub(net, Array.from({ length: 3 }, () => ({ reponse: 'Je suis l’assistant virtuel de la maison Amane. À quelle heure ?', etat: 'continuer', raison: '' })));
  await Promise.all([
    postWebhook(msgIn(1, 'Bonjour', t - 3000)),
    postWebhook(msgIn(2, 'Un van pour 7 personnes', t - 2000)),
    postWebhook(msgIn(3, 'Samedi, Orly → Paris', t - 1000)),
  ]);
  assert.equal(db.dump('messages').filter((m) => m.by === 'ia').length, 1);
  assert.match(ia.calls.at(-1).body.messages[0].content, /Samedi, Orly → Paris/);
  assert.equal(db.dump('conversations')[0].iaLock, undefined);
});

test('garde-fous de la sortie : montant refusé, état inconnu ramené à « continuer »', () => {
  assert.throws(() => validateReply({ reponse: 'Comptez 900 euros.', etat: 'continuer', raison: '' }), /montant/);
  assert.throws(() => validateReply({ reponse: 'À partir de $500.', etat: 'continuer', raison: '' }), /montant/);
  assert.throws(() => validateReply({ reponse: 'x'.repeat(901), etat: 'continuer', raison: '' }), /longue/);
  assert.deepEqual(validateReply({ reponse: 'Pour 7 personnes le 12 novembre ?', etat: 'autre', raison: 'r' }), { reponse: 'Pour 7 personnes le 12 novembre ?', etat: 'continuer', raison: 'r' });
});
