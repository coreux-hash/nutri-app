'use strict';
// v19.4.0 — page Échanges, Paquet et réception : sélection et synthèse (02-adaptation.js), rendu (01-rendu.js), garde-fous.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const R = require('../assets/js/studio/01-rendu.js');
const AD = require('../assets/js/studio/02-adaptation.js');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('paquet du Studio -> sélection de l’application', () => {
  const keys = new Set(['i:ing_1', 'r:rec:avec:deux-points', 'm:m1', 'x:rien', 'i:']);
  assert.deepEqual(AD.packSelection(keys), [{ type:'ingredient', id:'ing_1' }, { type:'recipe', id:'rec:avec:deux-points' }, { type:'menu', id:'m1' }]);
  assert.deepEqual(AD.packCounts(keys), { i:2, r:1, m:1 });
  assert.deepEqual(AD.packLinked({ menus:['m1'], recipes:['rec:avec:deux-points', 'r2'], ingredients:['ing_1', 'i2', 'i3'] }, keys), ['r:r2', 'i:i2', 'i:i3'], 'cartes liées : ce que l’application ajoute à la sélection');
  assert.deepEqual(AD.packLinked(null, keys), []);
});

test('nom proposé, nom de fichier et synthèse', () => {
  assert.equal(AD.packAutoTitle(['Tarte'], { i:0, r:1, m:0 }, '2026-12-28'), 'Tarte', 'une seule carte : son nom, comme « Partager la carte »');
  assert.equal(AD.packAutoTitle(['A', 'B', 'C'], { i:1, r:1, m:1 }, '2026-12-28'), 'Paquet NutriApp 2026-12-28 — 1 menu + 1 recette + 1 ingrédient');
  assert.equal(AD.packAutoTitle(['A', 'B'], { i:2, r:0, m:0 }, '2026-12-28'), 'Paquet NutriApp 2026-12-28 — 2 ingrédients');
  assert.equal(AD.packFileName('', '2026-12-28', { recipes:2, ingredients:5, menus:0 }), 'nutriapp-paquet-2026-12-28-2r-5i.json', 'sans menu : nom de l’export par sélection de l’application');
  assert.equal(AD.packFileName('semaine', '2026-12-28', { recipes:2, ingredients:5, menus:1 }), 'nutriapp-paquet-semaine-2026-12-28-1m-2r-5i.json');
  assert.equal(AD.packSummary({ menus:1, recipes:2, ingredients:5 }, 5, '4 Ko', 0), 'Le paquet contiendra 1 menu, 2 recettes et 5 ingrédients (dont 5 cartes liées) · ≈ 4 Ko.');
  assert.equal(AD.packSummary({ ingredients:1 }, 0, '1 Ko', 0), 'Le paquet contiendra 1 ingrédient · ≈ 1 Ko.');
  assert.equal(AD.packSummary({ recipes:1, ingredients:1 }, 1, '1 Ko', 2), 'Le paquet contiendra 1 recette et 1 ingrédient (dont 1 carte liée) · ≈ 1 Ko. Attention : 2 sources introuvables dans l’app, non incluses.');
});

test('liste « Choisir les cartes » : recherche sans accent et catégorie', () => {
  const items = [{ name:'Crème brûlée', categoryLabel:'Desserts', tags:'four' }, { name:'Riz', categoryLabel:'Féculents' }, { name:'Flan', categoryLabel:'Desserts' }, { name:'Sans', categoryLabel:'' }];
  assert.deepEqual(AD.exchangeCategories(items), ['Desserts', 'Féculents']);
  assert.deepEqual(AD.exchangeItems(items, { q:'creme', cat:'' }).map(x => x.name), ['Crème brûlée']);
  assert.deepEqual(AD.exchangeItems(items, { q:'FOUR' }).map(x => x.name), ['Crème brûlée']);
  assert.deepEqual(AD.exchangeItems(items, { q:'', cat:'Desserts' }).map(x => x.name), ['Crème brûlée', 'Flan']);
  assert.equal(AD.exchangeItems(items, {}).length, 4);
});

