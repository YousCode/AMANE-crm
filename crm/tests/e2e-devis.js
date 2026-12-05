// Devis premium du CRM historique : gabarit A4 partagé (window.AmaneDocs, packages/shared), éditeur au niveau du
// back-office (sections, précisions, échéancier, reprise de l'exemple D-2026-0003, aperçu), bandeau « Exemple »
// pour Amel et Youssouph, fiche client « Société », ancien devis sans les nouveaux champs. Téléphone 390 px.
const {chromium}=require('playwright');const path=require('path');const fs=require('fs');
const html0=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const HOOK="Object.defineProperty(window,'DR',{get:()=>DR});Object.assign(window,{S,openDrawer,save,dvTotals,fmtE2});";
if(!html0.includes('boot();\n})();'))throw new Error('ancre de test introuvable');
const html=html0.replace('boot();\n})();','boot();\n'+HOOK+'\n})();');const mock=fs.readFileSync(path.join(__dirname,'mock.js'),'utf8');
const VP='<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">';
const res=[];const ok=(n,c,info)=>{res.push((c?'PASS ':'FAIL ')+n+(info!==undefined&&info!==''&&!c?' — '+info:''))};
const Y=new Date().getFullYear();
/* Montants au format fr-FR : espaces fines insécables → espaces simples pour comparer. */
const sp=s=>String(s||'').replace(/[\u00a0\u202f]/g,' ');

