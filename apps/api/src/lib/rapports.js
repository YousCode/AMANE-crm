// Compte rendu du jour : chaque membre concerné écrit avant 17 h ce qu'il a fait (collection « rapports »,
// identifiant « evan-2026-12-01 »). Rappel par e-mail à 16 h 45 les jours travaillés s'il n'est pas envoyé,
// puis bilan à 18 h pour le responsable (RAPPORTS_POUR, Youssouph par défaut).
// RAPPORTS="evan:1-2-3" : prénom et jours travaillés (1 = lundi … 7 = dimanche). Evan, en alternance : lundi, mardi, mercredi.
import { TEAM } from './auth.js';
import { now, nowIso } from './clock.js';
import { parisDay } from './paris.js';
import { envoyerMail, mailConfigure } from './invite.js';

const JOURS = ['', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** « evan-2026-12-01 » est-il le compte rendu de `userId` ? */
export function rapportDe(userId, id) {
  const p = String(userId || '') + '-';
  return Boolean(userId) && String(id).startsWith(p) && DAY_RE.test(String(id).slice(p.length));
}

/** { evan: [1, 2, 3] } d'après RAPPORTS. */
export function joursRapport(spec = process.env.RAPPORTS ?? 'evan:1-2-3') {
  const out = {};
  for (const part of String(spec || '').split(',')) {
    const [u, j] = part.split(':').map((s) => String(s || '').trim().toLowerCase());
    if (!TEAM[u]) continue;
    const jours = [...new Set(String(j || '').split(/[-\s/]+/).map(Number).filter((n) => n >= 1 && n <= 7))].sort();
    if (jours.length) out[u] = jours;
  }
  return out;
}

/** Jour de la semaine (1 = lundi … 7 = dimanche) d'une date « AAAA-MM-JJ ». */
export function isoDow(day) {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay() || 7;
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const para = (s) => esc(s).replace(/\n/g, '<br>');
const base = () => String(process.env.PUBLIC_URL || '').trim().replace(/\/+$/, '');

/** E-mail court aux couleurs d'Amane (bandeau bordeaux, filet or, bouton). */
function carte({ titre, intro, blocs = [], bouton, lien }) {
  const b = base();
  const corps = blocs.map(([t, v]) => `<tr><td style="padding:18px 36px 0;font-family:'Helvetica Neue',Arial,sans-serif;font-size:15px;line-height:1.6;color:#3A2E27;">
      <div style="font-family:Georgia,'Times New Roman',serif;font-size:17px;color:#15110F;padding-bottom:4px;">${esc(t)}</div>${v}</td></tr>`).join('');
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(titre)}</title></head>
<body style="margin:0;padding:0;background:#EFE7DA;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#EFE7DA;"><tr><td align="center" style="padding:28px 14px;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;background:#F6F1E8;border:1px solid #D9C9A8;">
    <tr><td align="center" style="background:#3B0C15;padding:26px 24px 22px;">
      <img src="${esc(b)}/img/cachet-cire.png" width="64" height="64" alt="Amane" style="display:block;width:64px;height:64px;border:0;margin:0 auto 10px;">
      <div style="font-family:Georgia,'Times New Roman',serif;font-size:12px;letter-spacing:6px;color:#B8955C;text-transform:uppercase;">Amane · Espace équipe</div></td></tr>
    <tr><td style="height:3px;background:#B8955C;line-height:3px;font-size:0;">&nbsp;</td></tr>
    <tr><td style="padding:32px 36px 0;font-family:Georgia,'Times New Roman',serif;font-size:26px;line-height:1.25;color:#15110F;">${esc(titre)}</td></tr>
    <tr><td style="padding:12px 36px 0;font-family:'Helvetica Neue',Arial,sans-serif;font-size:15px;line-height:1.65;color:#3A2E27;">${intro}</td></tr>
    ${corps}
    <tr><td align="center" style="padding:30px 36px 34px;"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
      <td align="center" bgcolor="#5B1622" style="background:#5B1622;border:1px solid #B8955C;"><a href="${esc(lien)}" target="_blank" style="display:inline-block;padding:14px 30px;font-family:'Helvetica Neue',Arial,sans-serif;font-size:12px;letter-spacing:3px;text-transform:uppercase;color:#F6F1E8;text-decoration:none;">${esc(bouton)}</a></td>
    </tr></table></td></tr>
    <tr><td align="center" style="background:#15110F;padding:18px;font-family:Georgia,'Times New Roman',serif;font-size:12px;color:#C9B48C;">Amane · Conciergerie privée à Paris</td></tr>
  </table></td></tr></table></body></html>`;
}

async function emailDe(db, userId) {
  const u = await db.collection('users').findOne({ _id: userId }, { projection: { email: 1 } });
  return (u && u.email) || '';
}

/** Une seule fois par clé (meta), même si deux instances tournent. false si déjà fait. */
async function uneFois(db, key) {
  try { await db.collection('meta').insertOne({ _id: key, at: nowIso() }); return true; } catch (e) { if (e && e.code === 11000) return false; throw e; }
}

const envoye = (r) => Boolean(r && !r._deleted && r.envoyeAt && String(r.fait || '').trim());

/** 16 h 45 : rappel à chaque membre dont c'est un jour travaillé et qui n'a pas encore envoyé son compte rendu. */
export async function rappelRapports(db, nowMs = now()) {
  const out = { envoyes: [], ignores: [] };
  if (!mailConfigure() || !base()) return { ...out, ignores: ['mail_off'] };
  const day = parisDay(nowMs);
  const dow = isoDow(day);
  for (const [u, jours] of Object.entries(joursRapport())) {
    if (!jours.includes(dow)) continue;
    if (envoye(await db.collection('rapports').findOne({ _id: `${u}-${day}` }))) { out.ignores.push(u + ':deja'); continue; }
    const to = await emailDe(db, u);
    if (!to) { out.ignores.push(u + ':sans_email'); continue; }
    if (!(await uneFois(db, `rappel-rapport:${u}:${day}`))) { out.ignores.push(u + ':deja_rappele'); continue; }
    const nom = TEAM[u].nom;
    const lien = `${base()}/crm#taches`;
    const titre = `${nom}, ton compte rendu de 17 h`;
    const intro = `C’est ${JOURS[dow]} : avant de partir, note dans le CRM tout ce que tu as fait aujourd’hui, les tâches terminées, ce qui bloque et ce que tu prévois pour ta prochaine journée.`;
    const html = carte({ titre, intro, bouton: 'Écrire mon compte rendu', lien });
    const text = `${titre}\n\n${intro.replace(/&rsquo;|’/g, '’')}\n\nÉcrire mon compte rendu : ${lien}\n\nAmane — Espace équipe`;
    try { await envoyerMail({ to, name: nom, subject: titre, html, text, tag: 'rappel-compte-rendu' }); out.envoyes.push(u); } catch (e) {
      out.ignores.push(u + ':' + (e && e.code));
      await db.collection('meta').deleteOne({ _id: `rappel-rapport:${u}:${day}` }).catch(() => {});
    }
  }
  return out;
}

