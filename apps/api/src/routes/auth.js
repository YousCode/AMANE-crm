// /api/auth/setup | login | logout | me (aussi /api/auth?action=…)
import { Router, wrap, sendJson, HttpError, getDb, requireSession, requireOrigin, query, methodNotAllowed } from './_common.js';
import { readJson, clientIp } from '../lib/http.js';
import {
  TEAM, normUserId, publicUser, hashPin, verifyPin, validPin, safeEqual,
  makeSessionValue, sessionCookie, clearCookie, rateCount, rateHit, rateReset, tooMany,
} from '../lib/auth.js';
import { nowIso } from '../lib/clock.js';
import { getSession } from '../lib/auth.js';
import { makeInvite, parseInvite, checkInvite, publicBase, inviteUrl, validEmail, sendInviteMail, isAdmin } from '../lib/invite.js';

const FAIL_WINDOW = 15 * 60 * 1000;
const MAX_FAILS = 5;

export const router = Router();

const dispatch = wrap(async (req, res) => {
  const action = req.params.action || query(req).action || '';
  switch (action) {
    case 'setup': return setup(req, res);
    case 'login': return login(req, res);
    case 'logout': return logout(req, res);
    case 'me': return me(req, res);
    case 'invite': return invite(req, res);
    case 'bienvenue': return bienvenue(req, res);
    case 'oubli': return oubli(req, res);
    default: throw new HttpError(404, 'introuvable', 'Route inconnue.');
  }
});
router.all('/api/auth', dispatch);
router.all('/api/auth/:action', dispatch);

async function setup(req, res) {
  if (req.method !== 'POST') throw methodNotAllowed(['POST']);
  requireOrigin(req);
  const expected = process.env.AMANE_SETUP_CODE || '';
  if (!expected) throw new HttpError(503, 'config', 'Code d’installation non configuré (AMANE_SETUP_CODE).');
  const body = await readJson(req, 4 * 1024);
  const db = await getDb();
  const ipKey = 'setup:ip:' + clientIp(req);
  if (await rateCount(db, ipKey) >= MAX_FAILS) throw tooMany();
  if (!safeEqual(String(body.code ?? ''), expected)) {
    await rateHit(db, ipKey, FAIL_WINDOW);
    throw new HttpError(401, 'bad_code', 'Code d’installation incorrect.');
  }
  const userId = normUserId(body.userId);
  if (!TEAM[userId]) throw new HttpError(400, 'utilisateur_inconnu', 'Prénom inconnu (amel, youssouf, aziz ou evan).');
  const pin = String(body.pin ?? '');
  if (!validPin(pin)) throw new HttpError(400, 'pin_invalide', 'Le code PIN doit comporter de 4 à 8 chiffres.');
  const pinHash = await hashPin(pin);
  const at = nowIso();
  await db.collection('users').updateOne(
    { _id: userId },
    { $set: { pinHash, nom: TEAM[userId].nom, role: TEAM[userId].role, pinAt: at, updatedAt: at }, $inc: { sv: 1 }, $setOnInsert: { createdAt: at } },
    { upsert: true },
  );
  await rateReset(db, 'login:u:' + userId);
  sendJson(res, 200, { ok: true });
}

