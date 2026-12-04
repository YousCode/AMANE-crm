// Documents client au gabarit A4 de la maison (devis, facture, carnet de séjour) : une seule source pour
// l'API (pages publiques /d/:token et /api/espace/:token/devis|facture), le back-office React et, à terme, l'appli.
// Thème bordeaux : bandeau aux arcades à serrure, A bordeaux sur cartouche crème, filets champagne,
// totaux sur pierre, TTC sur bordeaux ; Bodoni Moda + Jost + IBM Plex Mono ; prêt à imprimer ou enregistrer en PDF.
// Fonctions pures : aucune dépendance au navigateur ni à Node.
import { devisTotals, addDays, round2, docLang } from './rules.js';
import { t, fmtMoney, fmtDate, fmtTime, LOCALES } from './i18n.js';
import { MOYENS, TEAM } from './constants.js';
import { tokens } from './tokens.js';

export const escHtml = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const esc = escHtml;

/** Couleurs des documents (identité de la maison, README « Identité visuelle »). */
export const DOC_COLORS = Object.freeze({
  bordeaux: '#5B1622', bordeauxDeep: '#3B0C15', bordeauxSoft: '#7A2232', arch: '#8E3043',
  champagne: '#B8955C', champagneLight: '#D9B98A', cream: '#F6F1E8', stone: '#EFE7DA', ink: '#15110F',
  text2: '#4A3A3C', text3: '#6E675F', line: '#E5DACB', line2: '#E0D4C4',
});
const K = DOC_COLORS;

/** Champs de l'identité de la maison (document `reglages/maison`), dans l'ordre du formulaire. */
export const MAISON_FIELDS = Object.freeze([
  { k: 'raison', label: 'Raison sociale', placeholder: 'Amane SAS' },
  { k: 'capital', label: 'Capital social', placeholder: '10 000 €' },
  { k: 'adresse', label: 'Adresse du siège', placeholder: '12 avenue Montaigne, 75008 Paris' },
  { k: 'siren', label: 'SIREN', placeholder: '123 456 789' },
  { k: 'rcs', label: 'Ville du greffe (RCS)', placeholder: 'Paris' },
  { k: 'siret', label: 'SIRET', placeholder: '123 456 789 00012' },
  { k: 'tva', label: 'N° de TVA intracommunautaire', placeholder: 'FR12 123456789' },
  { k: 'titulaire', label: 'Titulaire du compte', placeholder: 'Amane SAS' },
  { k: 'iban', label: 'IBAN', placeholder: 'FR76 …' },
  { k: 'bic', label: 'BIC', placeholder: 'BNPAFRPP' },
  { k: 'tel', label: 'Téléphone', placeholder: '+33 1 00 00 00 00' },
  { k: 'email', label: 'E-mail', placeholder: 'bonjour@amane.paris' },
  { k: 'site', label: 'Site', placeholder: 'amane.paris' },
]);
const MAISON_KEYS = MAISON_FIELDS.map((f) => f.k);

/**
 * Identité de la maison effective : `reglages/maison` complété par des valeurs par défaut (par ex. les variables
 * d'environnement BANK_IBAN / BANK_BIC côté serveur). Chaînes nettoyées ; champs absents = ''.
 */
export function maisonInfo(raw, defaults) {
  const out = {};
  for (const k of MAISON_KEYS) {
    const v = raw && raw[k] != null && String(raw[k]).trim() ? raw[k] : defaults && defaults[k];
    out[k] = v == null ? '' : String(v).trim().slice(0, 300);
  }
  return out;
}

/** Champs légaux manquants pour une facture conforme (raison, adresse, SIREN, TVA). */
export const maisonMissing = (m) => ['raison', 'adresse', 'siren', 'tva'].filter((k) => !(m && String(m[k] || '').trim()));

/** Date « AAAA-MM-JJ » lue à midi local (pas de décalage de jour selon le fuseau), sinon Date usuelle. */
function parseDay(s) {
  if (!s) return null;
  if (s instanceof Date) return Number.isNaN(s.getTime()) ? null : s;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s));
  const d = m ? new Date(+m[1], +m[2] - 1, +m[3], 12) : new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

const LOGO = (cls = '') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${tokens.logoViewBox}" aria-hidden="true"${cls ? ` class="${cls}"` : ''}><path fill="currentColor" d="${tokens.logoPath}"/></svg>`;

/** Motif « Arcades » du bandeau : arches à double filet, une serrure sur deux rangs. */
function archPattern() {
  const arch = (x, y, key) => `<g transform="translate(${x} ${y})"><g fill="none" stroke="${K.arch}" stroke-width="2.2" opacity="0.9"><path d="M14 190 V64 A46 46 0 0 1 106 64 V190"/><path d="M22 190 V64 A38 38 0 0 1 98 64 V190" stroke-width=".8"/></g>${key ? `<g fill="${K.arch}" opacity="0.9" transform="translate(60 112)"><circle r="8"/><path d="M-3.4 5 H3.4 L7 26 H-7Z"/></g>` : ''}</g>`;
  const tiles = [[0, 0], [120, 0, 1], [240, 0], [60, 190], [180, 190], [300, 190, 1], [-60, 190]].map(([x, y, k]) => arch(x, y, k)).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 380" width="360" height="380"><rect width="360" height="380" fill="${K.bordeaux}"/>${tiles}</svg>`;
  return `url("data:image/svg+xml;charset=utf8,${encodeURIComponent(svg)}")`;
}

const FONTS_LTR = 'Bodoni+Moda:ital,opsz,wght@0,6..96,400;0,6..96,600;1,6..96,400&family=Jost:wght@300;400;500;600&family=IBM+Plex+Mono:wght@400';
const FONTS_RTL = FONTS_LTR + '&family=Amiri:ital,wght@0,400;0,700;1,400&family=IBM+Plex+Sans+Arabic:wght@300;400;500;600';

/**
 * Pagination A4 (script inline, sans dépendance). Sur écran large (≥ 210 mm) et avant impression, les blocs de la
 * feuille continue `.src` sont répartis dans des feuilles `.sheet.pg` de 297 mm : bandeau complet puis compact,
 * blocs jamais coupés (`.kwn` suit le bloc suivant, `.kwp` emmène la dernière ligne du tableau), tableau `.lines`
 * coupé par lignes avec en-tête répété et section reprise « (suite) », mention « Suite … page n » et « 1 / 3 ».
 * Sur téléphone, ou sans JavaScript, la feuille continue reste affichée telle quelle.
 */
