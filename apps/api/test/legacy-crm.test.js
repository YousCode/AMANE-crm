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

test('ancien CRM servi par Express : tâches d’équipe déplacées par glisser-déposer (souris, et appui long au doigt sur téléphone)', { skip: !chromium && 'playwright absent' }, async () => {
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
  await p.evaluate(() => { location.hash = 'taches'; });
  await p.waitForSelector('.kanban.tk');
  for (const titre of ['Relancer le carrossier', 'Préparer la Classe V', 'Réserver le Ritz']) {
    await p.click('[data-act="tq-new"]');
    await p.fill('#tkTitre', titre);
    await p.click('[data-act="tq-save"]');
    await p.waitForFunction((t) => [...document.querySelectorAll('.tcol[data-tcol="afaire"] .tcard .tk-t')].some((e) => e.textContent.includes(t)), titre, { timeout: 5000 });
  }
  const card = (t) => p.locator(".kanban.tk .tcard", { hasText: t }).first();
  // La synchronisation peut redessiner le tableau entre deux mesures : on relit la position jusqu'à l'obtenir.
  const box = async (loc) => { for (let i = 0; i < 30; i++) { const b = await loc.boundingBox().catch(() => null); if (b) return b; await p.waitForTimeout(100); } throw new Error('élément introuvable'); };
  const colOf = (t) => p.evaluate((x) => { const c = [...document.querySelectorAll('.tcard .tk-t')].find((e) => e.textContent.includes(x)); return c ? c.closest('.tcol').dataset.tcol : null; }, t);
  // Souris : on attrape la carte, on la lâche dans « En cours »
  const a = await box(card('Relancer le carrossier'));
  const enc = await box(p.locator('.tcol[data-tcol="encours"]'));
  await p.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await p.mouse.down();
  await p.mouse.move(a.x + a.width / 2 + 20, a.y + a.height / 2 + 4, { steps: 3 });
  assert.equal(await p.locator('.tk-ghost').count(), 1, 'une copie de la carte suit la souris');
  await p.mouse.move(enc.x + enc.width / 2, enc.y + 60, { steps: 8 });
  assert.equal(await p.locator('.tcol.drop[data-tcol="encours"]').count(), 1, 'la colonne survolée s’éclaire');
  await p.mouse.up();
  await p.waitForFunction(() => !document.querySelector('.tk-ghost'));
  await p.waitForFunction(() => { const c = [...document.querySelectorAll('.tcard .tk-t')].find((e) => e.textContent.includes('Relancer le carrossier')); return c && c.closest('.tcol').dataset.tcol === 'encours'; }, null, { timeout: 5000 });
  assert.equal(await p.locator('.tk-form').count(), 0, 'le dépôt n’ouvre pas la carte');
  // Échap annule un glisser en cours
  const b0 = await box(card('Préparer la Classe V'));
  await p.mouse.move(b0.x + 20, b0.y + 20);
  await p.mouse.down();
  await p.mouse.move(enc.x + enc.width / 2, enc.y + 60, { steps: 6 });
  await p.keyboard.press('Escape');
  await p.mouse.up();
  assert.equal(await colOf('Préparer la Classe V'), 'afaire', 'Échap : la carte reste à sa place');
  // Lâchée sous une colonne plus courte que les autres : la colonne visée se lit à l'horizontale
  const kb = await box(p.locator('.kanban.tk'));
  const av = await box(p.locator('.tcol[data-tcol="avalider"]'));
  assert.ok(av.y + av.height < kb.y + kb.height - 30, 'la colonne « À valider » est plus courte que le tableau');
  const c0 = await box(card('Réserver le Ritz'));
  await p.mouse.move(c0.x + 20, c0.y + 20);
  await p.mouse.down();
  await p.mouse.move(av.x + av.width / 2, kb.y + kb.height - 12, { steps: 10 });
  assert.equal(await p.locator('.tcol.drop[data-tcol="avalider"]').count(), 1, 'la colonne visée s’éclaire');
  await p.mouse.up();
  await p.waitForFunction(() => { const c = [...document.querySelectorAll('.tcard .tk-t')].find((e) => e.textContent.includes('Réserver le Ritz')); return c && c.closest('.tcol').dataset.tcol === 'avalider'; }, null, { timeout: 5000 });
  // Lâchée dans l'espace entre deux colonnes : la plus proche
  const c1 = await box(card('Réserver le Ritz'));
  const fa = await box(p.locator('.tcol[data-tcol="fait"]'));
  await p.mouse.move(c1.x + 20, c1.y + 20);
  await p.mouse.down();
  await p.mouse.move(fa.x - 3, fa.y + 40, { steps: 10 });
  await p.mouse.up();
  await p.waitForFunction(() => { const c = [...document.querySelectorAll('.tcard .tk-t')].find((e) => e.textContent.includes('Réserver le Ritz')); return c && c.closest('.tcol').dataset.tcol === 'fait'; }, null, { timeout: 5000 });
  assert.deepEqual(errs, [], 'aucune erreur JavaScript dans la page (souris)');
  await ctx.close();

  // Téléphone, vrais événements tactiles (CDP) : le navigateur gère lui-même le défilement et peut reprendre le geste
  const mctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await mctx.route('**', (rt) => { const u = new URL(rt.request().url()); if (u.origin === base) return rt.continue(); return rt.fulfill({ body: '', contentType: 'text/css' }); });
  const m = await mctx.newPage();
  m.on('pageerror', (e) => errs.push(e.message));
  await m.goto(base + '/crm');
  await m.waitForSelector('#login', { timeout: 10000 });
  await m.tap('#login [data-lgwho="amel"]');
  await m.waitForSelector('#lgPad');
  for (const k of '1234') await m.tap(`#login [data-key="${k}"]`);
  await m.tap('#login [data-key="ok"]');
  await m.waitForSelector('#login', { state: 'hidden', timeout: 10000 });
  await m.evaluate(() => { location.hash = 'taches'; });
  await m.waitForSelector('.kanban.tk .tcard');
  const cdp = await mctx.newCDPSession(m);
  const finger = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  const mcol = (t) => m.evaluate((x) => { const c = [...document.querySelectorAll('.tcard .tk-t')].find((e) => e.textContent.includes(x)); return c ? c.closest('.tcol').dataset.tcol : null; }, t);
  const mcard = async (t) => {
    await m.evaluate((x) => { [...document.querySelectorAll('.tcard')].find((e) => e.textContent.includes(x)).scrollIntoView({ block: 'center' }); }, t);
    await m.waitForTimeout(250);
    return m.evaluate((x) => { const r = [...document.querySelectorAll('.tcard')].find((e) => e.textContent.includes(x)).getBoundingClientRect(); return { x: r.x + 40, y: r.y + 20 }; }, t);
  };
  // Un glissement sans appui long fait défiler la page, sans rien déplacer
  let q = await mcard('Préparer la Classe V');
  const y0 = await m.evaluate(() => scrollY);
  await finger('touchStart', q.x, q.y);
  for (let i = 1; i <= 8; i++) { await finger('touchMove', q.x, q.y - 25 * i); await m.waitForTimeout(16); }
  await finger('touchEnd');
  await m.waitForTimeout(400);
  assert.equal(await m.locator('.tk-ghost').count(), 0, 'pas de glisser sans appui long');
  assert.ok((await m.evaluate(() => scrollY)) > y0, 'la page a défilé sous le doigt');
  assert.equal(await mcol('Préparer la Classe V'), 'afaire');
  // Une touche brève ouvre la carte
  q = await mcard('Préparer la Classe V');
  await finger('touchStart', q.x, q.y);
  await finger('touchEnd');
  await m.waitForSelector('.tk-form', { timeout: 3000 });
  await m.tap('[data-act="tq-cancel"]');
  await m.waitForFunction(() => !document.querySelector('.tk-form'));
  // Appui long, puis on glisse au bord droit : le tableau défile seul jusqu'à « Fait », où l'on lâche
  q = await mcard('Préparer la Classe V');
  await finger('touchStart', q.x, q.y);
  await m.waitForTimeout(450);
  assert.equal(await m.locator('.tk-ghost').count(), 1, 'l’appui long attrape la carte');
  for (let i = 1; i <= 8; i++) { await finger('touchMove', q.x + (372 - q.x) * i / 8, q.y + 8 * i); await m.waitForTimeout(20); }
  await m.waitForFunction(() => document.querySelector('.tcol.drop[data-tcol="fait"]'), null, { timeout: 5000, polling: 50 }).catch(() => {});
  for (let i = 0; i < 4; i++) { await finger('touchMove', 372 + (i % 2), q.y + 64); await m.waitForTimeout(20); }
  assert.equal(await m.locator('.tcol.drop[data-tcol="fait"]').count(), 1, 'le tableau a défilé jusqu’à « Fait », qui s’éclaire');
  assert.ok((await m.evaluate(() => document.querySelector('.kanban.tk').scrollLeft)) > 600);
  await finger('touchEnd');
  await m.waitForFunction(() => { const c = [...document.querySelectorAll('.tcard .tk-t')].find((e) => e.textContent.includes('Préparer la Classe V')); return c && c.closest('.tcol').dataset.tcol === 'fait'; }, null, { timeout: 5000 });
  assert.equal(await m.locator('.tk-ghost').count(), 0);
  assert.equal(await m.locator('.tk-form').count(), 0, 'le dépôt n’ouvre pas la carte');
  // Le serveur a bien reçu les déplacements
  const login = await fetch(base + '/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ userId: 'aziz', pin: '1234' }) });
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const deadline = Date.now() + 8000;
  let ts = [];
  while (Date.now() < deadline) {
    ts = (await (await fetch(base + '/api/sync', { headers: { cookie } })).json()).changes.taches || [];
    const r = ts.find((x) => x.titre === 'Relancer le carrossier'); const c = ts.find((x) => x.titre === 'Préparer la Classe V');
    const z = ts.find((x) => x.titre === 'Réserver le Ritz');
    if (r && c && z && r.colonne === 'encours' && c.colonne === 'fait' && z.colonne === 'fait') break;
    await new Promise((s) => setTimeout(s, 300));
  }
  const r = ts.find((x) => x.titre === 'Relancer le carrossier'); const c = ts.find((x) => x.titre === 'Préparer la Classe V');
  assert.equal(r && r.colonne, 'encours');
  assert.equal(c && c.colonne, 'fait');
  assert.equal(c.faitPar, 'amel', '« Fait » note qui l’a terminée');
  assert.ok(c.faitAt);
  assert.equal((ts.find((x) => x.titre === 'Réserver le Ritz') || {}).colonne, 'fait');
  assert.deepEqual(errs, [], 'aucune erreur JavaScript dans la page');
  await mctx.close();
});
