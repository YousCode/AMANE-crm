import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fresh, call, H, login, cookieOf, BASE_ENV, at, BASE } from './helpers.js';
import { inviteMail } from '../src/lib/invite.js';

/** Intercepte les appels à Brevo (le reste passe par le faux fetch des tests). */
function brevo(status = 201) {
  const sent = [];
  const prev = globalThis.fetch;
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input);
    if (url === 'https://api.brevo.com/v3/smtp/email') {
      sent.push({ headers: init.headers, body: JSON.parse(init.body) });
      return new Response(JSON.stringify({ messageId: '<test@brevo>' }), { status, headers: { 'content-type': 'application/json' } });
    }
    return prev(input, init);
  };
  return sent;
}

const linkToken = (url) => decodeURIComponent(String(url).split('#t=')[1] || '');

test('invitation : code d’installation exigé, e-mail Brevo, lien personnel à usage unique, connexion', async () => {
  fresh({ BREVO_API_KEY: 'xkeysib-test', MAIL_FROM_EMAIL: 'equipe@amane.test', PUBLIC_URL: 'https://amane.paris' });
  const sent = brevo();

  const bad = await call(H.auth, { method: 'POST', url: '/api/auth/invite', body: { code: 'faux', userId: 'amel', email: 'amel@example.com' } });
  assert.equal(bad.status, 401);
  assert.equal(sent.length, 0);

  const ok = await call(H.auth, { method: 'POST', url: '/api/auth/invite', body: { code: BASE_ENV.AMANE_SETUP_CODE, userId: 'Amel', email: 'amel@example.com' } });
  assert.equal(ok.status, 200, ok.text);
  assert.equal(ok.json.sent, true);
  assert.match(ok.json.url, /^https:\/\/amane\.paris\/crm\/bienvenue#t=amel\.\d+\./);
  assert.equal(sent.length, 1);
  const mail = sent[0].body;
  assert.equal(sent[0].headers['api-key'], 'xkeysib-test');
  assert.deepEqual(mail.to, [{ email: 'amel@example.com', name: 'Amel' }]);
  assert.deepEqual(mail.sender, { name: 'Amane', email: 'equipe@amane.test' });
  assert.equal(mail.subject, 'Amel, votre accès au CRM Amane');
  assert.ok(mail.htmlContent.includes(ok.json.url.replace(/&/g, '&amp;')), 'le lien est dans le HTML');
  assert.ok(mail.textContent.includes(ok.json.url), 'le lien est dans le texte');

  const t = linkToken(ok.json.url);
  const check = await call(H.auth, { url: '/api/auth/bienvenue?t=' + encodeURIComponent(t) });
  assert.equal(check.status, 200);
  assert.deepEqual(check.json.user, { id: 'amel', nom: 'Amel', role: 'Relation client' });

  const short = await call(H.auth, { method: 'POST', url: '/api/auth/bienvenue', body: { t, pin: '12' } });
  assert.equal(short.status, 400);

  const set = await call(H.auth, { method: 'POST', url: '/api/auth/bienvenue', body: { t, pin: '4826' } });
  assert.equal(set.status, 200, set.text);
  assert.match(String(set.headers['set-cookie']), /^amane_s=amel\./);
  const me = await call(H.auth, { url: '/api/auth/me', cookie: cookieOf(set) });
  assert.equal(me.json.user.id, 'amel');

  // Le lien a servi : il ne vaut plus rien.
  const again = await call(H.auth, { method: 'POST', url: '/api/auth/bienvenue', body: { t, pin: '1111' } });
  assert.equal(again.status, 410);
  assert.equal(again.json.error, 'lien_expire');

  // Le code choisi fonctionne à la connexion.
  const log = await call(H.auth, { method: 'POST', url: '/api/auth/login', body: { userId: 'amel', pin: '4826' } });
  assert.equal(log.status, 200);
});

test('invitation : un membre connecté invite sans code ; lien expiré ou falsifié refusé ; Brevo non configuré → 503', async () => {
  fresh({ PUBLIC_URL: 'https://amane.paris', BREVO_API_KEY: undefined, MAIL_FROM_EMAIL: undefined });
  const cookie = await login('youssouf', '1234');

  const noMail = await call(H.auth, { method: 'POST', url: '/api/auth/invite', cookie, body: { userId: 'aziz', email: 'aziz@example.com' } });
  assert.equal(noMail.status, 503);
  assert.equal(noMail.json.error, 'mail_off');

  const linkOnly = await call(H.auth, { method: 'POST', url: '/api/auth/invite', cookie, body: { userId: 'aziz' } });
  assert.equal(linkOnly.status, 200);
  assert.equal(linkOnly.json.sent, false);
  const t = linkToken(linkOnly.json.url);

  const forged = t.replace(/^aziz\./, 'amel.');
  assert.equal((await call(H.auth, { url: '/api/auth/bienvenue?t=' + encodeURIComponent(forged) })).status, 410);

  at(new Date(Date.now() + 8 * 86400 * 1000).toISOString());
  assert.equal((await call(H.auth, { url: '/api/auth/bienvenue?t=' + encodeURIComponent(t) })).status, 410);
});

test('protection : seul l’administrateur invite sans code ; code oublié → e-mail à l’adresse enregistrée seulement', async () => {
  fresh({ BREVO_API_KEY: 'xkeysib-test', MAIL_FROM_EMAIL: 'equipe@amane.test', PUBLIC_URL: 'https://amane.paris' });
  const sent = brevo();

  // Un membre non administrateur ne peut pas poser une adresse sur le compte d'un autre.
  const evan = await login('evan', '2580');
  const steal = await call(H.auth, { method: 'POST', url: '/api/auth/invite', cookie: evan, body: { userId: 'amel', email: 'pirate@example.com' } });
  assert.equal(steal.status, 401);
  assert.equal(sent.length, 0);

  // Sans adresse enregistrée : même réponse, aucun e-mail.
  const none = await call(H.auth, { method: 'POST', url: '/api/auth/oubli', body: { userId: 'amel' } });
  assert.equal(none.status, 200);
  assert.equal(sent.length, 0);

  // L'administrateur invite Amel : son adresse est enregistrée.
  const admin = await login('youssouf', '1357');
  const inv = await call(H.auth, { method: 'POST', url: '/api/auth/invite', cookie: admin, body: { userId: 'amel', email: 'amel@example.com' } });
  assert.equal(inv.status, 200, inv.text);
  const t1 = linkToken(inv.json.url);
  assert.equal((await call(H.auth, { method: 'POST', url: '/api/auth/bienvenue', body: { t: t1, pin: '2468' } })).status, 200);

  // Code oublié : le lien part à l'adresse enregistrée, et seulement là.
  const r = await call(H.auth, { method: 'POST', url: '/api/auth/oubli', body: { userId: 'amel', email: 'pirate@example.com' } });
  assert.equal(r.status, 200);
  const reset = sent[sent.length - 1].body;
  assert.deepEqual(reset.to, [{ email: 'amel@example.com', name: 'Amel' }]);
  assert.equal(reset.subject, 'Amel, votre nouveau code Amane');
  const t2 = decodeURIComponent(reset.textContent.match(/#t=([^\s]+)/)[1]);
  const set = await call(H.auth, { method: 'POST', url: '/api/auth/bienvenue', body: { t: t2, pin: '9753' } });
  assert.equal(set.status, 200);
  assert.equal((await call(H.auth, { method: 'POST', url: '/api/auth/login', body: { userId: 'amel', pin: '2468' } })).status, 401);
  assert.equal((await call(H.auth, { method: 'POST', url: '/api/auth/login', body: { userId: 'amel', pin: '9753' } })).status, 200);

  // Trois demandes par heure au plus.
  await call(H.auth, { method: 'POST', url: '/api/auth/oubli', body: { userId: 'amel' } });
  await call(H.auth, { method: 'POST', url: '/api/auth/oubli', body: { userId: 'amel' } });
  assert.equal((await call(H.auth, { method: 'POST', url: '/api/auth/oubli', body: { userId: 'amel' } })).status, 429);
});

test('INVITATIONS au démarrage : une seule fois par personne, jamais à qui a déjà un code', async () => {
  const { db } = fresh({ BREVO_API_KEY: 'xkeysib-test', MAIL_FROM_EMAIL: 'equipe@amane.test', PUBLIC_URL: 'https://amane.paris' });
  const sent = brevo();
  const { invitationsAuDemarrage } = await import('../src/lib/invite.js');
  await login('aziz', '1111');
  const spec = 'amel:amel@example.com, youssouf:moi@example.com, aziz:aziz@example.com, inconnu:x@example.com, evan:pas-une-adresse';
  assert.deepEqual(await invitationsAuDemarrage(db, spec), { envoyees: 2, deja: 1 });
  assert.deepEqual(sent.map((s) => s.body.to[0].email), ['amel@example.com', 'moi@example.com']);
  assert.ok(sent[1].body.subject.startsWith('Youssouph, '));
  // Redémarrage : rien n'est renvoyé.
  assert.deepEqual(await invitationsAuDemarrage(db, spec), { envoyees: 0, deja: 3 });
  assert.equal(sent.length, 2);
  // Le lien reçu fonctionne.
  const t = decodeURIComponent(sent[0].body.textContent.match(/#t=([^\s]+)/)[1]);
  assert.equal((await call(H.auth, { method: 'POST', url: '/api/auth/bienvenue', body: { t, pin: '8642' } })).status, 200);
});

test('pages /crm/bienvenue et /crm/equipe servies, e-mail lisible', async () => {
  fresh();
  for (const p of ['/crm/bienvenue', '/crm/equipe']) {
    const r = await fetch(BASE + p);
    assert.equal(r.status, 200, p);
    assert.match(r.headers.get('content-type'), /text\/html/);
    assert.match(await r.text(), /Amane/);
  }
  // Application installable : manifeste et icônes Amane.
  const man = await fetch(BASE + '/crm/manifest.webmanifest');
  assert.equal(man.status, 200);
  const mj = await man.json();
  assert.equal(mj.short_name, 'Amane');
  assert.equal(mj.start_url, '/crm');
  for (const ic of mj.icons) {
    const r = await fetch(BASE + ic.src);
    assert.equal(r.status, 200, ic.src);
    assert.equal(r.headers.get('content-type'), 'image/png');
  }
  assert.equal((await fetch(BASE + '/crm/icons/apple-touch-icon.png')).status, 200);
  assert.equal((await fetch(BASE + '/crm/icons/..%2Fpackage.json')).status, 404);
  const m = inviteMail({ userId: 'youssouf', url: 'https://amane.paris/crm/bienvenue#t=x', base: 'https://amane.paris' });
  assert.equal(m.subject, 'Youssouph, votre accès au CRM Amane');
  assert.match(m.html, /Choisir mon code/);
  assert.match(m.html, /amane\.paris\/crm/);
});
