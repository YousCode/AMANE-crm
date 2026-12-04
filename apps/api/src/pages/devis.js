// Page publique du devis (/d/:token) : le devis au gabarit A4 de la maison (@amane/shared/docs),
// suivi du statut, du cachet de cire et des boutons Accepter / Poser une question (masqués à l'impression).
// Un devis dont la validité est passée ne s'accepte plus en ligne (devisClos) : il reste lisible.
import { fmtDate, docLang, devisDoc } from '@amane/shared';
import { shell, tt, esc } from './shell.js';
import { devisClos } from '../lib/share.js';
import { SOCIETE } from '../lib/maison.js';

export { SOCIETE };

/** Page publique /d/:token. */
export function devisPage({ mission, client, token, waNumber, nowIso, maison }) {
  const L = docLang(client);
  const dv = mission.devis || {};
  const accepted = dv.statut === 'accepte';
  const ask = waNumber ? `https://wa.me/${waNumber}?text=${encodeURIComponent(tt(L, 'doc.askText', { numero: dv.numero || '' }).replace(/&#39;/g, '’').replace(/&amp;/g, '&'))}` : '';
  const status = accepted
    ? `<div class="panel"><span class="chip">${tt(L, 'doc.acceptedAt', { date: fmtDate(dv.acceptedAt || nowIso, L, { day: 'numeric', month: 'long', year: 'numeric' }, 'Europe/Paris') })}</span><p class="ok">${tt(L, 'doc.accepted')}</p></div>`
    : '';
  const clos = !accepted && (dv.statut === 'refuse' || devisClos(mission, Date.parse(nowIso)));
  const btns = accepted || clos ? (ask ? `<div class="btns"><a class="btn ghost" href="${ask}" rel="noopener">${tt(L, 'doc.ask')}</a></div>` : '')
    : `<div class="btns"><form method="post" action="/d/${esc(token)}/accepter" style="display:contents"><button class="btn" type="submit" id="accept">${tt(L, 'doc.accept')}</button></form>${ask ? `<a class="btn ghost" href="${ask}" rel="noopener">${tt(L, 'doc.ask')}</a>` : ''}</div>`;
  // Le cachet de cire Amane (image servie par le site, /img) scelle la page, au-dessus des boutons.
  const cachet = `<img src="/img/cachet-cire.png" alt="" aria-hidden="true" width="96" height="96" style="display:block;width:96px;height:auto;margin:0 auto 4mm;transform:rotate(-9deg);filter:drop-shadow(0 6px 9px rgba(40,6,12,.45))">`;
  const after = cachet + status + btns + `<p class="muted">${tt(L, 'doc.seeYou')}</p>`;
  return devisDoc({ mission, client, kind: 'devis', maison: maisonAvecSociete(maison), after });
}

/** Identité de la maison complétée par celle de la société quand un champ légal n'est pas saisi. */
export function maisonAvecSociete(maison) {
  const m = { ...(maison || {}) };
  for (const [k, v] of Object.entries(SOCIETE)) if (!String(m[k] || '').trim()) m[k] = v;
  return m;
}

export function expiredPage(L = 'EN') {
  return shell({ lang: L, title: 'Amane', body: `<h1>Amane</h1><p class="muted">${tt(L, 'doc.expired')}</p>` });
}