test('texte reçu : messages de l’application', () => {
  assert.deepEqual(AD.parsePackText('  '), { ok:false, error:'Zone JSON vide.' });
  assert.deepEqual(AD.parsePackText('abc'), { ok:false, error:'JSON invalide.' });
  assert.deepEqual(AD.parsePackText(' {"a":1} '), { ok:true, value:{ a:1 } });
  assert.equal(AD.packRefusal({ meta:{ schema:'exchange.v1' } }), null);
  assert.equal(AD.packRefusal({ meta:{ schema:'menu.v1' } }).status, 'Ce JSON menu.v1 ne contient pas toutes les dépendances nécessaires.');
  const backup = AD.packRefusal({ meta:{ schema:'backup.v3' } });
  assert.equal(backup.kind, 'backup');
  assert.equal(backup.status, 'Ce fichier est une sauvegarde complète (backup.v3), pas un paquet de cartes.');
});

test('aperçu de l’application -> rapport affiché', () => {
  const label = t => ({ ingredient:'Ingrédient', recipe:'Recette', menu:'Menu' })[t] || t;
  const rep = AD.importReport({ ok:true, title:'Semaine', createdBy:'Camille', message:'Bon appétit', counts:{ ingredients:5, recipes:2, menus:1 },
    report:{ errors:[], warnings:['1 recette…'] }, conflicts:[{ type:'recipe', name:'Tarte' }], missing:[{ type:'ingredient', id:'ing_x' }] }, label);
  assert.equal(rep.ok, true);
  assert.equal(rep.count, 8);
  assert.deepEqual(rep.words, ['1 menu', '2 recettes', '5 ingrédients']);
  assert.deepEqual(rep.conflicts, ['Recette Tarte → copie créée']);
  assert.deepEqual(rep.missing, ['Ingrédient ing_x']);
  const bad = AD.importReport({ ok:false, report:{ errors:['Paquet vide.'] } }, label);
  assert.deepEqual([bad.ok, bad.count, bad.errors, bad.title], [false, 0, ['Paquet vide.'], 'Pack NutriApp']);
  assert.equal(AD.importReport(null).ok, false);
});

test('cartes d’un paquet reçu : menus, recettes, ingrédients ; les sources du menu sont cherchées dans le paquet', () => {
  const pack = { payload:{
    ingredients:[{ id:'i1', name:'Avocat', category:'Légumes', kcal:160, p:2, carbs:9, fat:15 }],
    recipes:[{ id:'r1', name:'Salade', parts:2, thumbDataUrl:'data:image/png;base64,AAA', rows:[{ ingredientId:'i1', ingredientName:'Avocat', qty:100, unit:'g' }] }],
    menus:[{ id:'m1', title:'Midi', lines:[{ id:'a', lane:'lunch', kind:'recipe', sourceId:'r1', name:'Salade' }, { id:'b', lane:'dinner', kind:'recipe', sourceId:'r9', name:'Absente' }] }, null]
  } };
  const before = JSON.stringify(pack);
  const cards = AD.packCards(pack);
  assert.equal(JSON.stringify(pack), before, 'le paquet reçu n’est pas modifié');
  assert.deepEqual(cards.map(c => c.kind + ':' + c.name), ['m:Midi', 'r:Salade', 'i:Avocat']);
  assert.deepEqual(cards[0].covers, ['data:image/png;base64,AAA']);
  assert.deepEqual(cards[0].rows.map(r => r.name), ['Salade', 'Absente · source absente']);
  assert.deepEqual([cards[1].parts, cards[1].count], [2, 1]);
  assert.deepEqual([cards[2].kcal, cards[2].fat], [160, 15]);
  assert.deepEqual(AD.packCards({}), []);
  assert.deepEqual(AD.packCards(null), []);
});

