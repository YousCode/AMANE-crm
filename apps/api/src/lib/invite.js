// Invitations de l'équipe : un lien personnel (7 jours, à usage unique) pour choisir son code PIN,
// envoyé par e-mail avec Brevo.
//
// Le jeton n'est stocké nulle part : `amel.<expiration>.<signature>`, signé avec AUTH_SECRET et lié à la
// version du PIN (`sv`). Dès que le code est créé ou changé, `sv` augmente et le lien ne vaut plus rien.
import { createHmac } from 'node:crypto';
import { HttpError } from './http.js';
import { now } from './clock.js';
import { TEAM, safeEqual } from './auth.js';

export const INVITE_DAYS = 7;

/** Qui peut inviter (et donc fixer l'adresse e-mail d'un compte) sans le code d'installation : CRM_ADMINS, sinon youssouf. */
export function isAdmin(userId) {
  const list = String(process.env.CRM_ADMINS || 'youssouf').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  return Boolean(userId) && list.includes(userId);
}

function secret() {
  const s = process.env.AUTH_SECRET || '';
  if (s.length < 32) throw new HttpError(503, 'config', 'Serveur mal configuré : AUTH_SECRET manquant ou trop court (32 caractères minimum).');
  return s;
}

const signature = (userId, exp, sv) => createHmac('sha256', secret()).update(`invite:${userId}.${exp}.${sv}`).digest('base64url');

export function makeInvite(userId, sv = 0, days = INVITE_DAYS) {
  const exp = Math.floor(now() / 1000) + days * 86400;
  return `${userId}.${exp}.${signature(userId, exp, sv)}`;
}

/** Lit un jeton : {userId, exp} s'il est bien formé (la signature est vérifiée par checkInvite). */
export function parseInvite(token) {
  const parts = String(token || '').trim().split('.');
  if (parts.length !== 3 || String(token).length > 200) return null;
  const [userId, expStr, sig] = parts;
  if (!TEAM[userId] || !/^\d{1,12}$/.test(expStr) || !/^[A-Za-z0-9_-]{20,}$/.test(sig)) return null;
  return { userId, exp: Number(expStr), sig };
}

/** Le jeton est-il valable pour ce membre, avec cette version de PIN, maintenant ? */
export function checkInvite(parsed, sv = 0) {
  if (!parsed) return false;
  if (parsed.exp * 1000 < now()) return false;
  return safeEqual(parsed.sig, signature(parsed.userId, parsed.exp, sv));
}

/** Adresse publique du CRM : PUBLIC_URL (https://amane.paris), sinon l'hôte de la requête. */
export function publicBase(req) {
  const pub = String(process.env.PUBLIC_URL || '').trim().replace(/\/+$/, '');
  if (/^https?:\/\/[^/]+$/i.test(pub)) return pub;
  const proto = String((req.headers['x-forwarded-proto'] || 'https')).split(',')[0].trim();
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || 'localhost').split(',')[0].trim();
  return `${proto}://${host}`;
}

export const inviteUrl = (base, token) => `${base}/crm/bienvenue#t=${encodeURIComponent(token)}`;