(async()=>{const b=await chromium.launch();const errs=[];let p;
// Affichage classique : ce parcours vérifie les devis ; le bureau a son propre test (apps/api/test/legacy-crm.test.js).
const open=async(w,h)=>{const ctx=await b.newContext({viewport:{width:w,height:h}});await ctx.addInitScript(()=>{try{localStorage.setItem('amane.bureau.v1',JSON.stringify({off:true}))}catch(_){}});const pg=await ctx.newPage();
  pg.on('pageerror',e=>errs.push(e.message));pg.on('console',m=>{if(m.type()==='error'&&!/Failed to load resource/.test(m.text()))errs.push('console '+m.text())});
  await pg.route('**/*',r=>{const u=r.request().url();if(u.startsWith('http://crm.test/'))return r.fulfill({body:'<!doctype html><meta charset=utf-8>'+VP+'<script>'+mock+'</script>'+html,contentType:'text/html; charset=utf-8'});if(u.includes('fonts.g'))return r.fulfill({body:'',contentType:'text/css'});return r.abort()});
  await pg.goto('http://crm.test/');await pg.waitForTimeout(1100);return pg};
try{
p=await open(1440,900);
const W=ms=>p.waitForTimeout(ms||300);const go=async h=>{await p.evaluate(h=>location.hash=h,h);await W(400)};
const store=c=>p.evaluate(c=>Object.entries(window.__store[c]||{}).map(([id,d])=>({id,...d})),c);
const chg=async(sel,v)=>{await p.fill(sel,v);await p.$eval(sel,e=>e.dispatchEvent(new Event('change',{bubbles:true})));await W(120)};
const who=async id=>{await p.evaluate(()=>{const b=document.querySelector('#meBtn');b&&b.click()});await W(200);await p.click(`[data-who="${id}"]`);await W(300)};
if(await p.isVisible('#whoM')){await p.click('[data-who="amel"]');await W()}

// 1. Paquet partagé présent
ok('window.AmaneDocs injecté (devisDoc, EXEMPLE_DEVIS)',await p.evaluate(()=>!!(window.AmaneDocs&&AmaneDocs.devisDoc&&AmaneDocs.EXEMPLE_DEVIS.lignes.length===22)));

// 2. Bandeau « Exemple » : Amel, aperçu, PDF, fermeture mémorisée par personne
await go('salon');
ok('bandeau Exemple visible pour Amel sur l’accueil',await p.isVisible('[data-testid="exemple-banner"]')&&(await p.textContent('[data-testid="exemple-banner"]')).includes('Nouveau modèle de devis : D-2026-0003 (site premium & CRM)'));
const pdf=await p.getAttribute('[data-testid="exemple-pdf"]','href');ok('« Voir le PDF » → /app/exemples/devis-exemple-D-2026-0003.pdf',/\/app\/exemples\/devis-exemple-D-2026-0003\.pdf$/.test(pdf),pdf);
await p.click('[data-act="ex-open"]');await W(500);
const exDoc=sp(await p.evaluate(()=>(document.getElementById('dvPrevF')||{}).srcdoc||''));
ok('« Ouvrir l’exemple » : aperçu du devis D-2026-0003 (sections, 16 500 € TTC)',await p.isVisible('#dvPrev')&&exDoc.includes('D-2026-0003')&&exDoc.includes('Cadrage')&&exDoc.includes('16 500,00')&&exDoc.includes('class="sec"'),String(exDoc.length));
await p.keyboard.press('Escape');await W(200);ok('Échap ferme l’aperçu',!(await p.isVisible('#dvPrev')));
await p.click('[data-testid="exemple-fermer"]');await W(300);
ok('bandeau fermé, mémorisé pour Amel',!(await p.isVisible('[data-testid="exemple-banner"]'))&&!!(await p.evaluate(()=>localStorage.getItem('amane.exemple.D-2026-0003.vu.amel'))));
await go('planning');await go('salon');ok('reste fermé au retour sur l’accueil',!(await p.isVisible('[data-testid="exemple-banner"]')));
await who('youssouf');await go('salon');ok('bandeau visible pour Youssouph',await p.isVisible('[data-testid="exemple-banner"]'));
await who('aziz');await go('salon');ok('pas de bandeau pour Aziz',!(await p.isVisible('[data-testid="exemple-banner"]')));
await go('planning');await p.evaluate(()=>{localStorage.removeItem('amane.exemple.D-2026-0003.vu.amel')});await who('amel');await go('salon');
ok('bandeau seulement sur l’accueil',await p.isVisible('[data-testid="exemple-banner"]'));await go('planning');ok('… pas sur le planning',!(await p.isVisible('[data-testid="exemple-banner"]')));

// 3. Client professionnel : bloc « Société (facturation pro) »
await p.evaluate(()=>save('clients',{id:'cpro',nom:'Claire Martin',tel:'+33 6 12 34 56 78',email:'claire@lumiere.fr',langue:'FR',statut:'client',responsable:'amel'}));await W(300);
await p.evaluate(()=>openDrawer('client','cpro'));await W(400);
ok('fiche client : bloc Société replié quand vide',await p.$eval('[data-fold="societe"]',d=>!d.open));
await p.click('[data-fold="societe"] summary');await W(150);
await p.fill('#f_societe','Maison Lumière SAS');await p.fill('#f_forme','SAS');await p.fill('#f_siren','8123');await p.fill('#f_adresse','12 rue de la Paix, 75002 Paris');await p.fill('#f_tvaIntra','FR12812345678');
await p.click('[data-act="save"]');await W(500);
ok('SIREN invalide refusé (9 chiffres)',!(await store('clients')).find(c=>c.id==='cpro').societe&&(await p.textContent('#toast')).includes('SIREN'));
await p.fill('#f_siren','812 345 678');await p.click('[data-act="save"]');await W(500);
let cl=(await store('clients')).find(c=>c.id==='cpro');ok('société enregistrée (raison sociale, forme, SIREN, adresse, TVA)',cl.societe==='Maison Lumière SAS'&&cl.forme==='SAS'&&cl.siren==='812 345 678'&&cl.tvaIntra==='FR12812345678',JSON.stringify(cl));
await p.click('[data-act="close"]');await W(300);

// 4. Nouveau devis : section, ligne avec précision, échéancier 30 / 70
await p.evaluate(()=>save('missions',{id:'m1',titre:'Séjour Lumière',clientId:'cpro',service:'conciergerie',debut:'2030-06-10T10:00',fin:'2030-06-12T18:00',statut:'proposition',responsable:'amel',montant:'',devis:null,programme:[],taches:[],commissions:[]}));await W(300);
await p.evaluate(()=>openDrawer('mission','m1','devis'));await W(400);
ok('tiroir élargi pour le devis',await p.evaluate(()=>document.getElementById('drawer').getBoundingClientRect().width>700));
await p.click('[data-act="dv-new"]');await W(300);
ok('en-tête : objet, réf., nature, délai, validité',await p.isVisible('#f_devis_objet')&&await p.isVisible('#f_devis_ref')&&await p.isVisible('#f_devis_nature')&&await p.isVisible('#f_devis_delai')&&await p.isVisible('#f_devis_validite'));
ok('blocs repliables fermés quand vides',await p.$$eval('#drawer details.fold',ds=>ds.length===5&&ds.every(d=>!d.open)));
await p.fill('#f_devis_objet','Séjour sur mesure & conciergerie');await p.fill('#f_devis_ref','Lumière');await p.fill('#f_devis_nature','Organisation de séjour');await p.fill('#f_devis_delai','3 jours');await p.fill('#f_devis_validite','20');
await p.click('[data-testid="dv-add-section"]');await W();
ok('« + Section » : intertitre A ajouté après la ligne et focalisé',await p.evaluate(()=>document.activeElement&&document.activeElement.dataset.k==='devis.lignes.1.d')&&(await p.textContent('[data-testid="dv-s-1"] .dvs-n'))==='A');
await p.fill('[data-k="devis.lignes.1.d"]','Organisation');
ok('une section précédée de lignes libres ne monte pas',await p.$eval('[data-testid="dv-s-1"] [data-act="dv-up"]',e=>e.disabled));
await p.click('[data-testid="dv-l-0"] [data-act="dv-down"]');await W();
ok('descendre la ligne sous la section : la section passe en tête, la ligne devient A1',(await p.inputValue('[data-k="devis.lignes.0.d"]'))==='Organisation'&&(await p.textContent('[data-testid="dv-l-1"] .dvr-n'))==='A1');
await p.fill('[data-k="devis.lignes.1.d"]','Conciergerie privée — 3 jours');await chg('[data-k="devis.lignes.1.q"]','3');await p.selectOption('[data-k="devis.lignes.1.u"]','jour');await chg('[data-k="devis.lignes.1.pu"]','1000');
await p.click('[data-testid="dv-l-1"] [data-act="dv-note"]');await W();
ok('« Précision » s’ouvre sous la ligne, focalisée',await p.evaluate(()=>document.activeElement&&document.activeElement.dataset.k==='devis.lignes.1.note'));
await p.fill('[data-k="devis.lignes.1.note"]','Accueil, réservations et assistance 24 h/24.');
await p.click('[data-testid="dv-add-ligne"]');await W();await p.fill('[data-k="devis.lignes.2.d"]','Transferts aéroport');await p.fill('[data-k="devis.lignes.2.q"]','2');await p.selectOption('[data-k="devis.lignes.2.u"]','trajet');await p.fill('[data-k="devis.lignes.2.pu"]','150');await W(150);
ok('totaux en direct : ligne, sous-total de section, TTC',(await p.textContent('[data-lt="2"]')).replace(/\s/g,'')==='300,00€'&&(await p.textContent('[data-st="0"]')).replace(/\s/g,'')==='3300,00€'&&(await p.textContent('#dvTot')).replace(/\s/g,'').includes('3960,00€'),await p.textContent('#dvTot'));
await p.click('[data-testid="dv-l-2"] [data-act="dv-dup"]');await W();ok('dupliquer une ligne',(await p.$$('#drawer .dvr')).length===3&&(await p.inputValue('[data-k="devis.lignes.3.d"]'))==='Transferts aéroport');
await p.click('[data-testid="dv-l-3"] [data-act="dv-del"]');await W();ok('supprimer une ligne',(await p.$$('#drawer .dvr')).length===2);
await p.click('[data-fold="ech"] summary');await W(150);await p.click('[data-testid="ech-30-70"]');await W();
const em=await p.$$eval('#drawer .dve-m',x=>x.map(e=>e.textContent.replace(/\s/g,'')));
ok('échéancier 30 / 70 : montants TTC par échéance',em.length===2&&em[0]==='1188,00€TTC'&&em[1]==='2772,00€TTC',JSON.stringify(em));
await chg('[data-k="devis.echeancier.1.pct"]','60');ok('alerte quand le total ≠ 100 %',(await p.textContent('#dvEchMsg')).includes('il manque 10 %'));
await chg('[data-k="devis.echeancier.1.pct"]','70');ok('… et plus d’alerte à 100 %',(await p.textContent('#dvEchMsg')).includes('Total 100 %'));
await p.click('[data-fold="inclus"] summary');await W(100);await p.click('[data-act="dv-li-add"][data-l="inclus"]');await W();await p.fill('[data-k="devis.inclus.0"]','Chauffeur et véhicule');
await p.click('[data-fold="plan"] summary');await W(100);await p.click('[data-act="dv-pl-add"]');await W();await p.fill('[data-k="devis.planning.0.quoi"]','Accueil au Bourget');
await p.click('[data-act="save"]');await W(800);
let m1=(await store('missions')).find(m=>m.id==='m1');const dv1=m1.devis;
ok('devis enregistré : section, ligne avec précision, échéancier 30/70, en-tête',dv1.numero===`D-${Y}-0001`&&dv1.lignes.length===3&&dv1.lignes[0].type==='section'&&dv1.lignes[0].d==='Organisation'&&dv1.lignes[1].note==='Accueil, réservations et assistance 24 h/24.'&&!('type' in dv1.lignes[1])&&JSON.stringify(dv1.echeancier.map(e=>e.pct))==='[30,70]'&&dv1.objet==='Séjour sur mesure & conciergerie'&&dv1.validite===20&&dv1.inclus[0]==='Chauffeur et véhicule'&&dv1.planning[0].quand==='Jour 1',JSON.stringify(dv1).slice(0,400));
ok('montant de la demande = TTC du devis',Math.abs(+m1.montant-3960)<0.01,String(m1.montant));
ok('blocs remplis ouverts après enregistrement',await p.$eval('[data-fold="ech"]',d=>d.open)&&!(await p.$eval('[data-fold="exclus"]',d=>d.open)));
await p.click('[data-act="dv-dl"][data-doc="devis"]');await W(300);
const doc=sp(await p.evaluate(n=>window.__saved[n]||'',`devis-D-${Y}-0001.html`));
ok('document : gabarit partagé (sections A, ligne A1, précision, sous-total)',doc.includes('<tr class="sec" data-s="A">')&&doc.includes('<span class="no">A1</span>')&&doc.includes('Accueil, réservations et assistance 24 h/24.')&&doc.includes('3 300,00'),String(doc.length));
ok('document : échéancier 30 % / 70 % avec montants',doc.includes('Échéancier de paiement')&&doc.includes('1 188,00')&&doc.includes('2 772,00'));
ok('document : objet, nature, délai, réf., validité 20 jours, inclus, planning',doc.includes('Séjour sur mesure')&&doc.includes('Organisation de séjour')&&doc.includes('3 jours')&&doc.includes('Lumière')&&doc.includes('Devis valable 20 jours')&&doc.includes('Chauffeur et véhicule')&&doc.includes('Accueil au Bourget'));
ok('document : client pro (raison sociale, SIREN) et maison (SIREN + RCS Paris séparés)',doc.includes('Maison Lumière SAS')&&doc.includes('SIREN 812 345 678')&&doc.includes('133 180 562 RCS Paris')&&!doc.includes('RCS Paris RCS'));
ok('document : parchemin et cachet de cire du CRM',doc.includes('cachet-cire.png')&&doc.includes('feTurbulence'));
await p.click('[data-testid="dv-apercu"]');await W(500);const pv=sp(await p.evaluate(()=>(document.getElementById('dvPrevF')||{}).srcdoc||''));
ok('aperçu dans la page (même document)',await p.isVisible('#dvPrev')&&pv.includes('<span class="no">A1</span>')&&(await p.textContent('#dvPrev .dvprev-t')).includes(`D-${Y}-0001`));
await p.click('[data-act="dvp-close"]');await W(200);

// 5. Reprise du devis exemple : confirmation avant d'écraser, structure copiée sans numéro ni statut
await p.click('[data-testid="dv-rep-btn"]');await W();
const first=await p.$eval('#dvRepL .dv-ri',e=>e.dataset.src);ok('reprise : l’exemple D-2026-0003 proposé en premier',first==='__exemple');
await p.fill('#dvRepQ','lumiere');await W(200);ok('recherche dans les devis existants',(await p.$$('#dvRepL .dv-ri')).length===0||(await p.$$eval('#dvRepL .dv-ri',x=>x.every(e=>e.dataset.src!=='m1'))));
await p.fill('#dvRepQ','');await W(200);
await p.click('[data-testid="rep-__exemple"]');await W();ok('confirmation avant de remplacer les lignes',await p.isVisible('[data-testid="rep-ok"]')&&(await p.textContent('.dv-rc')).includes('les 2 lignes actuelles'));
await p.click('[data-testid="rep-ok"]');await W(400);
ok('exemple repris : 22 lignes, total 16 500 € TTC, numéro conservé',(await p.$$('#drawer .dvr')).length===18&&(await p.$$('#drawer .dvs')).length===4&&(await p.textContent('#dvTot')).replace(/\s/g,'').includes('16500,00€')&&(await p.textContent('#dvNum')).includes(`D-${Y}-0001`));
await p.click('[data-act="save"]');await W(800);m1=(await store('missions')).find(m=>m.id==='m1');
ok('enregistré : 16 500 € TTC, échéancier 30/40/30, statut et numéro inchangés',Math.abs(+m1.montant-16500)<0.01&&JSON.stringify(m1.devis.echeancier.map(e=>e.pct))==='[30,40,30]'&&m1.devis.numero===`D-${Y}-0001`&&m1.devis.statut==='brouillon'&&m1.devis.objet==='Séjour sur mesure & conciergerie',JSON.stringify([m1.montant,m1.devis.numero,m1.devis.statut]));
await p.click('[data-act="close"]');await W(300);
await p.evaluate(()=>save('missions',{id:'m2',titre:'Nouveau site',clientId:'cpro',service:'conciergerie',debut:'2030-07-01T10:00',fin:'2030-07-01T18:00',statut:'nouvelle',responsable:'amel',devis:null,programme:[],taches:[],commissions:[]}));await W(300);
await p.evaluate(()=>openDrawer('mission','m2','devis'));await W(400);
await p.click('[data-testid="dv-rep-btn"]');await W();await p.click('[data-testid="rep-__exemple"]');await W(400);
ok('sans devis : reprise directe de l’exemple (16 500 € TTC, sans numéro)',(await p.textContent('#dvTot')).replace(/\s/g,'').includes('16500,00€')&&(await p.textContent('#dvNum')).includes('attribué'));
await p.click('[data-act="save"]');await W(800);const m2=(await store('missions')).find(m=>m.id==='m2');
ok('numéro suivant attribué, aucun champ de l’exemple hors structure',m2.devis.numero===`D-${Y}-0002`&&m2.devis.statut==='brouillon'&&m2.devis.date===await p.evaluate(()=>{const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`})&&!m2.devis.shareToken&&!m2.devis.objet&&Math.abs(+m2.montant-16500)<0.01,JSON.stringify([m2.devis.numero,m2.devis.date]));
await p.click('[data-act="close"]');await W(300);

// 6. Ancien devis sans les nouveaux champs : affichage et document inchangés
await p.evaluate(()=>save('missions',{id:'m3',titre:'Urus — week-end',clientId:'cpro',service:'location',vehiculeId:'urus',debut:'2030-05-01T10:00',fin:'2030-05-03T10:00',statut:'confirmee',responsable:'aziz',montant:2400,acompte:0,paiement:'non',devis:{numero:'D-2025-0042',statut:'envoye',date:'2025-06-01',lignes:[{d:'Lamborghini Urus SE',q:2,u:'jour',pu:1000}],remise:0,tva:20,paiements:[]},programme:[],taches:[],commissions:[]}));await W(300);
await p.evaluate(()=>openDrawer('mission','m3','devis'));await W(400);
ok('ancien devis : ligne numérotée 1, total 2 400 € TTC, blocs fermés',(await p.textContent('[data-testid="dv-l-0"] .dvr-n'))==='1'&&(await p.textContent('#dvTot')).replace(/\s/g,'').includes('2400,00€')&&await p.$$eval('#drawer details.fold',ds=>ds.every(d=>!d.open)));
await p.click('[data-act="dv-dl"][data-doc="devis"]');await W(300);const old=sp(await p.evaluate(()=>window.__saved['devis-D-2025-0042.html']||''));
ok('ancien devis : document correct (sans section ni échéancier, validité 15 jours)',old.includes('Lamborghini Urus SE')&&old.includes('2 400,00')&&!old.includes('class="sec"')&&!old.includes('Échéancier')&&old.includes('Devis valable 15 jours'),String(old.length));
await p.click('[data-act="save"]');await W(700);const m3=(await store('missions')).find(m=>m.id==='m3');
ok('ancien devis ré-enregistré sans champ parasite',JSON.stringify(m3.devis.lignes)==='[{"d":"Lamborghini Urus SE","q":2,"u":"jour","pu":1000}]'&&!('echeancier' in m3.devis)&&!('validite' in m3.devis)&&!('objet' in m3.devis),JSON.stringify(m3.devis));
await p.click('[data-act="close"]');await W(300);

// 7. Contrôles avant enregistrement
await p.evaluate(()=>openDrawer('mission','m1','devis'));await W(400);
await chg('[data-k="devis.echeancier.2.pct"]','10');await p.click('[data-act="save"]');await W(500);
ok('échéancier ≠ 100 % : enregistrement refusé avec un message clair',(await p.textContent('#toast')).includes('Les échéances totalisent 80 %')&&(await store('missions')).find(m=>m.id==='m1').devis.echeancier[2].pct===30);
await p.click('[data-act="close"]');await W(300);

// 8. Facture émise : lignes figées
await p.evaluate(()=>openDrawer('mission','m3','devis'));await W(400);await p.click('[data-act="dv-facture"]');await W(900);
ok('facture émise : lignes et en-tête figés, pas de reprise ni de blocs',await p.$eval('[data-k="devis.lignes.0.d"]',e=>e.disabled)&&await p.$eval('#f_devis_objet',e=>e.disabled)&&!(await p.$('[data-testid="dv-rep-btn"]'))&&!(await p.$('#drawer details.fold'))&&!(await p.$('[data-act="dv-up"]')));
await p.click('[data-act="dv-dl"][data-doc="facture"]');await W(300);const fac=await p.evaluate(()=>Object.entries(window.__saved).find(([k])=>/^facture-F-/.test(k))||['','']);
ok('facture téléchargée au gabarit partagé',fac[1].includes('<h1>Facture</h1>')&&fac[1].includes('Lamborghini Urus SE'),fac[0]);
await p.click('[data-act="close"]');await W(300);

// 9. Téléphone 390 px : pas de débordement, actions par « … »
const m=await open(390,844);await m.waitForTimeout(200);if(await m.isVisible('#whoM')){await m.click('[data-who="youssouf"]');await m.waitForTimeout(300)}
await m.evaluate(()=>save('missions',{id:'mm',titre:'Mobile',service:'conciergerie',debut:'2030-07-01T10:00',fin:'2030-07-01T18:00',statut:'nouvelle',responsable:'youssouf',devis:null,programme:[],taches:[],commissions:[]}));await m.waitForTimeout(300);
await m.evaluate(()=>openDrawer('mission','mm','devis'));await m.waitForTimeout(400);await m.click('[data-testid="dv-rep-btn"]');await m.waitForTimeout(200);await m.click('[data-testid="rep-__exemple"]');await m.waitForTimeout(400);
await m.click('[data-fold="ech"] summary').catch(()=>{});await m.waitForTimeout(200);
const ov=await m.evaluate(()=>{const b=document.querySelector('#drawer .dr-b');const bad=[];document.querySelectorAll('#drawer .dr-b *').forEach(e=>{const r=e.getBoundingClientRect();if(r.width&&(r.right>innerWidth+1||r.left<-1))bad.push(e.className||e.tagName)});return {sw:b.scrollWidth,cw:b.clientWidth,doc:document.documentElement.scrollWidth,bad:bad.slice(0,5)}});
ok('390 px : devis rempli sans débordement',ov.sw<=ov.cw&&ov.doc<=390&&!ov.bad.length,JSON.stringify(ov));
ok('390 px : actions repliées derrière « … »',!(await m.isVisible('[data-testid="dv-l-1"] [data-act="dv-up"]'))&&await m.isVisible('[data-testid="dv-l-1"] [data-act="dv-menu"]'));
await m.click('[data-testid="dv-l-1"] [data-act="dv-menu"]');await m.waitForTimeout(150);
ok('390 px : « … » ouvre Monter, Descendre, Dupliquer, Supprimer',await m.isVisible('[data-testid="dv-l-1"] [data-act="dv-down"]')&&(await m.textContent('[data-testid="dv-l-1"] .dv-acts')).includes('Dupliquer'));
await m.click('[data-testid="dv-l-1"] [data-act="dv-down"]');await m.waitForTimeout(250);
ok('390 px : descendre garde le menu sur la ligne déplacée',(await m.inputValue('[data-k="devis.lignes.2.d"]'))==='Atelier de cadrage et cahier des charges'&&await m.isVisible('[data-testid="dv-l-2"] [data-act="dv-up"]'));
await m.click('[data-testid="dv-apercu"]');await m.waitForTimeout(400);ok('390 px : aperçu plein écran',await m.isVisible('#dvPrev iframe')&&await m.evaluate(()=>document.documentElement.scrollWidth<=390));
}catch(e){ok('exception',false,e.message.split('\n')[0])}
ok('0 erreur JS',errs.length===0,errs.slice(0,3).join(' | '));
console.log(res.join('\n'));console.log(`${res.filter(x=>x.startsWith('PASS')).length}/${res.length} PASS`);await b.close();process.exit(res.some(x=>x.startsWith('FAIL'))?1:0)})();