/** 18 h : bilan du jour au responsable, avec chaque compte rendu attendu (ou son absence). */
export async function bilanRapports(db, nowMs = now()) {
  const out = { envoye: false, raison: '' };
  if (!mailConfigure() || !base()) return { ...out, raison: 'mail_off' };
  const pour = String(process.env.RAPPORTS_POUR || 'youssouf').trim().toLowerCase();
  if (!TEAM[pour]) return { ...out, raison: 'destinataire_inconnu' };
  const day = parisDay(nowMs);
  const dow = isoDow(day);
  const attendus = Object.entries(joursRapport()).filter(([u, j]) => j.includes(dow) && u !== pour).map(([u]) => u);
  if (!attendus.length) return { ...out, raison: 'aucun_attendu' };
  const to = await emailDe(db, pour);
  if (!to) return { ...out, raison: 'sans_email' };
  if (!(await uneFois(db, `bilan-rapports:${day}`))) return { ...out, raison: 'deja_envoye' };
  const [y, m, d] = day.split('-');
  const date = `${JOURS[dow]} ${+d}/${m}/${y}`;
  const blocs = [];
  const lignes = [];
  let manquants = 0;
  for (const u of attendus) {
    const r = await db.collection('rapports').findOne({ _id: `${u}-${day}` });
    const nom = TEAM[u].nom;
    if (!envoye(r)) {
      manquants++;
      blocs.push([nom, '<span style="color:#9B2C2C;">Pas de compte rendu aujourd’hui.</span>']);
      lignes.push(`${nom} : pas de compte rendu aujourd’hui.`);
      continue;
    }
    const heure = r.envoyeAt ? new Date(r.envoyeAt).toLocaleTimeString('fr-FR', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit' }) : '';
    const termine = Array.isArray(r.termine) ? r.termine.filter(Boolean).map(String) : [];
    let v = `<div style="color:#8A7A6A;font-size:12px;padding-bottom:6px;">Envoyé à ${esc(heure)}</div>${para(r.fait)}`;
    if (termine.length) v += `<div style="padding-top:10px;"><b>Tâches terminées</b><br>${termine.map((t) => '— ' + esc(t)).join('<br>')}</div>`;
    if (String(r.bloquant || '').trim()) v += `<div style="padding-top:10px;"><b>Bloquant</b><br>${para(r.bloquant)}</div>`;
    if (String(r.demain || '').trim()) v += `<div style="padding-top:10px;"><b>Prochaine journée</b><br>${para(r.demain)}</div>`;
    blocs.push([nom, v]);
    lignes.push(`${nom} (${heure}) :\n${r.fait}${termine.length ? '\nTerminé : ' + termine.join(' ; ') : ''}${r.bloquant ? '\nBloquant : ' + r.bloquant : ''}${r.demain ? '\nProchaine journée : ' + r.demain : ''}`);
  }
  const titre = manquants ? `Comptes rendus du ${date} : ${manquants} manquant${manquants > 1 ? 's' : ''}` : `Comptes rendus du ${date}`;
  const lien = `${base()}/crm#taches`;
  const html = carte({ titre, intro: 'Ce que l’équipe a fait aujourd’hui, tel qu’écrit dans le CRM.', blocs, bouton: 'Ouvrir le tableau', lien });
  const text = `${titre}\n\n${lignes.join('\n\n')}\n\nOuvrir le tableau : ${lien}`;
  try {
    await envoyerMail({ to, name: TEAM[pour].nom, subject: titre, html, text, tag: 'bilan-comptes-rendus' });
  } catch (e) {
    await db.collection('meta').deleteOne({ _id: `bilan-rapports:${day}` }).catch(() => {});
    throw e;
  }
  return { ...out, envoye: true, manquants };
}