const PAGINATE = String.raw`(function(){
var d=document,src=d.querySelector('.sheet.src');
if(!src||!window.matchMedia||!d.body.classList)return;
var RES=10.4*96/25.4,tpl=d.querySelector('template.top2'),wide=matchMedia('(min-width: 210mm)'),pr=matchMedia('print'),wrap=null,timer=0;
function cls(e,c){return !!(e&&e.classList&&e.classList.contains(c));}
function clear(){if(wrap&&wrap.parentNode)wrap.parentNode.removeChild(wrap);wrap=null;d.body.classList.remove('paged');}
function build(){
 clear();
 wrap=d.createElement('div');wrap.className='pages';src.parentNode.insertBefore(wrap,src.nextSibling);d.body.classList.add('paged');
 var top1=src.querySelector('.top').outerHTML,top2=tpl?tpl.innerHTML:top1,foot=src.querySelector('.foot').outerHTML,next=src.getAttribute('data-next')||'';
 var pages=[],inner=null,secs={},last=null;
 function page(){var s=d.createElement('div');s.className='sheet pg'+(pages.length?'':' p1');s.innerHTML=(pages.length?top2:top1)+'<div class="rule"></div><div class="inner"></div>'+foot;s.querySelector('.foot').insertAdjacentHTML('afterbegin','<div class="cont"></div>');wrap.appendChild(s);pages.push(s);inner=s.querySelector('.inner');}
 function lim(){var r=inner.getBoundingClientRect();return r.bottom-parseFloat(getComputedStyle(inner).paddingBottom);}
 function fits(e,res){return e.getBoundingClientRect().bottom<=lim()-(res?RES:0)+0.5;}
 function turn(){var k=0;while(inner.children.length>k+1&&cls(inner.children[inner.children.length-1-k],'kwn'))k++;var carry=[].slice.call(inner.children,inner.children.length-k);page();carry.forEach(function(c){inner.appendChild(c);});}
 function suite(s,label){var c=s.cloneNode(true),t=c.querySelector('.stt');if(t&&label){var m=d.createElement('small');m.className='suite';m.textContent=' '+label;t.appendChild(m);}return c;}
 function table(t){
  var rows=[].slice.call(t.tBodies[0].rows),label=t.getAttribute('data-suite')||'',sec=null,tb=t.cloneNode(true),b0=tb.tBodies[0];
  while(b0.firstChild)b0.removeChild(b0.firstChild);
  var cur=tb.cloneNode(true),body=cur.tBodies[0];inner.appendChild(cur);
  rows.forEach(function(r){
   if(cls(r,'sec')){sec=r;secs[r.getAttribute('data-s')]=r;}
   body.appendChild(r);
   if(fits(cur,1))return;
   body.removeChild(r);
   var carry=[];while(body.lastElementChild&&cls(body.lastElementChild,'sec'))carry.unshift(body.removeChild(body.lastElementChild));
   if(!body.rows.length){
    if(inner.children.length===1){carry.forEach(function(c){body.appendChild(c);});body.appendChild(r);return;}
    inner.removeChild(cur);
   }
   turn();cur=tb.cloneNode(true);body=cur.tBodies[0];inner.appendChild(cur);
   if(!carry.length&&!cls(r,'sec')&&sec)body.appendChild(suite(sec,label));
   carry.forEach(function(c){body.appendChild(c);});body.appendChild(r);
  });
  last={tb:tb,label:label};
 }
 function pull(b){
  var cur=inner.lastElementChild;if(!last||!cur||cur.tagName!=='TABLE')return false;
  var body=cur.tBodies[0];if(body.querySelectorAll('tr.li').length<2)return false;
  var moved=[body.removeChild(body.lastElementChild)];
  while(body.lastElementChild&&cls(body.lastElementChild,'sec'))moved.unshift(body.removeChild(body.lastElementChild));
  turn();var nt=last.tb.cloneNode(true),nb=nt.tBodies[0];inner.appendChild(nt);
  var f=moved[0],s=!cls(f,'sec')&&secs[f.getAttribute('data-s')];if(s)nb.appendChild(suite(s,last.label));
  moved.forEach(function(m){nb.appendChild(m);});inner.appendChild(b);return true;
 }
 page();
 [].slice.call(src.querySelector('.inner').children).forEach(function(o){
  var b=o.cloneNode(true);
  if(b.tagName==='TABLE'&&cls(b,'lines')&&b.tBodies.length){table(b);return;}
  inner.appendChild(b);
  if(fits(b)||inner.children.length===1)return;
  inner.removeChild(b);
  if(cls(b,'kwp')&&pull(b))return;
  turn();inner.appendChild(b);
 });
 var n=pages.length;
 pages.forEach(function(s,i){
  var p=s.querySelector('.pn');if(p&&n>1)p.textContent=(p.getAttribute('data-sep')||'')+(i+1)+' / '+n;
  var c=s.querySelector('.cont'),inn=s.querySelector('.inner'),l=inn.lastElementChild;
  if(c&&next&&i<n-1&&(!l||l.getBoundingClientRect().bottom<=inn.getBoundingClientRect().bottom-parseFloat(getComputedStyle(inn).paddingBottom)-RES+1))c.textContent=next.replace('{n}',i+2);
 });
}
function sync(){if(wide.matches||pr.matches)build();else clear();}
function later(){clearTimeout(timer);timer=setTimeout(sync,50);}
function on(m,f){if(m.addEventListener)m.addEventListener('change',f);else if(m.addListener)m.addListener(f);}
on(wide,later);on(pr,function(e){if(e.matches&&!wrap)build();});
addEventListener('beforeprint',function(){if(!wrap)build();});
addEventListener('afterprint',later);
sync();
if(d.fonts){if(d.fonts.ready)d.fonts.ready.then(later);if(d.fonts.addEventListener)d.fonts.addEventListener('loadingdone',later);}
addEventListener('load',later);
})();`;

/**
 * Feuille A4 complète (document HTML autonome), paginée à l'écran large et à l'impression.
 * Chaque enfant direct du corps est un bloc insécable (classe `kwn` : reste avec le suivant ; `kwp` : avec le
 * précédent) ; un `<table class="lines">` est découpé par lignes (`tr.sec` = intertitre de section).
 * @param {object} o
 * @param {string} o.lang      FR | EN | ES | AR
 * @param {string} o.title     titre de l'onglet
 * @param {string} o.body      HTML du corps de la feuille
 * @param {boolean} [o.legal]  pied légal complet (raison, adresse, SIREN, TVA) — devis et factures
 * @param {string} [o.kind]    grand titre du bandeau (« Facture »)
 * @param {string} [o.num]     numéro sous le titre (rappelé en pied de page)
 * @param {string} [o.meta]    ligne de dates (HTML déjà échappé)
 * @param {{title?: string, meta?: string}} [o.short] bandeau compact des pages suivantes (HTML déjà échappé)
 * @param {string} [o.next]    mention en bas des pages non finales, « {n} » = page suivante (HTML déjà échappé)
 * @param {object} [o.maison]  identité de la maison (maisonInfo)
 * @param {boolean} [o.placeholders] champs manquants affichés « [SIREN] » (usage interne) ; sinon omis (pages client)
 * @param {string} [o.after]   HTML sous la feuille (actions de la page publique)
 * @param {string} [o.extraHead]
 */
