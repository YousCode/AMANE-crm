// Pages de l'équipe, hors CRM : /crm/bienvenue (choisir son code depuis l'invitation) et /crm/equipe
// (inviter un membre par e-mail). Mêmes couleurs et mêmes polices que le CRM.

const HEAD = (title) => `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="robots" content="noindex,nofollow">
<meta name="theme-color" content="#3B0C15">
<title>${title}</title>
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<link rel="manifest" href="/crm/manifest.webmanifest">
<link rel="apple-touch-icon" href="/crm/icons/apple-touch-icon.png">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Bodoni+Moda:ital,opsz,wght@0,6..96,400;1,6..96,400&family=Jost:wght@300;400;500&display=swap" rel="stylesheet">
<style>
  :root { --bx:#5B1622; --bxp:#3B0C15; --or:#B8955C; --creme:#F6F1E8; --pierre:#EFE7DA; --encre:#15110F; --gris:#8A7A6A; --filet:#D9C9A8; }
  * { box-sizing:border-box; }
  html,body { margin:0; min-height:100%; }
  body { min-height:100vh; min-height:100svh; display:grid; place-items:center; padding:32px 16px;
    background:radial-gradient(120% 80% at 50% 0%, var(--creme) 0%, var(--pierre) 70%); color:var(--encre);
    font:400 16px/1.6 Jost, system-ui, sans-serif; }
  .carte { width:100%; max-width:440px; background:var(--creme); border:1px solid var(--filet); padding:40px 32px 32px; text-align:center;
    box-shadow:0 30px 60px -40px rgba(59,12,21,.45); position:relative; }
  .carte::before { content:""; position:absolute; inset:7px; border:1px solid rgba(184,149,92,.35); pointer-events:none; }
  .arche { width:44px; height:58px; margin:0 auto 10px; display:block; }
  .k { font-size:11px; letter-spacing:.32em; text-transform:uppercase; color:var(--or); margin:0 0 22px; }
  h1 { font:400 34px/1.15 'Bodoni Moda', Georgia, serif; margin:0 0 10px; }
  h1 em { color:var(--bx); }
  p.lead { color:#3A2E27; margin:0 0 26px; }
  label { display:block; text-align:left; font-size:12px; letter-spacing:.18em; text-transform:uppercase; color:var(--gris); margin:18px 0 6px; }
  input { width:100%; font:400 18px Jost, system-ui, sans-serif; padding:13px 14px; border:1px solid var(--filet); background:#fff; color:var(--encre); border-radius:0; }
  input.pin { font-size:26px; letter-spacing:.5em; text-align:center; }
  input:focus { outline:2px solid var(--or); outline-offset:1px; }
  button { margin-top:26px; width:100%; padding:16px; border:1px solid var(--or); background:var(--bx); color:var(--creme);
    font:500 13px Jost, system-ui, sans-serif; letter-spacing:.24em; text-transform:uppercase; cursor:pointer; }
  button[disabled] { opacity:.55; cursor:default; }
  .msg { min-height:24px; margin:16px 0 0; font-size:14px; }
  .msg.err { color:#9B1C2C; } .msg.ok { color:#2F6B3F; }
  .bas { margin-top:22px; font-size:13px; color:var(--gris); }
  .bas a { color:var(--bx); }
  .membre { display:grid; grid-template-columns:1fr; gap:6px; text-align:left; padding:16px 0; border-top:1px solid var(--filet); }
  .membre b { font:400 20px 'Bodoni Moda', Georgia, serif; } .membre small { color:var(--gris); }
  .membre button { margin-top:6px; padding:12px; }
  @media (max-width:420px) { .carte { padding:32px 20px 24px; } h1 { font-size:29px; } }
</style>
</head>
<body>`;

const ARCHE = `<svg class="arche" viewBox="0 0 44 58" aria-hidden="true"><path d="M3 57V22a19 19 0 0 1 38 0v35" fill="none" stroke="#15110F" stroke-width="1.4"/><path d="M8 57V23a14 14 0 0 1 28 0v34" fill="none" stroke="#B8955C" stroke-width="1"/><path d="M22 2l3 3-3 3-3-3z" fill="#B8955C"/><text x="22" y="46" text-anchor="middle" font-family="Georgia,serif" font-size="20" fill="#15110F">A</text><path d="M1 57h42" stroke="#15110F" stroke-width="1.4"/></svg>`;

const API = `
  async function api(method, url, body) {
    const r = await fetch(url, { method, credentials: 'same-origin', cache: 'no-store',
      headers: body ? { 'content-type': 'application/json', accept: 'application/json' } : { accept: 'application/json' },
      body: body ? JSON.stringify(body) : undefined });
    let j = null; try { j = await r.json(); } catch (e) {}
    if (!r.ok) throw new Error((j && j.message) || 'Une erreur est survenue. Réessayez.');
    return j || {};
  }`;