export function validEmail(v) {
  const e = String(v || '').trim();
  return e.length <= 200 && /^[^\s@<>"]+@[^\s@<>"]+\.[A-Za-z]{2,}$/.test(e) ? e : '';
}

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** L'e-mail d'invitation : sujet, HTML (tables, styles en ligne, lisible sur Gmail, Outlook, iPhone) et texte. */
export function inviteMail({ userId, url, base, kind = 'invite' }) {
  const nom = TEAM[userId].nom;
  const reset = kind === 'reset';
  const DUREE = reset ? '24 heures' : `${INVITE_DAYS} jours`;
  const P1 = reset
    ? 'Vous avez demandé à changer votre code personnel du CRM Amane.'
    : 'Votre espace équipe Amane est prêt : les demandes des clients, le planning, la flotte et WhatsApp, réunis au même endroit.';
  const P2 = reset
    ? 'Choisissez-en un nouveau (4 à 8 chiffres). L’ancien ne fonctionnera plus dès que le nouveau sera enregistré.'
    : 'Pour l’ouvrir, choisissez votre code personnel (4 à 8 chiffres). C’est votre mot de passe : il vous servira à chaque connexion, sur ordinateur comme sur téléphone.';
  const BTN = reset ? 'Choisir mon nouveau code' : 'Choisir mon code';
  const NOTE = reset
    ? 'Si vous n’êtes pas à l’origine de cette demande, ignorez ce message : votre code actuel reste valable.'
    : 'Vous recevez ce message parce que vous faites partie de l’équipe Amane. Si vous ne l’attendiez pas, ignorez-le : sans votre code, rien ne s’ouvre.';
  const site = base.replace(/^https?:\/\//, '');
  const lien = esc(url);
  const sceau = esc(`${base}/img/cachet-cire.png`);
  const subject = reset ? `${nom}, votre nouveau code Amane` : `${nom}, votre accès au CRM Amane`;
  const text = [
    `Bonjour ${nom},`,
    '',
    P1,
    '',
    P2,
    '',
    `${BTN} : ${url}`,
    '',
    `Ce lien est personnel et vaut ${DUREE}. Ensuite, le CRM vous attend à tout moment sur ${site}/crm : votre prénom, puis votre code.`,
    '',
    'Amane — Conciergerie privée à Paris',
    'Arrive as a Guest. Leave with a Story.',
  ].join('\n');

  const html = `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<title>${esc(subject)}</title>
</head>
<body style="margin:0;padding:0;background:#EFE7DA;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:#EFE7DA;">Choisissez votre code personnel et entrez dans l’espace équipe Amane.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#EFE7DA;">
<tr><td align="center" style="padding:32px 16px;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;background:#F6F1E8;border:1px solid #D9C9A8;">
    <tr><td align="center" style="background:#3B0C15;padding:34px 24px 30px;">
      <img src="${sceau}" width="92" height="92" alt="Amane" style="display:block;width:92px;height:92px;border:0;margin:0 auto 14px;">
      <div style="font-family:Georgia,'Times New Roman',serif;font-size:13px;letter-spacing:6px;color:#B8955C;text-transform:uppercase;">Amane</div>
      <div style="font-family:Georgia,'Times New Roman',serif;font-size:11px;letter-spacing:3px;color:#C9B48C;text-transform:uppercase;padding-top:6px;">Espace équipe</div>
    </td></tr>
    <tr><td style="height:3px;background:#B8955C;line-height:3px;font-size:0;">&nbsp;</td></tr>
    <tr><td style="padding:40px 40px 8px;font-family:Georgia,'Times New Roman',serif;color:#15110F;">
      <div style="font-size:30px;line-height:1.2;">Bonjour <em style="color:#5B1622;">${esc(nom)}</em>,</div>
    </td></tr>
    <tr><td style="padding:14px 40px 0;font-family:'Helvetica Neue',Arial,sans-serif;font-size:16px;line-height:1.65;color:#3A2E27;">
      ${esc(P1)}
    </td></tr>
    <tr><td style="padding:14px 40px 0;font-family:'Helvetica Neue',Arial,sans-serif;font-size:16px;line-height:1.65;color:#3A2E27;">
      ${esc(P2)}
    </td></tr>
    <tr><td align="center" style="padding:34px 40px 10px;">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
        <td align="center" bgcolor="#5B1622" style="background:#5B1622;border:1px solid #B8955C;">
          <a href="${lien}" target="_blank" style="display:inline-block;padding:16px 34px;font-family:'Helvetica Neue',Arial,sans-serif;font-size:13px;letter-spacing:3px;text-transform:uppercase;color:#F6F1E8;text-decoration:none;">${esc(BTN)}</a>
        </td>
      </tr></table>
    </td></tr>
    <tr><td align="center" style="padding:8px 40px 0;font-family:'Helvetica Neue',Arial,sans-serif;font-size:12px;line-height:1.6;color:#8A7A6A;">
      Ce lien est personnel et vaut ${DUREE}.
    </td></tr>
    <tr><td style="padding:34px 40px 0;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
        <td style="border-top:1px solid #D9C9A8;font-size:0;line-height:0;">&nbsp;</td>
        <td width="24" align="center" style="font-family:Georgia,serif;font-size:12px;color:#B8955C;padding:0 8px;">&#9670;</td>
        <td style="border-top:1px solid #D9C9A8;font-size:0;line-height:0;">&nbsp;</td>
      </tr></table>
    </td></tr>
    <tr><td style="padding:26px 40px 0;font-family:'Helvetica Neue',Arial,sans-serif;font-size:15px;line-height:1.65;color:#3A2E27;">
      <div style="font-family:Georgia,'Times New Roman',serif;font-size:18px;color:#15110F;padding-bottom:6px;">Ensuite, chaque jour</div>
      Ouvrez <a href="${esc(base)}/crm" style="color:#5B1622;">${esc(site)}/crm</a>, touchez votre prénom, puis tapez votre code.
    </td></tr>
    <tr><td style="padding:12px 40px 40px;font-family:'Helvetica Neue',Arial,sans-serif;font-size:15px;line-height:1.65;color:#3A2E27;">
      Sur iPhone, pour l’avoir comme une application : <em>Partager</em>, puis <em>Sur l’écran d’accueil</em>.
    </td></tr>
    <tr><td align="center" style="background:#15110F;padding:24px;font-family:Georgia,'Times New Roman',serif;font-size:13px;line-height:1.7;color:#C9B48C;">
      Amane · Conciergerie privée à Paris<br>
      <span style="font-style:italic;color:#B8955C;">Arrive as a Guest. Leave with a Story.</span>
    </td></tr>
  </table>
  <div style="max-width:560px;padding:16px 8px 0;font-family:'Helvetica Neue',Arial,sans-serif;font-size:11px;line-height:1.6;color:#8A7A6A;text-align:center;">
    ${esc(NOTE)}
  </div>
</td></tr>
</table>
</body>
</html>`;
  return { subject, html, text };
}

/**
 * Invitations demandées par l'hébergeur : INVITATIONS="amel:amel@exemple.fr,youssouf:moi@exemple.fr".
 * Chaque membre n'est invité qu'une fois (invitedAt), et jamais s'il a déjà un code : redémarrer ne renvoie rien.
 * L'adresse devient celle du compte (code oublié).
 */
export async function invitationsAuDemarrage(db, spec = process.env.INVITATIONS) {
  const base = String(process.env.PUBLIC_URL || '').trim().replace(/\/+$/, '');
  if (!/^https:\/\/[^/]+$/i.test(base)) throw new Error('PUBLIC_URL manquante pour les liens d’invitation');
  let envoyees = 0;
  let deja = 0;
  for (const part of String(spec || '').split(',')) {
    const i = part.indexOf(':');
    if (i < 1) continue;
    const userId = part.slice(0, i).trim().toLowerCase();
    const email = validEmail(part.slice(i + 1));
    if (!TEAM[userId] || !email) continue;
    const user = await db.collection('users').findOne({ _id: userId }, { projection: { sv: 1, pinHash: 1, invitedAt: 1, email: 1 } });
    if (user && (user.pinHash || (user.invitedAt && user.email === email))) { deja++; continue; }
    await sendInviteMail({ to: email, userId, url: inviteUrl(base, makeInvite(userId, (user && user.sv) || 0)), base });
    const at = new Date(now()).toISOString();
    await db.collection('users').updateOne(
      { _id: userId },
      { $set: { email, nom: TEAM[userId].nom, role: TEAM[userId].role, invitedAt: at, updatedAt: at }, $setOnInsert: { createdAt: at, sv: 0 } },
      { upsert: true },
    );
    envoyees++;
  }
  return { envoyees, deja };
}

/** Envoie l'invitation par Brevo (BREVO_API_KEY, MAIL_FROM_EMAIL ; MAIL_FROM_NAME facultatif). */
export async function sendInviteMail({ to, userId, url, base, kind = 'invite' }) {
  const { subject, html, text } = inviteMail({ userId, url, base, kind });
  await envoyerMail({ to, name: TEAM[userId].nom, subject, html, text, tag: kind === 'reset' ? 'code-oublie-crm' : 'invitation-crm' });
}

export const mailConfigure = () => Boolean(String(process.env.BREVO_API_KEY || '').trim() && String(process.env.MAIL_FROM_EMAIL || '').trim());

/** Un e-mail par Brevo. Erreur HTTP 503 si l'envoi n'est pas configuré, 502 si Brevo refuse. */
export async function envoyerMail({ to, name, subject, html, text, tag }) {
  const key = String(process.env.BREVO_API_KEY || '').trim();
  const from = String(process.env.MAIL_FROM_EMAIL || '').trim();
  if (!key || !from) throw new HttpError(503, 'mail_off', 'L’envoi d’e-mails n’est pas configuré (BREVO_API_KEY et MAIL_FROM_EMAIL).');
  let r;
  try {
    r = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': key, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        sender: { name: String(process.env.MAIL_FROM_NAME || 'Amane').trim() || 'Amane', email: from },
        to: [{ email: to, name }],
        subject,
        htmlContent: html,
        textContent: text,
        tags: [tag || 'crm'],
      }),
      signal: AbortSignal.timeout(10000),
    });
  } catch {
    throw new HttpError(502, 'mail_echec', 'Brevo ne répond pas : l’e-mail n’est pas parti.');
  }
  if (!r.ok) {
    console.warn('[invitation] Brevo HTTP', r.status);
    throw new HttpError(502, 'mail_echec', `Brevo a refusé l’envoi (HTTP ${r.status}).`);
  }
}
