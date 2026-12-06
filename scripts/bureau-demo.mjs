// Démo autonome du bureau du CRM : la vraie page crm/index.html, des données fictives et une API
// simulée dans la page (aucune requête ne part vers le serveur, rien n'est envoyé à un client).
//
//   node scripts/bureau-demo.mjs <dossier>            → <dossier>/index.html + fonds d'écran à côté
//   node scripts/bureau-demo.mjs <dossier> --inline   → un seul fichier, fonds d'écran intégrés
//
// Publiée sur amane.paris/bureau-demo/ depuis le dépôt AMANE-identite (site/public/bureau-demo/).
// Même origine que le vrai CRM : tout le stockage du navigateur est renommé « amane-demo.* »,
// et le service worker n'est pas installé, pour que la démo ne touche jamais aux données du CRM.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = process.argv[2];
const inline = process.argv.includes('--inline');
if (!out) { console.error('usage : node scripts/bureau-demo.mjs <dossier> [--inline]'); process.exit(1); }
const D = JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts/bureau-demo-donnees.json'), 'utf8'));
let html = fs.readFileSync(path.join(ROOT, 'crm/index.html'), 'utf8');
const FONDS = ['bureau-clair.jpg', 'bureau-sombre.jpg'];
const fond = f => inline ? 'data:image/jpeg;base64,' + fs.readFileSync(path.join(ROOT, 'site/img', f)).toString('base64') : f;