export function docShell({ lang = 'FR', title = '', body = '', legal = false, kind, num, meta, short, next, maison, placeholders = false, after = '', extraHead = '' }) {
  const L = String(lang || 'FR').toUpperCase();
  const rtl = L === 'AR';
  const M = maisonInfo(maison);
  const ph = (v, label) => (v ? esc(v) : placeholders ? `<span class="ph">[${esc(label)}]</span>` : '');
  const display = rtl ? "'Amiri','Bodoni Moda',Georgia,serif" : "'Bodoni Moda',Didot,Georgia,serif";
  const ui = rtl ? "'IBM Plex Sans Arabic','Jost',Tahoma,sans-serif" : "'Jost','Futura',system-ui,sans-serif";
  const mono = rtl ? "'IBM Plex Mono','IBM Plex Sans Arabic',ui-monospace,monospace" : "'IBM Plex Mono',ui-monospace,monospace";
  const bd = (h) => (rtl && h ? `<bdi>${h}</bdi>` : h);
  const start = rtl ? 'right' : 'left', end = rtl ? 'left' : 'right';
  const champ = 'rgba(184,149,92,', fade = `linear-gradient(to ${end},${K.champagne},${champ}.15))`;
  const paper = `radial-gradient(120% 55% at 50% 22%,rgba(255,253,248,.7),rgba(255,253,248,0) 72%),linear-gradient(180deg,${champ}0) 35%,${champ}.1) 100%),linear-gradient(180deg,${K.cream} 0%,${K.stone} 100%)`;
  const css = `@page{size:A4;margin:0}*{box-sizing:border-box}html{background:${K.stone}}body{margin:0;background:${K.stone};color:${K.ink};font-family:${ui};font-weight:400;font-size:10pt;line-height:1.5;-webkit-print-color-adjust:exact;print-color-adjust:exact;-webkit-text-size-adjust:100%}
.sheet{position:relative;width:210mm;max-width:100%;min-height:297mm;margin:12mm auto 24mm;background:${K.cream};background-image:${paper};box-shadow:0 30px 60px -30px rgba(59,12,21,.45);display:flex;flex-direction:column}
.sheet::after{content:"";position:absolute;inset:5.6mm;border:1px solid ${champ}.5);outline:1px solid ${champ}.5);outline-offset:.9mm;pointer-events:none;z-index:3}
.pages .sheet{width:210mm;max-width:none;height:297mm;min-height:0;overflow:hidden;margin:10mm auto}
body.paged .src,body.paged template{display:none}
.top{position:relative;background:${K.bordeaux} ${archPattern()} repeat;background-size:48mm auto;color:${K.cream};min-height:46mm;padding:9mm 18mm 8mm;display:flex;justify-content:space-between;align-items:flex-end;gap:10mm;flex:none}
.brand{display:flex;align-items:center;gap:7.5mm}.brand .lg{background:${K.cream};width:17mm;height:19.5mm;display:grid;place-items:center;flex:none}.brand svg{height:14mm;width:auto;color:${K.bordeaux};display:block}.brand b{display:block;font-family:'Bodoni Moda',Didot,Georgia,serif;font-weight:400;font-size:18pt;line-height:1.1;letter-spacing:.5em;margin-inline-end:-.5em;color:${K.cream}}.brand small{display:block;font-size:7.5pt;letter-spacing:.32em;text-transform:uppercase;color:${K.champagneLight};margin-top:2.6mm;max-width:50mm;line-height:1.75}.top.mini .brand small{max-width:none;white-space:nowrap}
.doc{text-align:${end}}.doc h1{margin:0;font-family:${display};font-weight:400;font-style:italic;font-size:38pt;line-height:1;letter-spacing:-.01em;color:${K.cream}}.doc h1.long{font-size:27pt;line-height:1.1}.doc .num{font-family:${mono};font-size:11.5pt;margin-top:3mm;letter-spacing:.08em;color:${K.champagneLight}}.doc .meta{font-size:7.5pt;letter-spacing:.24em;text-transform:uppercase;color:rgba(246,241,232,.8);margin-top:2.6mm;white-space:nowrap}
.top.mini{min-height:25mm;padding:7.5mm 18mm 0;align-items:flex-start}.top.mini .brand{gap:5mm}.top.mini .lg{width:11.5mm;height:11.5mm}.top.mini svg{height:8.5mm}.top.mini b{font-size:13pt}.top.mini small{margin-top:1.6mm}.top.mini .num{margin:0;font-size:11.5pt}.top.mini .meta{margin-top:1.6mm}
.rule{height:1px;background:${champ}.75);flex:none}
.inner{padding:15mm 18mm 10mm;flex:1 0 auto}
.pages .inner{flex:1 1 0;min-height:0;padding:9.5mm 18mm 4mm;overflow:hidden}.pages .p1 .inner{padding-top:15mm}.inner>:first-child{margin-top:0!important}
.cont{position:absolute;inset-inline:0;bottom:100%;height:14.3mm;padding-top:3.2mm;display:flex;align-items:flex-start;justify-content:flex-end;font-size:7pt;letter-spacing:.3em;text-transform:uppercase;color:${K.text3};pointer-events:none}
.k{font-size:7.5pt;font-weight:400;letter-spacing:.3em;text-transform:uppercase;color:${K.bordeauxSoft};margin:0 0 3mm;display:flex;align-items:center;gap:4mm;line-height:1.3}.k::after{content:"";flex:1;height:1px;background:${fade}}
.blk{margin-top:8.5mm}.g2{display:grid;grid-template-columns:1fr 1fr;gap:0 10mm;align-items:start}.g2>div>.sub+.sub{margin-top:6.5mm}
.cols{display:grid;grid-template-columns:1fr 1fr;gap:10mm 12mm;margin:0 0 9mm}.who{font-size:10pt;line-height:1.36;color:${K.text2}}.who b{font-family:${display};font-weight:400;font-size:16pt;line-height:1.25;display:block;margin-bottom:1.2mm;color:${K.bordeauxDeep}}.who .mut{color:${K.text3}}
.objet{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:4mm 12mm;align-items:start;margin-top:8mm}.objet.solo{grid-template-columns:minmax(0,1fr)}.objet .k{margin-bottom:1.6mm}.objet h3{margin:0;font-family:${display};font-weight:400;font-size:15pt;line-height:1.2;color:${K.bordeauxDeep}}.objet h3 .amp{font-style:italic;color:${K.bordeauxSoft}}.objet .osub{margin:1.6mm 0 0;font-size:9.5pt;color:${K.text3}}
.facts{text-align:${end}}.facts div{white-space:nowrap;line-height:1.5;margin-bottom:.4mm}.facts .fl{font-size:7pt;letter-spacing:.24em;text-transform:uppercase;color:${K.text3}}.facts .dot{color:${K.champagne};margin:0 1.6mm}.facts .fv{font-family:${mono};font-size:10pt;color:${K.ink}}
table{width:100%;border-collapse:collapse}
.lines{table-layout:fixed;margin-top:3.5mm}.lines th{font-size:7.5pt;font-weight:600;letter-spacing:.2em;text-transform:uppercase;color:${K.bordeaux};text-align:${start};padding:0 2mm 2.5mm;border-bottom:1px solid ${K.bordeaux};line-height:1.25;vertical-align:bottom}.lines th.n{text-align:${end}}
.lines td{padding:2.2mm 2mm 1.8mm;border-bottom:1px solid ${K.line2};vertical-align:top;font-size:9.6pt;color:${K.ink}}.lines td.n{text-align:${end};white-space:nowrap;font-family:${mono};font-size:8.6pt;padding-top:2.35mm}.lines td.u{font-size:8pt;color:${K.text3};padding-top:2.35mm;line-height:1.3}
.lines .dg{display:grid;grid-template-columns:5.8mm minmax(0,1fr);column-gap:1.4mm}.lines .no{font-family:${mono};font-size:7.8pt;color:${K.bordeauxSoft};padding-top:.35mm}.lines .dt{line-height:1.28}.lines .nt{grid-column:2;font-size:7.7pt;line-height:1.38;color:${K.text3};margin-top:.4mm;padding-inline-start:1.2mm;white-space:pre-line}
.lines tr.sec td{background:linear-gradient(to ${end},${champ}.17),${champ}.07));border-bottom:1px solid ${champ}.8);padding:2.7mm 2mm 2.1mm;vertical-align:baseline}.lines tr.sec td.n{background:${champ}.2);color:${K.bordeauxSoft};font-size:8.6pt}
.lines .sl{font-family:${display};font-style:italic;font-size:14pt;line-height:1;color:${K.bordeauxSoft};display:inline-block;min-width:5.8mm;margin-inline-end:1.4mm}.lines .stt{font-family:${display};font-size:13pt;line-height:1.2;color:${K.ink}}.lines .suite{font-family:${ui};font-size:8.5pt;color:${K.text3};letter-spacing:0}
.lines tbody tr:last-child td{border-bottom:1px solid ${K.bordeaux}}
.sum{display:flex;justify-content:flex-end;align-items:center;gap:10mm;margin-top:4.5mm}.tot{width:84mm;max-width:100%;border:1px solid ${champ}.55);background:${champ}.11)}.tot .r{display:flex;justify-content:space-between;gap:6mm;padding:1.6mm 7mm;font-size:10.5pt;color:${K.text2}}.tot .r:first-child{padding-top:3.6mm}.tot .r span:last-child{font-family:${mono};font-size:10pt;color:${K.ink}}
.tot .g{display:flex;justify-content:space-between;align-items:center;gap:6mm;margin:2.6mm -1px -1px;padding:5.2mm 8mm 4.8mm 7mm;background:${K.bordeaux};color:${K.cream}}.tot .g span:first-child{font-size:7.5pt;letter-spacing:.3em;text-transform:uppercase;color:${K.champagneLight}}.tot .g span:last-child{font-family:${display};font-weight:600;font-size:21pt;line-height:1;letter-spacing:-.01em;color:${K.cream};white-space:nowrap}
.tot .g+.r{padding-top:3.5mm}.tot .r.due{padding-bottom:4mm}.tot .r.due span{color:${K.bordeauxDeep};font-weight:500}.tot .r.due span:last-child{font-weight:400}
.stamp{display:inline-block;padding:2.2mm 5.5mm;border:1.5px solid ${K.bordeauxSoft};outline:1px solid ${K.bordeauxSoft};outline-offset:1mm;color:${K.bordeauxSoft};font-size:11pt;font-weight:500;letter-spacing:.32em;text-transform:uppercase;transform:rotate(-7deg);opacity:.85}
.pays td{padding:2.4mm 0;border-bottom:1px solid ${K.line2};font-size:10pt;color:${K.text2}}.pays td.n{text-align:${end};font-family:${mono};font-size:9.5pt;color:${K.ink}}
.cards{display:grid;grid-template-columns:repeat(var(--n,3),minmax(0,1fr));gap:6mm}.card{border:1px solid ${champ}.6);background:rgba(255,255,255,.3);padding:3mm 5mm 3.4mm}.card .p{font-family:${display};font-style:italic;font-size:19pt;line-height:1.05;color:${K.bordeaux}}.card .l{font-size:7.3pt;letter-spacing:.24em;text-transform:uppercase;color:${K.text3};margin:1.4mm 0 1.6mm;line-height:1.45}.card .a{font-family:${mono};font-size:10.5pt;color:${K.ink}}.card .tl{font-family:${rtl ? ui : mono}}
.note{color:${K.text3};font-size:8.6pt;line-height:1.5;margin:3mm 0 0}
.plan{display:grid;grid-template-columns:fit-content(36mm) minmax(0,1fr)}.plan>div{padding:2.1mm 0 2.1mm;border-bottom:1px solid ${K.line2}}.plan .w{font-family:${mono};font-size:9.5pt;color:${K.bordeauxSoft};padding-inline-end:6mm;white-space:nowrap;padding-top:2.3mm}.plan .q{color:${K.ink};font-size:9.6pt;line-height:1.4}.plan .q small{color:${K.text3};font-size:8.5pt}
.dia{list-style:none;margin:0;padding:0}.dia li{position:relative;padding-inline-start:5mm;margin:0 0 1.6mm;font-size:9.2pt;line-height:1.45;color:${K.text2}}.dia li::before{content:"";position:absolute;inset-inline-start:.4mm;top:.5em;width:1.9mm;height:1.9mm;transform:rotate(45deg);background:${K.champagne}}.dia.ex li::before{background:transparent;border:1px solid ${K.champagne}}
.cond .gen,.cond .cp{margin:0 0 2.4mm;font-size:9.2pt;line-height:1.52;color:${K.text2}}.cond .cp{color:${K.ink};white-space:pre-line}.cond p.gen+p.gen{color:${K.text3}}
.bank{font-size:11pt;line-height:1.6;color:${K.text2}}.bank .mono{font-family:${mono};font-size:10pt;color:${K.ink}}
.it{font-family:${display};font-style:italic;font-size:13pt;color:${K.bordeauxDeep};margin:7mm 0 0}
.sign{margin-top:9mm}.sign>div{border-top:1px solid ${K.bordeaux};padding:3mm 0 2mm}.sign .sn{font-size:10pt;color:${K.ink};margin-bottom:.8mm}.sign p{margin:0;font-size:9.6pt;line-height:1.55;color:${K.text2}}.sign .acc{color:${K.bordeauxSoft}}
.ph{color:${K.bordeauxSoft};border-bottom:1px dotted ${K.champagne};font-weight:400}
h2{font-family:${ui};font-weight:400;font-size:7.5pt;letter-spacing:.28em;text-transform:uppercase;color:${K.bordeauxSoft};margin:9mm 0 2.5mm;display:flex;align-items:center;gap:3mm}h2::after{content:"";flex:1;height:1px;background:${fade}}p{margin:0 0 2mm;color:${K.text2}}.two{display:grid;grid-template-columns:1fr 1fr;gap:10mm}
.day{font-family:${display};font-size:14.5pt;margin:7mm 0 2mm;padding-bottom:1.8mm;border-bottom:1px solid ${K.bordeaux};color:${K.bordeauxDeep}}.st{display:grid;grid-template-columns:18mm 1fr;gap:4mm;padding:3mm 0;border-bottom:1px solid ${K.line}}.st>b{font-family:${mono};font-weight:400;color:${K.bordeauxSoft};font-size:10pt}.st .t{font-weight:400;color:${K.ink}}.st .muted{color:${K.text3};font-size:9.5pt}.st .cl{margin-top:.8mm;color:${K.text2}}
.foot{position:relative;flex:none;margin:0 18mm;padding:3.4mm 0 8mm;display:flex;justify-content:space-between;align-items:flex-end;gap:8mm;border-top:1px solid ${K.bordeaux};font-size:7.3pt;color:${K.text3};line-height:1.55}.foot .fr{text-align:${end};flex:none}.foot .slogan{font-family:'Bodoni Moda',Georgia,serif;font-style:italic;font-size:11pt;line-height:1.3;color:${K.bordeauxDeep};white-space:nowrap;direction:ltr}.foot .slogan em{font-style:italic;color:${K.bordeauxSoft}}.foot .pgn{font-family:${mono};font-size:7.5pt;letter-spacing:.06em;color:${K.text3};margin-top:.8mm;direction:ltr;unicode-bidi:isolate}
.bar{position:fixed;right:16px;bottom:16px;direction:ltr;display:flex;gap:8px;z-index:9}.bar button{min-height:44px;padding:0 18px;border:1px solid ${K.bordeaux};background:${K.bordeaux};color:${K.cream};font:400 10.5pt ${ui};letter-spacing:.14em;text-transform:uppercase;cursor:pointer}
.after{width:210mm;max-width:100%;margin:0 auto 24mm;padding:0 0 8mm}
.after .panel{background:${K.cream};border:1px solid ${K.line2};padding:6mm 7mm;margin:0 0 5mm}.after .chip{display:inline-block;padding:1.2mm 4mm;border:1px solid ${K.champagne};color:${K.bordeauxSoft};font-size:8pt;letter-spacing:.24em;text-transform:uppercase}.after .ok{color:#3E7A4E;margin:3mm 0 0}.after .muted{color:${K.text3};font-size:10pt}
.btns{display:flex;flex-wrap:wrap;gap:4mm;margin:0 0 5mm}.btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:48px;padding:12px 22px;border:1px solid ${K.bordeaux};background:${K.bordeaux};color:${K.cream};font:500 11pt ${ui};letter-spacing:.06em;text-decoration:none;cursor:pointer;flex:1 1 220px}.btn.ghost{background:transparent;color:${K.bordeaux}}
@media print{html,body{background:#fff}.sheet{margin:0;box-shadow:none;width:210mm;max-width:none}.pages .sheet{margin:0;break-after:page;page-break-after:always}.pages .sheet:last-child{break-after:auto;page-break-after:auto}.bar,.after{display:none}.src .blk,.src .objet,.src tr,.src .card,.src .day,.src .st{break-inside:avoid}.src .lines thead{display:table-header-group}}
@media screen and (max-width:760px){body:not(.paged){background:${K.cream}}.src{width:auto;margin:0;min-height:0;box-shadow:none}.src::after{display:none}.src .top{min-height:0;padding:9mm 6mm 7mm;flex-direction:column;align-items:flex-start;gap:6mm}.src .doc{text-align:${start}}.src .doc h1{font-size:32pt}.src .doc .meta{white-space:normal;line-height:1.7}.src .inner{padding:8mm 6mm}.src .foot{margin:0 6mm;padding-bottom:26mm;flex-direction:column;align-items:flex-start}.src .foot .fr{text-align:${start}}
.src .cols,.src .two,.src .g2,.src .objet{grid-template-columns:minmax(0,1fr)}.src .g2>div+div{margin-top:8mm}.src .facts{text-align:${start}}.src .facts div{white-space:normal}.src .cards{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}.src .cards .card:nth-child(3):last-child{grid-column:1/-1}
.src .lines,.src .lines tbody{display:block}.src .lines thead,.src .lines colgroup{display:none}.src .lines tr.li{display:grid;grid-template-columns:auto auto minmax(0,1fr) auto;column-gap:2mm;align-items:baseline;padding:3mm 0;border-bottom:1px solid ${K.line2}}.src .lines tr.li td{border:0;padding:0}.src .lines tr.li td.d{grid-column:1/-1;margin-bottom:1.4mm}.src .lines tr.li td.q{padding-inline-start:8.1mm}.src .lines tr.li td.pu{text-align:${start}}.src .lines tr.li td.pu::before{content:"× "}.src .lines td.u{padding:0}
.src .lines tr.sec{display:flex;justify-content:space-between;align-items:baseline;background:${champ}.13);border-bottom:1px solid ${champ}.8)}.src .lines tr.sec td{background:none!important;border:0;padding:3mm 2mm}.src .lines tbody tr:last-child{border-bottom:1px solid ${K.bordeaux}}.src .lines tbody tr:last-child td{border-bottom:0}
.src .sum{flex-direction:column-reverse;align-items:stretch;gap:6mm}.src .tot{width:100%}.src .sum .stamp{align-self:center}.after{padding:6mm 16px 0}}${rtl ? `
.k,.lines th,.facts .fl,.card .l,.cont,.doc .meta,.brand small,.tot .g span:first-child,.stamp{letter-spacing:0}.k,.lines th,.facts .fl,.card .l,.cont{font-size:8.5pt}.fv,.plan .w{font-family:${ui}}` : ''}`;
  const sirenTxt = fmtId(M.siren, 9), siretTxt = fmtId(M.siret, 14);
  const contact = [M.tel, M.site || M.email].filter(Boolean).map(esc).join(' · ');
  let legalLine;
  if (legal) {
    const forme = (/\b(SASU|SAS|SARL|EURL|SNC|SA|SCI)\b/i.exec(M.raison) || [])[1];
    const l1 = M.raison || M.adresse || placeholders ? ['Amane', ph(M.raison, 'Raison sociale'), ph(M.adresse, 'Adresse')].filter(Boolean).join(' · ') : `Amane · ${esc(t(L, 'doc.house'))}`;
    const l2 = [idLine(sirenTxt, M.rcs, siretTxt, placeholders), M.tva || placeholders ? `${esc(t(L, 'doc.vatNo'))} ${ph(M.tva, 'TVA intracom.')}` : ''].filter(Boolean).join(' · ');
    const l3 = [M.capital ? esc(forme ? t(L, 'doc.capitalOf', { forme: forme.toUpperCase(), capital: M.capital }) : t(L, 'doc.capital', { capital: M.capital })) : '', contact].filter(Boolean).join(' · ');
    legalLine = [l1, l2, l3].filter(Boolean).map(bd).join('<br>');
  } else legalLine = [`Amane · ${esc(t(L, 'doc.house'))}`, contact].filter(Boolean).map(bd).join('<br>');
  const footer = `<div class="foot"><div>${legalLine}</div><div class="fr"><div class="slogan">Arrive as a <em>Guest</em>. Leave with a <em>Story</em>.</div><div class="pgn">${esc(num || '')}<span class="pn" data-sep="${num ? ' · ' : ''}"></span></div></div></div>`;
  const brand = `<div class="brand"><span class="lg">${LOGO()}</span><div><b>AMANE</b><small>${esc(t(L, 'doc.house'))}</small></div></div>`;
  const s = short || {};
  const mini = `<header class="top mini">${brand}<div class="doc"><div class="num">${s.title || esc(`${kind || title} ${num || ''}`.trim())}</div><div class="meta">${s.meta ? s.meta + ' · ' : ''}${esc(t(L, 'doc.cont'))}</div></div></header>`;
  return `<!doctype html><html lang="${L.toLowerCase()}" dir="${rtl ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="color-scheme" content="light"><title>${esc(title)}</title><link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=${rtl ? FONTS_RTL : FONTS_LTR}&display=swap">${extraHead}<style>${css}</style></head><body>
<div class="sheet src"${next ? ` data-next="${esc(next)}"` : ''}>
<header class="top">${brand}<div class="doc"><h1${String(kind || title).length > 14 ? ' class="long"' : ''}>${esc(kind || title)}</h1>${num ? `<div class="num">${esc(num)}</div>` : ''}${meta ? `<div class="meta">${meta}</div>` : ''}</div></header><div class="rule"></div>
<div class="inner">${body}</div>
${footer}</div>
<template class="top2">${mini}</template>
${after ? `<div class="after">${after}</div>` : ''}<div class="bar"><button type="button" onclick="window.print()">${esc(t(L, 'doc.print'))}</button></div>
<script>${PAGINATE}</script>
</body></html>`;
}