test('rendu de la page, du panneau, de la visionneuse et de la fenêtre de réception', () => {
  // v19.4.1 : plus de liste propre à la page ; trois boutons vers la bibliothèque, vignettes dans « Mon paquet ».
  const page = R.exchangePage({ counts:{ i:2, r:0, m:1 } });
  assert.match(page, /^<div class="heading between"><div><div class="eyebrow">Paquets et sauvegardes<\/div><h1>Échanges<\/h1><\/div><\/div><div class="exchange"><section><h2>Choisir les cartes<\/h2><p class="pickhelp">/);
  assert.match(page, /<div class="picklib" id="picklib"><button data-a="wpick:i" class="primary"[^>]*>.*<span class="grow">Ingrédients<\/span><b>2<\/b><\/button><button data-a="wpick:r"[^>]*>.*<span class="grow">Recettes<\/span><\/button><button data-a="wpick:m"[^>]*>.*<span class="grow">Menus<\/span><b>1<\/b><\/button><\/div><\/section><section class="send" id="sendpanel"><\/section><\/div>/);
  assert.equal(/sendlist|sendquery|sendcat|wsendall|wsendtype/.test(page), false, 'la bibliothèque n’est plus redessinée dans la page');
  assert.equal(/Démonstration|Simul|Maquette/.test(page), false, 'textes de prototype retirés');
  ['wimportfile', 'wimportpaste', 'wbackup', 'warchive'].forEach(a => assert.match(page, new RegExp('data-a="' + a + '"')));
  assert.equal(R.exchangePick({}).includes('<b>'), false);
  const ing = { id:'i<1', name:'Avocat & co', categoryLabel:'Légumes', soft:'#eee', thumb:'' };
  // Code conservé, hors de l'écran depuis la v19.4.1.
  assert.match(R.exchangeList([ing], key => key === 'i:i<1'), /^<button class="hit on" aria-pressed="true" data-a="wsend:i:i&lt;1">/);
  assert.equal(R.exchangeList([], () => false), '<p>Aucun résultat</p>');
  const empty = R.exchangePanel({ cards:[], linked:[], missing:[], meta:{}, autoTitle:'', summary:'', status:'' });
  assert.match(empty, /^<div class="between"><h2>Mon paquet<\/h2><b>0 carte<\/b><\/div><p>Ton paquet est vide\. Choisis des cartes dans la bibliothèque : elles se déposent ici\.<\/p>/);
  assert.equal(/wseal|packmeta|shelf/.test(empty), false);
  const other = { kind:'r', id:'r1', name:'Tarte', categoryLabel:'Desserts', thumb:'' };
  // v19.4.2 : une petite croix retire la vignette, après confirmation dans la vignette ; plus de carte « mise de côté ».
  const full = R.exchangePanel({ cards:[ing, other], asking:'r:r1', linked:['Riz'], missing:['Courge'], meta:{ title:'T"', sender:'Moi', message:'<m>', open:true }, autoTitle:'Auto', summary:'Synthèse', status:'' });
  assert.match(full, /<b>2 cartes<\/b><\/div><div class="shelf"><div class="vig on" title="Avocat &amp; co">/);
  assert.match(full, /<span class="grow"><b>Avocat &amp; co<\/b><small>ingrédient<\/small><\/span><button data-a="wunsend:i:i&lt;1" class="mark" aria-label="Retirer Avocat &amp; co du paquet">/);
  assert.match(full, /<div class="vig on ask" title="Tarte"><span class="grow"><b>Retirer \?<\/b><small>Tarte<\/small><\/span><span class="askrow"><button data-a="wunsendyes:r:r1" aria-label="Oui, retirer Tarte du paquet"><svg[^>]*>.*<\/svg><\/button><button data-a="wunsendno:r:r1" aria-label="Non, garder Tarte"><svg[^>]*>.*<\/svg><\/button><\/span><\/div><\/div>/);
  assert.equal(/>(Retirer|Garder|Oui|Non)<\/button>/.test(full), false, 'les deux réponses sont des symboles, sans texte');
  assert.equal(/asidehelp|wasideclear|vig off|aria-pressed/.test(full), false);
  assert.match(full, /<details class="packmeta" open><summary>Nom et message<\/summary>/);
  assert.match(full, /<input data-p="title" value="T&quot;" placeholder="Auto">/);
  assert.match(full, /<textarea data-p="message"[^>]*>&lt;m><\/textarea>/);
  assert.match(full, /<p id="packsummary">Synthèse<\/p><button data-a="wseal" class="gold full"[^>]*>.*Télécharger le paquet<\/button><button data-a="wcopypack" class="full"[^>]*>Copier JSON<\/button>/);
  assert.match(full, /<details><summary>Cartes liées · 1<\/summary><p>Riz<\/p>.*<p>Source absente · Courge<\/p>$/);
  // « Retour Échanges » sur les pages de la bibliothèque, seulement pendant le choix.
  assert.match(R.recipePage({ layout:0, q:'', catIndex:0, sort:0, categories:[], pick:true }, AD.SORTS), /<button data-a="packback" class="gold"[^>]*>.*Retour Échanges<\/button>/);
  assert.equal(R.recipePage({ layout:0, q:'', catIndex:0, sort:0, categories:[] }, AD.SORTS).includes('packback'), false);
  const menu = AD.toMenuCard({ id:'m', title:'Midi', lines:[{ id:'a', lane:'lunch', kind:'note', name:'x' }] }, { status:'' });
  assert.match(R.packetWindow(menu, { index:0, total:3 }), /<h2 id="heading">Carte 1 sur 3<\/h2>.*<div class="packet" style="--tone:#c2d8ff">.*<h2>Midi<\/h2><b>Menu<\/b><span class="lanes"><span>Midi<\/span><\/span><\/div><div class="row"><button data-a="wnext" class="primary grow"/);
  assert.match(R.packetWindow(Object.assign({ kind:'i', kcal:160, p:2, carbs:9, fat:15 }, ing), { index:2, total:3 }), /Carte 3 sur 3.*--tone:#c8edaa.*<b>Ingrédient · 100 g<\/b><span class="stats">.*data-a="wprevious".*<button data-a="wviewdone" class="primary grow"[^>]*>Retour au paquet reçu</);
  assert.match(R.packetWindow({ kind:'r', id:'r', name:'Tarte', parts:4, count:3, thumb:'' }, { index:1, total:3 }), /<b>Recette · 4 parts · 3 ingrédients<\/b><\/div>/, 'recette reçue : pas de valeurs calculées hors de la bibliothèque');
  const report = AD.importReport({ ok:true, title:'T', createdBy:'Camille', message:'M', counts:{ ingredients:1 }, report:{ errors:[], warnings:['W<'] }, conflicts:[{ type:'x', name:'N' }], missing:[] });
  const win = R.importWindow({ step:'preview', source:'f.json', report, status:'S', busy:false });
  assert.match(win, /<h2 id="heading">Recevoir un paquet<\/h2>/);
  assert.match(win, /<small>Paquet reçu · f\.json<\/small><b>T<\/b><span>De la part de Camille<\/span><p>M<\/p>/);
  assert.match(win, /<div class="notice warnbox"><b>À contrôler<\/b><ul><li>W&lt;<\/li><\/ul><\/div><div class="notice "><b>Conflits de noms<\/b>/);
  assert.match(win, /<p class="say" role="status">S<\/p><button data-a="wimportview" class="full"[^>]*>Voir les cartes · 1<\/button><button data-a="wimportapply" class="primary full">Ajouter à ma bibliothèque · 1 carte<\/button>$/);
  const refused = R.importWindow({ step:'preview', report:AD.importReport({ ok:false, report:{ errors:['Paquet vide.'] } }), status:'Paquet refusé' });
  assert.match(refused, /<div class="notice bad"><b>Bloquant<\/b>.*<p class="warn" role="status">Paquet refusé<\/p><button data-a="wimportapply" class="primary full" disabled>Ajouter à ma bibliothèque<\/button>$/);
  assert.match(R.importWindow({ step:'preview', report, busy:true }), /data-a="wimportapply" class="primary full" disabled>/);
  assert.match(R.importWindow({ step:'paste', text:'<x>', status:'JSON invalide.' }), /<textarea id="packtext"[^>]*>&lt;x><\/textarea><\/label><p class="warn" role="status">JSON invalide\.<\/p><button data-a="wimportcheck"/);
  assert.match(R.importWindow({ step:'paste', refusal:AD.packRefusal({ meta:{ schema:'backup.v2' } }) }), /data-a="wtobackup"[^>]*>Ouvrir dans la sauvegarde</);
  assert.match(R.importWindow({ step:'done', done:'Cartes ajoutées : 1 ingrédient(s).' }), /<b>Import terminé<\/b><p>Cartes ajoutées : 1 ingrédient\(s\)\.<\/p>.*<button data-a="close" class="primary full"[^>]*>Terminer<\/button>$/);
});

test('migration : import extrait sans changer la règle, page branchée sur l’application, anciennes fenêtres conservées', () => {
  const engine = read('assets/js/features/shared/02-card-exchange.js');
  assert.match(engine, /async function applyPack\(pack, hooks\)\{[\s\S]*?const blocked = importBlockedMessage\(\);\s*if\(blocked\) return \{ ok:false, blocked:true, error:blocked \};[\s\S]*?return importPack\(pack, \{ mode:"add_copy" \}\);\s*\}/);
  assert.match(engine, /applyPack, downloadJSON, copyText, slug, typeLabel, readSender, writeSender/);
  const page = read('assets/js/studio/08-page-echanges.js');
  assert.equal(/localStorage|importPack\(/.test(page), false, 'la page ne lit ni n’écrit le stockage et n’importe pas elle-même');
  ['X.resolveDependencies(', 'X.exportCardPack(', 'X.buildImportPreview(', 'X.applyPack(', 'X.downloadJSON(', 'validateExchangePack', 'detectImportKind'].forEach(call => assert.ok(page.includes(call), call));
  assert.match(page, /S\.registerPage\('system',/);
  const html = read('index.html');
  ['pageSystem', 'btnOpenExport', 'btnSystemImportFile', 'btnOpenExchangeImport', 'btnOpenBackup', 'btnOpenArchive', 'exchangeShareOverlay', 'exchangeImportOverlay', 'backupOverlay', 'archiveOverlay', 'exportOverlay'].forEach(id => assert.match(html, new RegExp('id="' + id + '"'), id + ' conservé'));
  assert.ok(html.indexOf('assets/js/studio/07-page-menus.js') < html.indexOf('assets/js/studio/08-page-echanges.js'));
  assert.ok(html.indexOf('assets/js/features/shared/02-card-exchange.js') < html.indexOf('assets/js/studio/08-page-echanges.js'));
  assert.match(read('assets/css/studio/document.css'), /\[data-active-page="system"\]/);
  assert.match(read('assets/js/studio/03-coque.js'), /case 'packback':\s*case 'zexchange':/);
  assert.match(page, /S\.packPicking = true;/);
  assert.match(page, /show\(\)\{ status = ''; asking = ''; S\.packPicking = false; paintPage\(\); \}/);
  // Les fiches ne proposent plus les sorties de la v18 ; les quatre pages sont celles du Studio.
  const render = read('assets/js/studio/01-rendu.js');
  assert.equal(/B\('zshareold|B\('zexport|B\('zlegacy/.test(render), false);
});