const shim = `<script>/* Démo : API Amane simulée dans la page (aucune donnée réelle, rien n'est envoyé) */
(function(){
var BASE=${JSON.stringify(D.base)},ACT=${JSON.stringify(D.activite)},HEALTH=${JSON.stringify(D.health)},SEED_AT=${Date.parse(D.seedAt)};
var TEAM={amel:'Amel',youssouf:'Youssouph',aziz:'Aziz',evan:'Evan'},ROLE={amel:'Relation client',youssouf:'Tech & flotte',aziz:'Contrats & conformité',evan:'Organisation & tâches'};
var KEY='amane-demo.donnees.v1',now=function(){return new Date().toISOString()};
function dayKey(d){return d.getFullYear()+'-'+(d.getMonth()+1)+'-'+d.getDate()}
function shiftAll(o,dt){if(typeof o==='string')return /^\\d{4}-\\d\\d-\\d\\dT\\d\\d:\\d\\d/.test(o)&&!isNaN(Date.parse(o))?new Date(Date.parse(o)+dt).toISOString():o;
  if(Array.isArray(o))return o.map(function(x){return shiftAll(x,dt)});
  if(o&&typeof o==='object'){var r={};for(var k in o)r[k]=shiftAll(o[k],dt);return r}return o}
function fresh(){
  var t0=new Date(),H=t0.getHours(),dt=Date.now()-SEED_AT-25*60000;
  var at=function(h,m,dd){var d=new Date(t0);d.setDate(d.getDate()+(dd||0));d.setHours(h,m||0,0,0);return d.toISOString()};
  var ago=function(min){return new Date(Date.now()-min*60000).toISOString()};
  var s={};for(var k in BASE)s[k]={};
  for(var k2 in BASE)BASE[k2].forEach(function(d){var o=shiftAll(d,dt);var id=o.id;delete o.id;s[k2][id]=o});
  s.clients.c4={nom:'Mme Haddad',tel:'+971 50 555 0188',statut:'habitue',pays:'Émirats arabes unis',langue:'EN',createdAt:ago(9000),updatedAt:ago(9000),updatedBy:'amel'};
  s.clients.c5={nom:'M. Rossi',tel:'+39 333 555 0142',statut:'prospect',pays:'Italie',langue:'IT',createdAt:ago(40),updatedAt:ago(40),updatedBy:'amel'};
  var M=function(o){o.createdAt=o.createdAt||ago(300);o.updatedAt=o.createdAt;o.updatedBy='amel';return o};
  s.missions={
    m1:M({titre:'Transfert CDG → Plaza Athénée',clientId:'c2',statut:'confirmee',service:'transfert',debut:ago(20),fin:new Date(Date.now()+50*60000).toISOString(),lieu:'Aéroport CDG T2',montant:450,vehiculeId:'classev'}),
    m2:M({titre:'Dîner au Ritz — G 63',clientId:'c1',statut:'confirmee',service:'location',debut:at(H+2,0),fin:at(H+5,0),lieu:'Place Vendôme',montant:1200,vehiculeId:'g63',programme:[{dt:at(H+2,45),type:'restaurant',lieu:'Ritz Paris'}]}),
    m5:M({titre:'Retour Orly — Mme Haddad',clientId:'c4',statut:'confirmee',service:'chauffeur',debut:at(H+4,15),fin:at(H+5,30),lieu:'Hôtel Lutetia',montant:380}),
    m3:M({titre:'Shopping avenue Montaigne',clientId:'c3',statut:'nouvelle',service:'chauffeur',debut:at(10,0,1),fin:at(18,0,1),montant:900}),
    m4:M({titre:'Week-end Deauville',clientId:'c1',statut:'proposition',service:'location',debut:at(9,0,2),fin:at(19,0,4),montant:3200,vehiculeId:'urus'}),
    m6:M({titre:'Ferrari 296 pour un anniversaire',clientId:'c5',statut:'nouvelle',service:'location',debut:at(11,0,3),fin:at(20,0,3),montant:1500,createdAt:ago(40)})};
  var T=function(o){o.createdAt=ago(200);o.updatedAt=o.createdAt;o.updatedBy='evan';o.par='evan';return o};
  s.taches={
    t1:T({titre:'Confirmer la table au Ritz pour Mme Laurent',resp:'amel',colonne:'encours',echeance:at(H+1,0)}),
    t2:T({titre:'Nettoyer l’Urus avant Deauville',resp:'youssouf',colonne:'afaire',echeance:at(18,0,1)}),
    t3:T({titre:'Contrat Deauville à faire signer',resp:'aziz',colonne:'avalider',urgent:true,echeance:at(12,0,1)}),
    t4:T({titre:'Fleurs en chambre pour Mme Haddad',resp:'evan',colonne:'afaire',echeance:at(H+3,0)}),
    t5:T({titre:'Rappeler M. Rossi pour la Ferrari',resp:'amel',colonne:'afaire',urgent:true,echeance:at(H+1,30)}),
    t6:T({titre:'Plein de la Classe V',resp:'youssouf',colonne:'fait',faitAt:ago(60),faitPar:'youssouf'})};
  s.partenaires={};s.rapports={};
  return {day:dayKey(t0),store:s,del:[],act:shiftAll(ACT,dt),user:'amel',out:false};
}
var st=null;try{st=JSON.parse(localStorage.getItem(KEY)||'null')}catch(e){}
if(!st||st.day!==dayKey(new Date())){st=fresh();try{Object.keys(localStorage).forEach(function(k){if(/^amane-demo\\.srv/.test(k))localStorage.removeItem(k)})}catch(e){}}
function save(){try{localStorage.setItem(KEY,JSON.stringify(st))}catch(e){}}
save();
function res(code,obj){return Promise.resolve(new Response(JSON.stringify(obj),{status:code,headers:{'content-type':'application/json'}}))}
function put(col,id,body,by){var o=JSON.parse(JSON.stringify(body||{}));delete o.id;var t=now();o.updatedAt=t;o.updatedBy=by||st.user;if(!o.createdAt)o.createdAt=t;(st.store[col]=st.store[col]||{})[id]=o;st.del=st.del.filter(function(d){return !(d.c===col&&d.id===id)});return t}
function uid(){return 'demo'+Date.now().toString(36)+Math.random().toString(36).slice(2,6)}
var REPLIES=['Parfait, merci beaucoup !','Très bien, à tout à l’heure.','Perfect, thank you so much.','Merci, c’est noté.'];
var realFetch=window.fetch.bind(window);
window.fetch=function(input,init){
  var url=typeof input==='string'?input:(input&&input.url)||'';
  try{var u=new URL(url,location.href);if(u.origin===location.origin)url=u.pathname+u.search}catch(e){}
  if(url.indexOf('/api/')!==0)return realFetch(input,init);
  var m=((init&&init.method)||'GET').toUpperCase(),body=null;try{body=init&&init.body?JSON.parse(init.body):null}catch(e){}
  var p=url.split('?')[0],q=new URLSearchParams(url.split('?')[1]||'');
  if(p==='/api/auth/me')return st.out?res(401,{error:'unauthenticated'}):res(200,{user:{id:st.user,nom:TEAM[st.user],role:ROLE[st.user]}});
  if(p==='/api/auth/login'){var who=body&&TEAM[body.userId]?body.userId:'amel';if(!body||!/^\\d{4,8}$/.test(String(body.pin||'')))return res(401,{error:'bad_pin',message:'Code à 4 chiffres minimum (démo : n’importe lesquels).'});st.user=who;st.out=false;save();return res(200,{user:{id:who,nom:TEAM[who],role:ROLE[who]}})}
  if(p==='/api/auth/logout'){st.out=true;save();return res(200,{ok:true})}
  if(p==='/api/health')return res(200,HEALTH);
  if(p==='/api/activity')return res(200,{items:st.act.slice(0,+q.get('limit')||15)});
  if(p==='/api/sync'){var since=q.get('since')||'',ch={},dl={};
    for(var c in st.store){var arr=[];for(var id in st.store[c]){var d=st.store[c][id];if(!since||String(d.updatedAt||'')>since){var o=Object.assign({id:id},d);arr.push(o)}}if(arr.length)ch[c]=arr}
    st.del.forEach(function(x){if(x.t>since)(dl[x.c]=dl[x.c]||[]).push(x.id)});
    return res(200,{now:now(),changes:ch,deleted:dl,compteurs:st.cpt||{}})}
  var dm=p.match(/^\\/api\\/doc\\/([^/]+)\\/(.+)$/);
  if(dm){var col=decodeURIComponent(dm[1]),did=decodeURIComponent(dm[2]);
    if(m==='PUT'){var t=put(col,did,body);save();return res(200,{ok:true,updatedAt:t})}
    if(m==='DELETE'){if(st.store[col])delete st.store[col][did];st.del.push({c:col,id:did,t:now()});save();return res(200,{ok:true})}}
  if(p==='/api/counter'){st.cpt=st.cpt||{};var k=(body&&body.key)||'x';st.cpt[k]=(st.cpt[k]||0)+1;save();return res(200,{n:st.cpt[k]})}
  if(p==='/api/whatsapp/read'){var cv=st.store.conversations[body&&body.convId];if(cv){cv.unread=0;cv.updatedAt=now();save()}return res(200,{ok:true})}
  if(p==='/api/whatsapp/send'){var cid=body&&body.convId,cv2=st.store.conversations[cid];if(!cv2)return res(404,{error:'not_found'});
    var txt=body.text||(body.template?'Modèle : relance':''),mid='wamid.DEMO'+uid(),t2=now();
    put('messages',mid,{convId:cid,dir:'out',type:body.template?'template':'text',text:txt,at:t2,status:'envoye',by:st.user});
    Object.assign(cv2,{lastAt:t2,lastText:txt,lastDir:'out',lastOutAt:t2,updatedAt:t2});save();
    setTimeout(function(){var t3=now(),r=REPLIES[Math.floor(Math.random()*REPLIES.length)],rid='wamid.DEMOIN'+uid();
      put('messages',rid,{convId:cid,dir:'in',type:'text',text:r,at:t3,status:'recu',by:'client'},'whatsapp');
      Object.assign(cv2,{lastAt:t3,lastText:r,lastDir:'in',lastInAt:t3,unread:(+cv2.unread||0)+1,updatedAt:t3});save()},5000);
    return res(200,{ok:true,id:mid})}
  if(p==='/api/ai')return res(503,{error:'ia_off',message:'Assistant non disponible dans la démo.'});
  return res(200,{ok:true});
};
window.__amaneDemoReset=function(){try{Object.keys(localStorage).forEach(function(k){if(/^amane-demo\\./.test(k))localStorage.removeItem(k)})}catch(e){}location.reload()};
})();
</script>
`;