/** SIREN (9 chiffres) / SIRET (14) saisis sans espaces → « 133 180 562 » / « 133 180 562 00018 » ; sinon tel quel. */
export function fmtId(v, n) {
  const raw = String(v == null ? '' : v).trim();
  const s = raw.replace(/[\s.]/g, '');
  if (n === 9 && /^\d{9}$/.test(s)) return s.replace(/(\d{3})(\d{3})(\d{3})/, '$1 $2 $3');
  if (n === 14 && /^\d{14}$/.test(s)) return s.replace(/(\d{3})(\d{3})(\d{3})(\d{5})/, '$1 $2 $3 $4');
  return raw;
}

/** « 133 180 562 RCS Paris · SIRET … » (ou « SIREN 133 180 562 » sans ville de greffe). HTML échappé. */
function idLine(siren, rcs, siret, placeholders) {
  const p = siren ? (rcs ? `${esc(siren)} RCS ${esc(rcs)}` : `SIREN ${esc(siren)}`) : placeholders ? `<span class="ph">[SIREN]</span>${rcs ? ` RCS ${esc(rcs)}` : ''}` : '';
  return [p, siret ? `SIRET ${esc(siret)}` : ''].filter(Boolean).join(' · ');
}

const teamName = (id) => (TEAM.find((p) => p.id === id) || {}).nom || '';
/** Interlocutrices (« Votre interlocutrice : Amel »). */
const TEAM_F = new Set(['amel']);
const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
const D_LONG = { day: 'numeric', month: 'long', year: 'numeric' };
const D_SHORT = { day: '2-digit', month: '2-digit', year: 'numeric' };
const str = (v) => String(v == null ? '' : v).trim();
const isSection = (l) => Boolean(l && l.type === 'section');
const letter = (i) => (i < 26 ? String.fromCharCode(65 + i) : String.fromCharCode(65 + Math.floor(i / 26) - 1) + String.fromCharCode(65 + (i % 26)));

