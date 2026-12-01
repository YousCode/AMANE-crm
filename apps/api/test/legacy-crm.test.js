// Le CRM historique (crm/index.html) fonctionne tel quel contre le serveur Express : connexion par PIN,
// création d'un client et d'une demande depuis l'interface, visibles dans /api/sync.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createApp } from '../src/app.js';

const require = createRequire(import.meta.url);
let chromium = null;
try { ({ chromium } = require('playwright')); } catch { chromium = null; }

let api; let base; let browser;
before(async () => {
  for (const k of ['WHATSAPP_TOKEN', 'ANTHROPIC_API_KEY', 'TEAM_ALERT_NUMBERS', 'MONGODB_URI', 'AUTH_SECRET', 'AMANE_SETUP_CODE']) delete process.env[k];
  api = await createApp({ fake: true, devPins: 'amel:1234,aziz:1234' });
  const port = await api.listen(0, '127.0.0.1');
  base = `http://127.0.0.1:${port}`;
  if (chromium) browser = await chromium.launch();
});
after(async () => { if (browser) await browser.close(); await api.close(); });

test('ancien CRM servi par Express : connexion PIN, client + demande créés depuis l’interface, présents dans /api/sync', { skip: !chromium && 'playwright absent' }, async () => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  await ctx.route('**', (r) => {
    const u = new URL(r.request().url());
    if (u.hostname.includes('fonts.g')) return r.fulfill({ body: '', contentType: 'text/css' });
    if (u.origin === base) return r.continue();
    return r.abort();
  });
  const errs = [];
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(base + '/crm');
  await p.waitForSelector('#login', { timeout: 10000 });
  assert.equal((await p.$$('#login .tile')).length, 4, 'quatre tuiles : Amel, Youssouph, Aziz, Evan');
  await p.click('#login [data-lgwho="amel"]');
  await p.waitForSelector('#lgPad');
  for (const k of '1234') await p.click(`#login [data-key="${k}"]`);
  await p.click('#login [data-key="ok"]');
  await p.waitForSelector('#login', { state: 'hidden', timeout: 10000 });
  assert.equal(await p.evaluate(() => localStorage.getItem('amane.me')), 'amel');
  await p.waitForFunction(() => ((document.querySelector('#live') || {}).textContent || '').includes('Synchronisé'), null, { timeout: 10000 });
  // Nouvelle demande + nouveau client depuis la fiche
  await p.evaluate(() => { location.hash = 'demandes'; });
  await p.waitForTimeout(500);
  await p.click('#newBtn');
  await p.waitForSelector('#f_titre');
  await p.fill('#f_titre', 'G 63 — dîner au Ritz');
  await p.selectOption('#f_clientId', '__new');
  await p.waitForSelector('#f_nom');
  await p.fill('#f_nom', 'M. Test Dupont');
  await p.fill('#f_tel', '+33 6 11 22 33 44');
  await p.click('[data-act="save"]');
  await p.waitForTimeout(600);
  await p.waitForSelector('#f_titre');
  await p.click('[data-act="save"]');
  await p.waitForTimeout(800);
  // Côté serveur
  const login = await fetch(base + '/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ userId: 'aziz', pin: '1234' }) });
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const deadline = Date.now() + 8000;
  let s;
  while (Date.now() < deadline) {
    s = await (await fetch(base + '/api/sync', { headers: { cookie } })).json();
    if (s.changes.missions.some((m) => m.titre === 'G 63 — dîner au Ritz') && s.changes.clients.some((c) => c.nom === 'M. Test Dupont')) break;
    await new Promise((r) => setTimeout(r, 300));
  }
  const client = s.changes.clients.find((c) => c.nom === 'M. Test Dupont');
  const mission = s.changes.missions.find((m) => m.titre === 'G 63 — dîner au Ritz');
  assert.ok(client, 'client créé via le CRM : ' + JSON.stringify(s.changes.clients.map((c) => c.nom)));
  assert.equal(client.telNorm, '33611223344');
  assert.equal(client.updatedBy, 'amel');
  assert.ok(mission, 'demande créée via le CRM');
  assert.equal(mission.clientId, client.id);
  assert.equal(mission.statut, 'nouvelle');
  const act = await (await fetch(base + '/api/activity?docId=' + mission.id, { headers: { cookie } })).json();
  assert.equal(act.items.at(-1).resume, 'Création : G 63 — dîner au Ritz');
  // Une écriture d'Aziz arrive dans l'ancien CRM par la synchro (4 s)
  await fetch(base + '/api/doc/missions/mx', { method: 'PUT', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify({ titre: 'Rolls-Royce — mariage samedi', clientId: client.id, statut: 'nouvelle', service: 'chauffeur', debut: '2030-06-01T14:00', responsable: 'aziz' }) });
  await p.click('[data-act="close"]').catch(() => {});
  await p.waitForFunction(() => document.querySelector('#view').textContent.includes('Rolls-Royce — mariage samedi'), null, { timeout: 8000 });
  assert.deepEqual(errs, [], 'aucune erreur JavaScript dans la page');
  await ctx.close();
});