async function login(req, res) {
  if (req.method !== 'POST') throw methodNotAllowed(['POST']);
  requireOrigin(req);
  const body = await readJson(req, 4 * 1024);
  const db = await getDb();
  const userId = normUserId(body.userId);
  const pin = String(body.pin ?? '');
  const ipKey = 'login:ip:' + clientIp(req);
  const userKey = 'login:u:' + (TEAM[userId] ? userId : 'inconnu');
  const [ipFails, userFails] = await Promise.all([rateCount(db, ipKey), rateCount(db, userKey)]);
  if (ipFails >= MAX_FAILS || userFails >= MAX_FAILS) throw tooMany();
  const fail = async () => {
    await Promise.all([rateHit(db, ipKey, FAIL_WINDOW), rateHit(db, userKey, FAIL_WINDOW)]);
    throw new HttpError(401, 'bad_pin', 'Prénom ou code PIN incorrect.');
  };
  if (!TEAM[userId] || !validPin(pin)) return fail();
  const user = await db.collection('users').findOne({ _id: userId });
  if (!user || !user.pinHash) throw new HttpError(409, 'no_pin', 'Aucun code PIN n’a encore été créé pour ce prénom.');
  if (!(await verifyPin(pin, user.pinHash))) return fail();
  await rateReset(db, userKey);
  sendJson(res, 200, { user: publicUser(userId) }, { 'Set-Cookie': sessionCookie(req, makeSessionValue(userId, user.sv || 0)) });
}

async function logout(req, res) {
  if (req.method !== 'POST') throw methodNotAllowed(['POST']);
  requireOrigin(req);
  const db = await getDb();
  await requireSession(req, db);
  sendJson(res, 200, { ok: true }, { 'Set-Cookie': clearCookie(req) });
}

/** Enregistre le PIN d'un membre (nouvelle version `sv` : anciennes sessions et invitations caduques). */
async function storePin(db, userId, pin) {
  const pinHash = await hashPin(pin);
  const at = nowIso();
  await db.collection('users').updateOne(
    { _id: userId },
    { $set: { pinHash, nom: TEAM[userId].nom, role: TEAM[userId].role, pinAt: at, updatedAt: at }, $inc: { sv: 1 }, $setOnInsert: { createdAt: at } },
    { upsert: true },
  );
  await rateReset(db, 'login:u:' + userId);
  const user = await db.collection('users').findOne({ _id: userId }, { projection: { sv: 1 } });
  return (user && user.sv) || 0;
}

/**
 * POST /api/auth/invite {userId, email, code?} → {ok, sent, url}
 * Un membre connecté, ou le code d'installation, invite un membre : lien personnel (7 jours, usage unique)
 * envoyé par e-mail avec Brevo. Sans e-mail, seul le lien est renvoyé.
 */
async function invite(req, res) {
  if (req.method !== 'POST') throw methodNotAllowed(['POST']);
  requireOrigin(req);
  const body = await readJson(req, 4 * 1024);
  const db = await getDb();
  // Seul un administrateur connecté (Youssouph) invite sans code : sinon un membre pourrait
  // poser sa propre adresse sur le compte d'un autre et le reprendre par « code oublié ».
  const by = await getSession(req, db);
  if (!by || !isAdmin(by.id)) {
    const expected = process.env.AMANE_SETUP_CODE || '';
    if (!expected) throw new HttpError(503, 'config', 'Code d’installation non configuré (AMANE_SETUP_CODE).');
    const ipKey = 'setup:ip:' + clientIp(req);
    if (await rateCount(db, ipKey) >= MAX_FAILS) throw tooMany();
    if (!safeEqual(String(body.code ?? ''), expected)) {
      await rateHit(db, ipKey, FAIL_WINDOW);
      throw new HttpError(401, 'bad_code', 'Code d’installation incorrect.');
    }
  }
  const userId = normUserId(body.userId);
  if (!TEAM[userId]) throw new HttpError(400, 'utilisateur_inconnu', 'Prénom inconnu (amel, youssouf, aziz ou evan).');
  const email = body.email ? validEmail(body.email) : '';
  if (body.email && !email) throw new HttpError(400, 'email_invalide', 'Adresse e-mail invalide.');
  const user = await db.collection('users').findOne({ _id: userId }, { projection: { sv: 1 } });
  const base = publicBase(req);
  const url = inviteUrl(base, makeInvite(userId, (user && user.sv) || 0));
  if (email) {
    await sendInviteMail({ to: email, userId, url, base });
    // L'e-mail du compte, pour les invitations suivantes (code oublié).
    const at = nowIso();
    await db.collection('users').updateOne(
      { _id: userId },
      { $set: { email, nom: TEAM[userId].nom, role: TEAM[userId].role, invitedAt: at, updatedAt: at }, $setOnInsert: { createdAt: at, sv: 0 } },
      { upsert: true },
    );
  }
  sendJson(res, 200, { ok: true, sent: Boolean(email), url });
}