/**
 * Lignes du devis numérotées comme sur le document : sections A, B, C… (avec sous-total HT), lignes A1, A2…,
 * lignes hors section 1, 2, 3…
 * @returns {{ type: 'section'|'ligne', code: string, ligne: object, total: number, section?: string }[]}
 */
export function devisRows(dv) {
  const out = [];
  let sec = null, n = 0, s = -1;
  for (const l of (dv && dv.lignes) || []) {
    if (!l || typeof l !== 'object') continue;
    if (isSection(l)) { s += 1; n = 0; sec = { type: 'section', code: letter(s), ligne: l, total: 0 }; out.push(sec); continue; }
    n += 1;
    const total = round2((+l.q || 0) * (+l.pu || 0));
    if (sec) sec.total = round2(sec.total + total);
    out.push({ type: 'ligne', code: sec ? sec.code + n : String(n), ligne: l, total, section: sec ? sec.code : undefined });
  }
  return out;
}

/**
 * Montants TTC de l'échéancier, arrondis au centime ; quand les parts font 100 %, la dernière échéance absorbe
 * l'écart d'arrondi (la somme vaut exactement le TTC).
 * @returns {{ pct: number, label: string, montant: number }[]}
 */
export function echeancierAmounts(dv, ttc = devisTotals(dv).ttc) {
  const list = ((dv && dv.echeancier) || []).filter((e) => e && +e.pct > 0);
  const sum = list.reduce((x, e) => x + +e.pct, 0);
  let acc = 0;
  return list.map((e, i) => {
    const last = i === list.length - 1 && Math.abs(sum - 100) < 0.01;
    const montant = last ? round2(ttc - acc) : round2((ttc * +e.pct) / 100);
    acc = round2(acc + montant);
    return { pct: +e.pct, label: str(e.label), montant };
  });
}