export function bienvenueHtml() {
  return `${HEAD('Amane · Bienvenue')}
<main class="carte">
  ${ARCHE}
  <p class="k">Amane · Espace équipe</p>
  <h1 id="titre">Bienvenue</h1>
  <p class="lead" id="lead">Un instant…</p>
  <form id="f" hidden autocomplete="off">
    <label for="p1">Votre code personnel</label>
    <input class="pin" id="p1" type="password" inputmode="numeric" pattern="[0-9]*" minlength="4" maxlength="8" autocomplete="new-password" required>
    <label for="p2">Une seconde fois</label>
    <input class="pin" id="p2" type="password" inputmode="numeric" pattern="[0-9]*" minlength="4" maxlength="8" autocomplete="new-password" required>
    <button id="go" type="submit">Entrer dans le CRM</button>
  </form>
  <p class="msg" id="msg" role="status"></p>
  <p class="bas">Ensuite : <a href="/crm">amane.paris/crm</a>, votre prénom, votre code.</p>
</main>
<script>
(function () {${API}
  const t = new URLSearchParams(location.hash.slice(1)).get('t') || new URLSearchParams(location.search).get('t') || '';
  history.replaceState(null, '', location.pathname);
  const $ = (id) => document.getElementById(id);
  const msg = (text, kind) => { $('msg').textContent = text || ''; $('msg').className = 'msg ' + (kind || ''); };
  api('GET', '/api/auth/bienvenue?t=' + encodeURIComponent(t)).then((r) => {
    $('titre').innerHTML = 'Bonjour <em>' + r.user.nom + '</em>.';
    $('lead').textContent = 'Choisissez votre code personnel : 4 à 8 chiffres. C’est votre mot de passe, à chaque connexion.';
    $('f').hidden = false; $('p1').focus();
  }).catch((e) => { $('titre').textContent = 'Lien expiré'; $('lead').textContent = e.message; });
  $('f').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const a = $('p1').value.trim(), b = $('p2').value.trim();
    if (!/^\\d{4,8}$/.test(a)) return msg('Le code doit comporter de 4 à 8 chiffres.', 'err');
    if (a !== b) return msg('Les deux codes ne sont pas identiques.', 'err');
    $('go').disabled = true; msg('');
    try {
      await api('POST', '/api/auth/bienvenue', { t, pin: a });
      msg('Votre code est enregistré. Bienvenue chez Amane.', 'ok');
      setTimeout(() => location.replace('/crm'), 900);
    } catch (e) { $('go').disabled = false; msg(e.message, 'err'); }
  });
})();
</script>
</body>
</html>`;
}

export function equipeHtml() {
  const membres = [['amel', 'Amel', 'Relation client'], ['youssouf', 'Youssouph', 'Tech & flotte'], ['aziz', 'Aziz', 'Contrats & conformité'], ['evan', 'Evan', 'Organisation & tâches']];
  return `${HEAD('Amane · Inviter l’équipe')}
<main class="carte">
  ${ARCHE}
  <p class="k">Amane · Espace équipe</p>
  <h1>Inviter <em>l’équipe</em></h1>
  <p class="lead">Chacun reçoit un e-mail avec un lien personnel, valable 7 jours, pour choisir son code.</p>
  <form id="f" autocomplete="off" novalidate>
    <div id="cle">
      <label for="code">Code d’installation</label>
      <input id="code" type="password" autocomplete="off">
    </div>
    ${membres.map(([id, nom, role]) => `<div class="membre">
      <b>${nom}</b><small>${role}</small>
      <input id="e-${id}" type="email" placeholder="adresse e-mail" autocomplete="off" aria-label="E-mail de ${nom}">
      <button type="button" data-u="${id}">Envoyer l’invitation</button>
    </div>`).join('')}
  </form>
  <p class="msg" id="msg" role="status"></p>
  <p class="bas"><a href="/crm">Retour au CRM</a></p>
</main>
<script>
(function () {${API}
  const $ = (id) => document.getElementById(id);
  const msg = (text, kind) => { $('msg').textContent = text || ''; $('msg').className = 'msg ' + (kind || ''); };
  api('GET', '/api/auth/me').then((r) => { if (r.user && r.user.id === 'youssouf') $('cle').hidden = true; }).catch(() => {});
  document.querySelectorAll('button[data-u]').forEach((b) => b.addEventListener('click', async () => {
    const u = b.dataset.u, email = $('e-' + u).value.trim();
    if (!email) return msg('Indiquez l’adresse e-mail.', 'err');
    b.disabled = true; msg('Envoi…');
    try {
      await api('POST', '/api/auth/invite', { userId: u, email, code: $('code').value });
      msg('Invitation envoyée à ' + email + '.', 'ok'); b.textContent = 'Invitation envoyée';
    } catch (e) { b.disabled = false; msg(e.message, 'err'); }
  }));
})();
</script>
</body>
</html>`;
}