const badge = `<style>.demo-pill{position:fixed;left:calc(12px + env(safe-area-inset-left,0px));bottom:calc(12px + env(safe-area-inset-bottom,0px));z-index:9999;pointer-events:none;font:500 12px/1 Jost,system-ui,sans-serif;letter-spacing:.04em;padding:7px 11px;border-radius:999px;background:rgba(21,17,15,.82);color:#F6F1E8}</style><div class="demo-pill" aria-hidden="true">Démo · données fictives</div>`;

const remplacer = (avant, apres) => {
  if (!html.includes(avant)) throw new Error('repère introuvable dans crm/index.html : ' + avant);
  html = html.split(avant).join(apres);
};
remplacer('<title>Amane CRM</title>', '<meta charset="utf-8">\n<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">\n<meta name="robots" content="noindex,nofollow">\n<title>Amane Bureau démo</title>\n<meta name="claude:viewport-fit-sides" content="cover">');
FONDS.forEach(f => remplacer(`url(/img/${f})`, `url(${fond(f)})`));
// Pas de base claude.ai : la page prend le chemin « serveur », ici simulé par la page elle-même.
remplacer('const C=window.claude;', 'const C=null;');
// Ni service worker ni manifeste : ceux de /crm/ appartiennent au vrai CRM.
remplacer('function pwa(){', 'function pwa(){return;');
// Stockage du navigateur à part (amane.paris est aussi l'origine du vrai CRM). « amane.paris » reste tel quel.
html = html.replace(/(['"`])amane\.(?!paris)/g, '$1amane-demo.');
const i = html.indexOf('<script>/* @amane-docs:debut');
if (i < 0) throw new Error('repère du premier script introuvable');
html = html.slice(0, i) + shim + badge + '\n' + html.slice(i);
if (/(['"`])amane\.(?!paris)/.test(html.slice(0, i + shim.length))) throw new Error('clé de stockage non renommée');

fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'index.html'), html);
if (!inline) FONDS.forEach(f => fs.copyFileSync(path.join(ROOT, 'site/img', f), path.join(out, f)));
console.log(`démo écrite dans ${out} (${(html.length / 1024).toFixed(0)} Ko${inline ? ', fonds intégrés' : ''})`);