test('ancien CRM servi par Express : devis premium (exemple repris, sections, échéancier) accepté par le serveur', { skip: !chromium && 'playwright absent' }, async () => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  await ctx.route('**', (r) => {
    const u = new URL(r.request().url());
    if (u.hostname.includes('fonts.g')) return r.fulfill({ body: '', contentType: 'text/css' });
    if (u.origin === base) return r.continue();
    return r.abort();
  });
  const errs = [];
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(base + '/crm');
  await p.waitForSelector('#login', { timeout: 10000 });
  await p.click('#login [data-lgwho="amel"]');
  await p.waitForSelector('#lgPad');
  for (const k of '1234') await p.click(`#login [data-key="${k}"]`);
  await p.click('#login [data-key="ok"]');
  await p.waitForSelector('#login', { state: 'hidden', timeout: 10000 });
  await p.waitForFunction(() => ((document.querySelector('#live') || {}).textContent || '').includes('Synchronisé'), null, { timeout: 10000 });
  // Bandeau « Exemple » pour Amel, PDF servi par le back-office (/app)
  await p.evaluate(() => { location.hash = 'salon'; });
  await p.waitForSelector('[data-testid="exemple-banner"]', { timeout: 5000 });
  assert.equal(await p.getAttribute('[data-testid="exemple-pdf"]', 'href'), '/app/exemples/devis-exemple-D-2026-0003.pdf');
  // Demande, puis devis repris de l'exemple
  await p.click('#newBtn');
  await p.waitForSelector('#f_titre');
  await p.fill('#f_titre', 'Site premium — devis repris');
  await p.click('[data-tab="devis"]');
  await p.click('[data-testid="dv-rep-btn"]');
  await p.click('[data-testid="rep-__exemple"]');
  await p.fill('#f_devis_objet', 'Création d’un site internet premium & d’un CRM sur mesure');
  await p.click('[data-act="save"]');
  await p.waitForFunction(() => /D-\d{4}-\d{4}/.test((document.getElementById('dvNum') || {}).textContent || ''), null, { timeout: 8000 });
  const login = await fetch(base + '/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ userId: 'aziz', pin: '1234' }) });
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const deadline = Date.now() + 8000;
  let m;
  while (Date.now() < deadline) {
    const s = await (await fetch(base + '/api/sync', { headers: { cookie } })).json();
    m = s.changes.missions.find((x) => x.titre === 'Site premium — devis repris' && x.devis && x.devis.numero);
    if (m) break;
    await new Promise((r) => setTimeout(r, 300));
  }
  assert.ok(m, 'devis enregistré sur le serveur');
  assert.match(m.devis.numero, /^D-\d{4}-\d{4}$/);
  assert.equal(m.devis.lignes.filter((l) => l.type === 'section').length, 4);
  assert.equal(m.devis.lignes.filter((l) => l.note).length, 18);
  assert.deepEqual(m.devis.echeancier.map((e) => e.pct), [30, 40, 30]);
  assert.equal(m.montant, 16500);
  assert.equal(m.devis.objet, 'Création d’un site internet premium & d’un CRM sur mesure');
  // Le document téléchargé est le gabarit partagé (pages A4, sections, échéancier)
  const doc = await p.evaluate(() => { const b = document.querySelector('[data-act="dv-apercu"]'); b.click(); return (document.getElementById('dvPrevF') || {}).srcdoc || ''; });
  assert.ok(doc.includes('<tr class="sec" data-s="D">') && doc.includes('Échéancier de paiement'), 'aperçu au gabarit partagé');
  assert.deepEqual(errs, [], 'aucune erreur JavaScript dans la page');
  await ctx.close();
});