/**
 * Devis ou facture complet, au gabarit A4 de la maison (paginé à l'écran large et à l'impression).
 * @param {object} o  { mission, client, kind:'devis'|'facture', maison, placeholders?, after?, lang? }
 */
export function devisDoc({ mission, client, kind = 'devis', maison, placeholders = false, after = '', lang }) {
  const m = mission || {}, c = client || {};
  const L = lang || docLang(c);
  const T = (k, v) => esc(t(L, 'doc.' + k, v));
  const M = maisonInfo(maison);
  const P = (label) => (placeholders ? `<span class="ph">[${esc(label)}]</span>` : '');
  const ph = (v, label) => (v ? esc(v) : P(label));
  const colon = L === 'FR' ? ' : ' : ': ';
  const rtl = L === 'AR', arrow = rtl ? '←' : '→';
  const bd = (h) => (rtl && h ? `<bdi>${h}</bdi>` : h);
  const dv = m.devis || {}, tot = devisTotals(dv), fac = kind === 'facture';
  const pro = Boolean(str(c.societe));
  const num = fac ? str(dv.factureNumero) : str(dv.numero);
  const dt = parseDay(fac ? dv.factureDate : dv.date) || parseDay(m.updatedAt) || new Date();
  const validite = Math.min(365, Math.max(1, parseInt(dv.validite, 10) || 15));
  const due = addDays(dt, fac ? 30 : validite);
  const dShort = (d) => esc(fmtDate(d, L, D_SHORT));
  const meta = `${T('date')} ${dShort(dt)} &nbsp;·&nbsp; ${fac ? T('dueDate', { date: fmtDate(due, L, D_SHORT) }) : T('validUntil', { date: fmtDate(due, L, D_SHORT) })}`;
  const money = (n) => esc(fmtMoney(n, L));
  const kindLabel = t(L, fac ? 'doc.invoice' : 'doc.quote');
  const resp = teamName(m.responsable);

  // Émis par / Client
  const sirenTxt = fmtId(M.siren, 9), siretTxt = fmtId(M.siret, 14);
  const issuer = [ph(M.raison, 'Raison sociale'), ph(M.adresse, 'Adresse'), idLine(sirenTxt, M.rcs, siretTxt, placeholders),
    M.tva || placeholders ? `${T('vatNo')} ${ph(M.tva, 'TVA intracom.')}` : '',
    resp ? `<span class="mut">${T(TEAM_F.has(m.responsable) ? 'yourContactF' : 'yourContact')}${colon}${esc(resp)}</span>` : ''].filter(Boolean).map(bd).join('<br>');
  let cName, cLines;
  if (pro) {
    cName = esc(str(c.societe));
    const cs = fmtId(c.siren, 9);
    cLines = [[ph(str(c.forme), 'Forme juridique'), cs ? `SIREN ${esc(cs)}` : P('SIREN')].filter(Boolean).join(' · '), ph(str(c.adresse), 'Adresse'),
      [ph(str(c.nom), 'Contact'), ph(str(c.email), 'E-mail')].filter(Boolean).join(' · '), ph(str(c.tel), 'Téléphone'),
      str(c.tvaIntra) ? `${T('vatNo')} ${esc(str(c.tvaIntra))}` : ''];
  } else {
    cName = esc(str(c.nom));
    cLines = [str(c.adresse) ? esc(str(c.adresse)) : [str(c.hotel), str(c.pays)].filter(Boolean).map((x) => bd(esc(x))).join(rtl ? '، ' : ', '), [str(c.tel), str(c.email)].filter(Boolean).map((x) => bd(esc(x))).join(' · ')];
  }
  const parties = `<div class="cols blk"><div><div class="k">${T('issuer')}</div><div class="who"><b>Amane</b>${issuer}</div></div>
<div><div class="k">${T('client')}</div><div class="who"><b>${cName}</b>${cLines.filter(Boolean).map(bd).join('<br>')}</div></div></div>`;

  // Objet
  const objet = str(dv.objet) || str(m.titre);
  const facts = [['nature', dv.nature], ['delay', dv.delai], ['refShort', dv.ref]].filter(([, v]) => str(v))
    .map(([k, v]) => `<div><span class="fl">${T(k)}</span><span class="dot">·</span><span class="fv">${bd(esc(str(v)))}</span></div>`).join('');
  const osub = fac && str(dv.numero) ? `<p class="osub">${T('quote')} ${esc(str(dv.numero))}</p>` : '';
  const objetBlk = objet || facts || osub ? `<div class="objet kwn${facts ? '' : ' solo'}"><div><div class="k">${T('object')}</div>${objet ? `<h3>${esc(objet).replace(/&amp;/g, '<em class="amp">&amp;</em>')}</h3>` : ''}${osub}</div>${facts ? `<div class="facts">${facts}</div>` : ''}</div>` : '';

  // Tableau
  const rows = devisRows(dv);
  const unitOf = (l) => {
    const u = str(l.u) || 'forfait';
    const pl = 'doc.units.' + u, key = Math.abs(+l.q || 0) > 1 && t(L, pl) !== pl ? pl : 'doc.unit.' + u;
    const v = t(L, key);
    return v === key ? u : v;
  };
  const amounts = [];
  const trs = rows.map((r) => {
    if (r.type === 'section') {
      amounts.push(fmtMoney(r.total, L));
      return `<tr class="sec" data-s="${r.code}"><td colspan="4"><span class="sl">${r.code}</span><span class="stt">${esc(str(r.ligne.d))}</span></td><td class="n">${money(r.total)}</td></tr>`;
    }
    const l = r.ligne, q = l.q == null ? '' : String(l.q);
    amounts.push(fmtMoney(l.pu, L), fmtMoney(r.total, L));
    return `<tr class="li"${r.section ? ` data-s="${r.section}"` : ''}><td class="d"><div class="dg"><span class="no">${esc(r.code)}</span><div class="dt">${esc(str(l.d))}</div>${str(l.note) ? `<div class="nt">${esc(str(l.note))}</div>` : ''}</div></td><td class="n q">${esc(q)}</td><td class="u">${esc(unitOf(l))}</td><td class="n pu">${money(l.pu)}</td><td class="n">${money(r.total)}</td></tr>`;
  }).join('');
  const amtW = Math.max(19, Math.ceil(Math.max(0, ...amounts.map((s) => s.length)) * 1.83 + 4.6));
  const table = trs ? `<table class="lines" data-suite="${T('suite')}"><colgroup><col><col style="width:9mm"><col style="width:14.5mm"><col style="width:${amtW}mm"><col style="width:${amtW + 1}mm"></colgroup><thead><tr><th>${T('desc')}</th><th class="n">${T('qty')}</th><th>${T('unit')}</th><th class="n">${T('puShort')}</th><th class="n">${T('total')}</th></tr></thead><tbody>${trs}</tbody></table>` : '';

  // Totaux
  const paid = fac && tot.solde <= 0.005 && tot.ttc > 0;
  const sum = `<div class="sum blk kwp">${paid ? `<span class="stamp">${T('paidStamp')}</span>` : ''}<div class="tot"><div class="r"><span>${T('total')}</span><span>${money(tot.ht)}</span></div>${tot.rem ? `<div class="r"><span>${T('discount')} ${esc(dv.remise)} %</span><span>−${money(tot.rem)}</span></div>` : ''}<div class="r"><span>${T('vat')} ${esc(tot.rate)} %</span><span>${money(tot.tva)}</span></div><div class="g"><span>${T('ttc')}</span><span>${money(tot.ttc).replace(/\u202f/g, '\u00a0')}</span></div>${fac ? `<div class="r"><span>${T('paid')}</span><span>${money(tot.paid)}</span></div><div class="r due"><span>${T('due')}</span><span>${money(Math.max(0, round2(tot.solde)))}</span></div>` : ''}</div></div>`;
  const pays = fac && (dv.paiements || []).length ? `<div class="blk"><div class="k">${T('payments')}</div><table class="pays"><tbody>${dv.paiements.map((q) => { const d = parseDay(q && q.date); return `<tr><td>${d ? esc(fmtDate(d, L, D_LONG)) : ''}</td><td>${esc((MOYENS.find((x) => x.id === (q && q.moyen)) || {}).label || '')}</td><td class="n">${money(q && q.montant)}</td></tr>`; }).join('')}</tbody></table></div>` : '';

  // Échéancier, planning, inclus / non inclus (devis seulement)
  const pct = (p) => esc(new Intl.NumberFormat(LOCALES[L] || 'fr-FR', { style: 'percent', maximumFractionDigits: 2 }).format(p / 100));
  const ech = fac ? [] : echeancierAmounts(dv, tot.ttc);
  const echBlk = ech.length ? `<div class="blk ech"><div class="k">${T('schedule')}</div><div class="cards" style="--n:${Math.min(ech.length, 4)}">${ech.map((e) => `<div class="card"><div class="p">${pct(e.pct)}</div><div class="l">${esc(e.label)}</div><div class="a">${money(e.montant)} <span class="tl">${T('ttcShort')}</span></div></div>`).join('')}</div><p class="note">${T('scheduleNote')}</p></div>` : '';
  const plan = fac ? [] : ((Array.isArray(dv.planning) && dv.planning) || []).filter((e) => e && str(e.quoi));
  const list = (k) => (fac ? [] : ((Array.isArray(dv[k]) && dv[k]) || []).map(str).filter(Boolean));
  const inc = list('inclus'), exc = list('exclus');
  const planHtml = plan.length ? `<div class="sub"><div class="k">${T('planning')}</div><div class="plan">${plan.map((e) => `<div class="w">${esc(str(e.quand))}</div><div class="q">${esc(str(e.quoi))}${str(e.note) ? ` <small>· ${esc(str(e.note))}</small>` : ''}</div>`).join('')}</div><p class="note">${T('planningNote')}</p></div>` : '';
  const ul = (items, k, cl) => (items.length ? `<div class="sub"><div class="k">${T(k)}</div><ul class="dia${cl}">${items.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>` : '');
  const incHtml = ul(inc, 'incl', ''), excHtml = ul(exc, 'excl', ' ex');
  let scope = '';
  if (planHtml && (incHtml || excHtml)) scope = `<div class="g2"><div>${planHtml}</div><div>${incHtml}${excHtml}</div></div>`;
  else if (incHtml && excHtml) scope = `<div class="g2"><div>${incHtml}</div><div>${excHtml}</div></div>`;
  else scope = planHtml || incHtml || excHtml;
  const scopeBlk = scope ? `<div class="blk scope">${scope}</div>` : '';

  // Conditions et coordonnées bancaires
  const gen = [fac ? T('condInvoice', { rate: tot.rate, date: fmtDate(due, L, D_SHORT) }) : `${T('condValid', { n: validite, rate: tot.rate })} ${T('condAccept')}`,
    pro ? T('condB2B', { fee: fmtMoney(40, L, { decimals: 0 }) }) : fac ? '' : T(ech.length ? 'condB2CSched' : 'condB2C')].filter(Boolean);
  const cond = `${str(dv.conditions) ? `<p class="cp">${esc(str(dv.conditions))}</p>` : ''}${gen.map((x) => `<p class="gen">${x}</p>`).join('')}`;
  const holder = M.titulaire || M.raison;
  const bankLines = M.iban || M.bic || placeholders ? [holder || placeholders ? `${T('holder')} ${ph(holder, 'Titulaire')}` : '', `IBAN ${ph(M.iban, 'IBAN') || '—'}`, `BIC ${ph(M.bic, 'BIC') || '—'}`, num ? `${T('payRef')} <span class="mono">${esc(num)}</span>` : ''].filter(Boolean) : [];
  const bank = `${bankLines.length ? `<div class="k">${T('bank')}</div><div class="bank">${bankLines.map(bd).join('<br>')}</div>` : ''}<p class="it"${bankLines.length ? '' : ' style="margin-top:0"'}>${T('thanks')}</p>`;
  const condBlk = `<div class="blk g2 cond"><div><div class="k">${T('terms')}</div>${cond}</div><div>${bank}</div></div>`;

  // Signatures (devis)
  const accepted = !fac && dv.statut === 'accepte' && parseDay(dv.acceptedAt);
  const firm = str(M.raison).replace(/\s+(SASU|SAS|SARL|EURL|SNC|SA)$/i, '');
  const signBlk = fac ? '' : `<div class="blk g2 sign"><div><div class="sn">${T('forAmane')}</div>${firm || resp ? `<p>${esc([firm, resp].filter(Boolean).join(' — '))}</p>` : ''}<p>${T('dateSign')}</p></div><div><div class="sn">${T('theClient')}</div><p>${T('clientSign')}</p>${accepted ? `<p class="acc">${T('acceptedAt', { date: fmtDate(parseDay(dv.acceptedAt), L, D_LONG) })}</p>` : ''}</div></div>`;

  const body = [parties, objetBlk, table, sum, pays, echBlk, scopeBlk, condBlk, signBlk].filter(Boolean).join('\n');
  const title = [`${kindLabel} ${num}`.trim(), str(dv.ref), 'Amane'].filter(Boolean).join(' — ');
  return docShell({
    lang: L, title, body, legal: true, kind: kindLabel, num, meta, maison: M, placeholders, after,
    short: { title: esc(`${kindLabel} ${num}`.trim()), meta: `${dShort(dt)} ${arrow} ${dShort(due)}` },
    next: `${T(fac ? 'contInvoice' : 'contQuote')} ${arrow}`,
  });
}