/**
 * GET  /api/auth/bienvenue?t=… → {user}      le lien est-il valable ?
 * POST /api/auth/bienvenue {t, pin} → {user} + cookie de session : le membre choisit son code et entre.
 */
async function bienvenue(req, res) {
  if (req.method !== 'GET' && req.method !== 'POST') throw methodNotAllowed(['GET', 'POST']);
  const db = await getDb();
  const ipKey = 'invite:ip:' + clientIp(req);
  if (await rateCount(db, ipKey) >= MAX_FAILS * 4) throw tooMany();
  const body = req.method === 'POST' ? (requireOrigin(req), await readJson(req, 4 * 1024)) : {};
  const parsed = parseInvite(req.method === 'POST' ? body.t : query(req).t);
  const user = parsed ? await db.collection('users').findOne({ _id: parsed.userId }, { projection: { sv: 1 } }) : null;
  if (!checkInvite(parsed, (user && user.sv) || 0)) {
    await rateHit(db, ipKey, FAIL_WINDOW);
    throw new HttpError(410, 'lien_expire', 'Ce lien n’est plus valable : il a déjà servi ou a expiré. Demandez une nouvelle invitation.');
  }
  if (req.method === 'GET') return sendJson(res, 200, { user: publicUser(parsed.userId) });
  const pin = String(body.pin ?? '');
  if (!validPin(pin)) throw new HttpError(400, 'pin_invalide', 'Le code doit comporter de 4 à 8 chiffres.');
  const sv = await storePin(db, parsed.userId, pin);
  sendJson(res, 200, { user: publicUser(parsed.userId) }, { 'Set-Cookie': sessionCookie(req, makeSessionValue(parsed.userId, sv)) });
}

/**
 * POST /api/auth/oubli {userId} → {ok}
 * Code oublié : un lien pour en choisir un nouveau part à l'adresse enregistrée lors de l'invitation.
 * La réponse est la même qu'une adresse existe ou non ; 3 demandes par heure et par prénom au plus.
 */
async function oubli(req, res) {
  if (req.method !== 'POST') throw methodNotAllowed(['POST']);
  requireOrigin(req);
  const body = await readJson(req, 4 * 1024);
  const db = await getDb();
  const userId = normUserId(body.userId);
  if (!TEAM[userId]) throw new HttpError(400, 'utilisateur_inconnu', 'Prénom inconnu (amel, youssouf, aziz ou evan).');
  const ipKey = 'oubli:ip:' + clientIp(req);
  const userKey = 'oubli:u:' + userId;
  if (await rateCount(db, ipKey) >= MAX_FAILS * 2 || await rateCount(db, userKey) >= 3) throw tooMany('Trop de demandes. Réessayez dans une heure.');
  await Promise.all([rateHit(db, ipKey, 60 * 60 * 1000), rateHit(db, userKey, 60 * 60 * 1000)]);
  const user = await db.collection('users').findOne({ _id: userId }, { projection: { sv: 1, email: 1 } });
  const email = user && validEmail(user.email);
  if (email) {
    const base = publicBase(req);
    await sendInviteMail({ to: email, userId, url: inviteUrl(base, makeInvite(userId, user.sv || 0, 1)), base, kind: 'reset' });
  }
  sendJson(res, 200, { ok: true });
}

async function me(req, res) {
  if (req.method !== 'GET') throw methodNotAllowed(['GET']);
  const db = await getDb();
  const user = await requireSession(req, db);
  sendJson(res, 200, { user });
}