/** Étapes du programme triées par date (les étapes « interne » restent dans le CRM, pas sur le carnet). */
export function programmeSteps(mission) {
  return (Array.isArray(mission && mission.programme) ? mission.programme : []).filter((x) => x && x.dt && parseDay(x.dt)).sort((a, b) => +parseDay(a.dt) - +parseDay(b.dt));
}

/**
 * Carnet de séjour (programme) au gabarit A4.
 * @param {object} o  { mission, client, partenaires, maison, lang? }
 */
export function carnetDoc({ mission, client, partenaires = [], maison, lang }) {
  const m = mission || {}, c = client || {};
  const L = lang || docLang(c);
  const T = (k, v) => esc(t(L, 'doc.' + k, v));
  const M = maisonInfo(maison);
  const pById = (id) => (id ? partenaires.find((p) => p && (p.id === id || p._id === id)) : null);
  let day = '', h = '';
  for (const x of programmeSteps(m)) {
    const d = parseDay(x.dt);
    const dl = fmtDate(d, L, { weekday: 'long', day: 'numeric', month: 'long' });
    if (dl !== day) { day = dl; h += `<div class="day kwn">${esc(cap(dl))}</div>`; }
    const p = pById(x.partenaireId);
    const where = [x.lieu, p && p.adresse].filter(Boolean).join(' · ');
    h += `<div class="st"><b>${esc(fmtTime(d, L))}</b><div><div class="t">${esc(t(L, 'doc.type.' + (x.type || 'autre')))}${p ? ' — ' + esc(p.nom) : ''}</div>${where ? `<div class="muted">${esc(where)}</div>` : ''}${x.client ? `<div class="cl">${esc(x.client)}</div>` : ''}</div></div>`;
  }
  const a = parseDay(m.debut), b = parseDay(m.fin);
  const period = a ? fmtDate(a, L, { day: 'numeric', month: 'long' }) + (b ? ' — ' + fmtDate(b, L, D_LONG) : '') : '';
  const resp = teamName(m.responsable);
  const reach = [M.tel, M.email].filter(Boolean).map(esc).join(' · ');
  const nom = String(c.nom || '').trim();
  const body = `<div class="cols"><div><div class="k">${T('client')}</div><div class="who"><b>${esc(nom)}</b>${esc([c.hotel, c.pays].filter(Boolean).join(', '))}</div></div><div><div class="k">${T('yourContact')}</div><div class="who"><b>${esc(resp || 'Amane')}</b>${reach}</div></div></div>
<p class="it" style="font-size:12.5pt;margin:0 0 4mm">${nom ? T('hello', { nom }) : T('helloAnon')}</p><p>${T('progIntro')}</p>${h || '<p>—</p>'}<p class="it" style="margin-top:8mm;white-space:pre-line">${T('sign')}</p>`;
  return docShell({ lang: L, title: t(L, 'doc.prog'), body, legal: false, kind: t(L, 'doc.prog'), meta: period ? esc(period) : '', maison: M,
    short: { title: esc(t(L, 'doc.prog')), meta: period ? esc(period) : '' }, next: `${T('contProg')} ${L === 'AR' ? '←' : '→'}` });
}

