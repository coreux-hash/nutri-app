'use strict';
// v19.3.0 — page Menus et Atelier : modèle de carte et brouillon (02-adaptation.js), rendu de la maquette (01-rendu.js), garde-fous de migration.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const R = require('../assets/js/studio/01-rendu.js');
const AD = require('../assets/js/studio/02-adaptation.js');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

const line = (id, lane, kind, sourceId, name, more) => Object.assign({ id, lane, kind, sourceId, name, meta:'' }, more || {});
const menu = {
  id:'m1', title:'Journée <test> & "co"', category:'Quotidien', tags:'frais', objective:'Tenir', prep:'La veille.', origin:'saved', createdAt:'2026-11-01', updatedAt:'2026-12-01',
  lines:[line('a', 'breakfast', 'recipe', 'r1', 'Ancien nom'), line('b', 'lunch', 'recipe', 'r2', 'Salade'), line('c', 'lunch', 'recipe', 'r2', 'Salade'),
    line('d', 'snack', 'ingredient', 'i1', 'Avocat', { sourceOriginalId:'o1' }), line('e', 'dinner', 'note', '', 'Soupe du placard', { meta:'Note libre de composition' }),
    line('f', 'dinner', 'recipe', 'gone', 'Recette disparue'), line('g', 'dinner', 'recipe', 'r3', 'Soupe')]
};
const sources = { r1:{ name:'Omelette', thumb:'data:a' }, r2:{ name:'Salade', thumb:'data:b' }, r3:{ name:'Soupe', thumb:'data:c', absent:true }, i1:{ name:'Avocat, cru', thumb:'', soft:'#eee' } };
const resolve = l => sources[l.sourceId] || null;
const card = AD.toMenuCard(menu, { status:'missing', resolve });

test('modèle de carte menu : lecture seule, statut reçu de l’application, libellés de la maquette', () => {
  const before = JSON.stringify(menu);
  const c = AD.toMenuCard(menu, { status:'missing', resolve });
  assert.equal(JSON.stringify(menu), before, 'le menu lu n’est pas modifié');
  assert.equal(c.kind, 'm');
  assert.equal(c.name, menu.title);
  assert.deepEqual([c.cat, c.deep, c.soft], ['#5187C9', '#395F8D', '#d2deea'], 'Quotidien garde le bleu des menus');
  // v19.6.0 : une teinte par catégorie (décision du 28 décembre 2026) ; hors liste ou sans catégorie, teinte neutre.
  const tint = category => { const t = AD.toMenuCard(Object.assign({}, menu, { category }), { status:'draft', resolve }); return [t.cat, t.deep]; };
  assert.deepEqual(['Quotidien', 'Sport', 'Batch', 'Famille', 'Léger'].map(tint),
    [['#5187C9', '#395F8D'], ['#D36F45', '#9A4728'], ['#4E8B43', '#34652E'], ['#DDB545', '#A77F17'], ['#9D8DB7', '#705F89']]);
  assert.deepEqual([tint(''), tint('Perso'), tint('constructor'), tint(' LEGER ')], [['#B3A276', '#85754F'], ['#B3A276', '#85754F'], ['#B3A276', '#85754F'], ['#9D8DB7', '#705F89']]);
  assert.equal(AD.menuTone('Sport').soft, AD.mixWithCream('#D36F45', .26), 'teinte claire : règle des ingrédients');
  assert.deepEqual(AD.MENU_CATEGORIES.map(l => Object.keys(AD.MENU_TONES).includes(AD.norm(l))), [true, true, true, true, true], 'chaque catégorie de la liste a sa teinte');
  assert.equal(c.statusLabel, 'Source absente');
  assert.deepEqual(Object.values(AD.MENU_STATUS), ['Brouillon', 'Composé', 'À composer', 'Source absente']);
  assert.equal(AD.toMenuCard({ id:'x', title:'', lines:[] }, { status:'inconnu' }).status, 'draft', 'statut inattendu : Brouillon');
  assert.deepEqual(c.lanes, [true, true, true, true]);
  assert.equal(c.moments, 4);
  assert.equal(c.recipeCount, 5, 'comme la maquette : lignes de type recette, doublons compris');
  assert.deepEqual(c.kpis, [[4, 'Repas'], [5, 'Recettes'], [1, 'Ingréd.'], [1, 'Notes']]);
});

test('lignes : nom actuel de la source, source absente, doublon numéroté à l’affichage seulement', () => {
  const names = card.rows.map(r => r.name);
  assert.deepEqual(names, ['Omelette', 'Salade', 'Salade (2)', 'Avocat, cru', 'Soupe du placard', 'Recette disparue · source absente', 'Soupe · source absente']);
  assert.deepEqual(card.rows.map(r => r.lane), [0, 1, 1, 3, 2, 2, 2], 'ordre des moments : Matin, Midi, Soir, Snack');
  assert.deepEqual(card.rows.map(r => r.k), ['r', 'r', 'r', 'i', 'n', 'r', 'r']);
  assert.equal(card.rows[5].gone, true, 'recette supprimée : pas de « Voir »');
  assert.equal(card.rows[6].gone, false, 'recette dont un ingrédient manque : elle existe encore');
  assert.equal(card.rows[6].absent, true);
  assert.equal(menu.lines[2].name, 'Salade', 'la numérotation n’est pas écrite dans la ligne');
  const notes = AD.menuRows([line('1', 'lunch', 'note', '', 'Thé'), line('2', 'lunch', 'note', '', 'thé'), line('3', 'dinner', 'note', '', 'Thé')]);
  assert.deepEqual(notes.map(r => r.name), ['Thé', 'thé (2)', 'Thé'], 'même note deux fois dans un moment ; pas d’un moment à l’autre');
  assert.equal(AD.menuRows([line('1', 'brunch', 'note', '', 'x')])[0].lane, -1, 'moment inconnu : ligne gardée, non affichée');
  assert.deepEqual(AD.menuCovers(card.rows), ['data:a', 'data:b'], 'mosaïque : photos sans doublon, sans la recette à source absente');
});

test('filtres et tris de la page Menus', () => {
  const cards = [
    AD.toMenuCard({ id:'1', title:'Bravo', category:'Sport', lines:[line('a', 'lunch', 'recipe', 'r1', 'x')] }, { status:'complete', resolve }),
    AD.toMenuCard({ id:'2', title:'alpha', category:'Week-end', lines:[] }, { status:'draft' }),
    AD.toMenuCard({ id:'3', title:'Charlie', category:'', prep:'four', lines:[line('b', 'lunch', 'note', '', 'Crème brûlée')] }, { status:'incomplete' })
  ];
  assert.deepEqual(AD.menuFiltersOf(cards).map(f => f.label), ['Quotidien', 'Sport', 'Batch', 'Famille', 'Léger', 'Week-end', 'Brouillon', 'À composer', 'Source absente']);
  const ids = state => AD.filterSortMenus(cards, state).map(c => c.id);
  assert.deepEqual(ids({}), ['1', '2', '3'], 'ordre initial : celui reçu');
  assert.deepEqual(ids({ sort:1 }), ['2', '1', '3']);
  assert.deepEqual(ids({ sort:2 }), ['3', '1', '2']);
  assert.deepEqual(ids({ sort:3 })[0], '1');
  assert.deepEqual(ids({ filter:'c:Sport' }), ['1']);
  assert.deepEqual(ids({ filter:'s:draft' }), ['2']);
  assert.deepEqual(ids({ q:'creme brulee' }), ['3'], 'recherche de l’application : noms des lignes, sans accent');
  assert.deepEqual(ids({ q:'FOUR' }), ['3'], 'organisation comprise');
  assert.equal(AD.MENU_SORTS.length, 4);
});

test('brouillon de l’Atelier : copie, lignes, enregistrement', () => {
  const d = AD.menuDraft(menu, false);
  d.lines[0].lane = 'snack';
  assert.equal(menu.lines[0].lane, 'breakfast', 'le brouillon ne touche pas le menu lu');
  assert.equal(AD.menuDraft(menu, true).title, menu.title + ' (copie)');
  assert.equal(AD.menuDraft(menu, true).id, '');
  assert.deepEqual(AD.menuDraft(null, false), { id:'', title:'', category:'', tags:'', objective:'', prep:'', lines:[] });
  const draft = AD.menuDraft(menu, false), clean = AD.menuDraftKey(draft);
  assert.equal(AD.moveDraftLine(draft, 'e', 'lunch'), true);
  assert.equal(AD.moveDraftLine(draft, 'e', 'brunch'), false, 'moment inconnu refusé');
  assert.notEqual(AD.menuDraftKey(draft), clean, 'modification détectée');
  assert.equal(AD.duplicateDraftLine(draft, 'd', 'nouvelle'), 'nouvelle');
  assert.deepEqual(draft.lines.slice(3, 5).map(l => [l.id, l.sourceId, l.sourceOriginalId]), [['d', 'i1', 'o1'], ['nouvelle', 'i1', 'o1']], 'copie placée juste après, champs gardés');
  assert.equal(AD.setDraftNote(draft, 'e', '  Soupe maison '), true);
  assert.equal(AD.setDraftNote(draft, 'a', 'x'), false, 'seule une note s’édite');
  assert.equal(AD.setDraftNote(draft, 'e', '  '), false);
  assert.equal(AD.removeDraftLine(draft, 'nouvelle'), true);
  assert.equal(AD.timesInLane(draft, 'lunch', 'recipe', 'r2'), 2);
  const describe = l => ({ id:l.id, lane:l.lane, kind:l.kind, sourceId:l.sourceId, name:l.kind === 'note' ? l.name : 'NOM À JOUR', meta:'MÉTA', linked:true });
  const snap = AD.menuSnapshot(Object.assign(draft, { title:'  Titre  ' }), describe);
  assert.deepEqual(Object.keys(snap), ['title', 'category', 'tags', 'objective', 'prep', 'lines'], 'ce que lit l’ancien éditeur (getEditorSnapshot), sans identifiant');
  assert.equal(snap.title, 'Titre');
  assert.equal(snap.lines.length, 7);
  assert.equal(snap.lines[0].name, 'NOM À JOUR');
  assert.equal(snap.lines.find(l => l.id === 'e').name, 'Soupe maison');
  assert.equal(snap.lines.find(l => l.id === 'd').sourceOriginalId, 'o1', 'champ facultatif du contrat gardé');
  assert.equal(snap.lines.some(l => 'linked' in l || 'rank' in l), false, 'aucun champ d’affichage stocké');
  assert.equal(AD.checkMenu({ title:' ', lines:[] }), 'Rien à enregistrer. Donne un nom ou ajoute au moins une ligne liée.', 'texte de l’application');
  assert.equal(AD.checkMenu({ title:'', lines:[{}] }), '');
  assert.equal(AD.checkMenu({ title:'x', lines:[] }), '');
});

test('modèle d’inspiration : notes à remplacer, jamais de faux lien', () => {
  let n = 0;
  const seed = { id:'s', title:'Modèle', category:'Sport', lines:[{ id:'x', lane:'lunch', kind:'recipe', sourceId:'', name:'Bol', meta:'Inspiration' }, { id:'y', lane:'snack', kind:'ingredient', sourceId:'', name:' ', meta:'' }] };
  const d = AD.seedDraft(seed, () => 'n' + (++n));
  assert.deepEqual(d.lines, [{ id:'n1', lane:'lunch', kind:'note', sourceId:'', name:'Bol', meta:'Note libre' }]);
  assert.equal(d.id, '');
  assert.equal(d.title, 'Modèle');
});

test('bibliothèque de l’Atelier : 24 cartes, puis « Afficher davantage »', () => {
  const items = Array.from({ length:60 }, (_, i) => ({ id:'i' + i, name:i % 2 ? 'Crème ' + i : 'Riz ' + i, label:'Cat', tags:'' }));
  assert.equal(AD.menuCatalog(items, '', 0).shown.length, 24);
  assert.equal(AD.menuCatalog(items, '', 48).shown.length, 48);
  assert.deepEqual([AD.menuCatalog(items, 'creme', 24).shown.length, AD.menuCatalog(items, 'creme', 24).total], [24, 30]);
  assert.match(R.catalog(AD.menuCatalog(items, '', 24).shown.map(x => Object.assign({ k:'i' }, x)), 36), /data-a="zmore"[^>]*>Afficher davantage · 24</);
  assert.equal(R.catalog([], 0), '<p>Aucun résultat</p>');
});

test('rendu de la carte, du verso et de la fiche : balisage de la maquette, textes échappés', () => {
  const tile = R.menuTile(card, { flipped:false, inPack:false });
  assert.match(tile, /^<div style="--cat:#5187C9;--deep:#395F8D" class="flipcard" data-key="m:m1">/);
  // v19.3.1, retour du propriétaire : le recto ne porte plus le statut, le nombre de recettes ni les pastilles des moments.
  assert.equal(/class="tag st|class="lanes"|class="between"|recettes?</.test(tile.split('face back')[0]), false);
  // v19.4.7 : entre l'objectif et la catégorie, la mention puis le total du menu.
  assert.match(tile, /<span class="content"><strong title="[^"]*">[^<]*<\/strong><small>Tenir<\/small><small class="tcount"><\/small><span class="stats absent"><em>Pas de total<\/em><small>Aucune recette à compter dans ce menu\.<\/small><\/span><span class="tools">/);
  const withValues = l => { const s = sources[l.sourceId]; return s && l.kind === 'recipe' ? Object.assign({ nut:{ kcal:100.4, p:10, carbs:20.25, fat:5 } }, s) : s || null; };
  const counted = AD.toMenuCard(menu, { status:'missing', resolve:withValues });
  assert.deepEqual(counted.total, { kcal:301.20000000000005, p:30, carbs:60.75, fat:15, counted:3, lines:7 }, 'une part par recette, doublon compté deux fois ; source absente, ingrédient et note non comptés');
  assert.match(R.menuTile(counted, {}), /<small class="tcount">3 lignes sur 7 comptées · 1 part par recette<\/small><span class="stats partial"><b class="stat"><strong>301<\/strong><span>kcal<\/span><\/b>/);
  const whole = AD.toMenuCard({ id:'w', title:'Entier', lines:[line('a', 'lunch', 'recipe', 'r1', 'x')] }, { status:'complete', resolve:withValues });
  assert.match(R.menuTile(whole, {}), /<small class="tcount"><\/small><span class="stats"><b class="stat">/, 'total complet : aucune mention');
  assert.match(R.menuTile(AD.toMenuCard({ id:'v', title:'Vide', lines:[] }, { status:'draft' }), {}), /<em>Pas de total<\/em><small>Menu vide\.<\/small>/);
  assert.deepEqual(card.total, { kcal:0, p:0, carbs:0, fat:0, counted:0, lines:7 }, 'sans valeurs reçues, rien n’est compté');
  assert.match(tile, /<span class="mosaic">(<span class="cover"><span class="dish user"[^>]*><\/span><\/span>){2}<\/span>/);
  assert.equal(tile.includes('<test>'), false, 'nom échappé');
  assert.match(tile, /data-a="wpk:m:m1"/);
  assert.match(R.menuTile(AD.toMenuCard({ id:'v', title:'Vide', lines:[] }, { status:'draft' }), {}), /<span class="cover blank">.*Menu sans visuel<\/span>.*class="catcell"[^>]*>Menu<\/button>/);
  const verso = R.menuVerso(card);
  assert.match(verso, /<div class="brief">Source absente · 5 recettes · 4 moments<\/div><p>Matin · Midi · Soir · Snack<\/p>/);
  assert.match(verso, /<div><b>Midi<\/b><span>Salade, Salade \(2\)<\/span><\/div>/);
  assert.match(R.menuVerso(AD.toMenuCard({ id:'v', title:'Vide', lines:[] }, { status:'draft' })), /Brouillon · 0 recette · 0 moment<\/div><p><\/p>.*<div><b>Matin<\/b><span>—<\/span><\/div>/);
  assert.match(verso, /<div class="vbar"><div class="editbar">.*data-a="wedit:m:m1" class="primary"[^>]*>Modifier<.*data-a="wcopy:m:m1".*<div class="footbar">.*data-a="wdel:m:m1".*data-a="zfull:m:m1".*<\/div><\/div>$/);
  const record = R.menuRecord(card, { inPack:true });
  assert.match(record, /<h2 id="heading">Fiche complète<\/h2>/);
  assert.match(record, /<span class="tag st-missing">Source absente<\/span><h3>Matin<\/h3>/);
  assert.equal((record.match(/data-a="zlink:/g) || []).length, 5, '« Voir » : quatre recettes qui existent et l’ingrédient ; ni la note ni la recette supprimée');
  assert.match(record, /<h3>Organisation<\/h3><p>La veille\.<\/p>/);
  assert.match(record, /Retirer du paquet<\/button><button data-a="zprint"[^>]*>Imprimer<\/button><\/div>/);
  assert.equal(/zshareold|zexport|zlegacy/.test(record), false, 'v19.4.0 : les trois sorties de la v18 ont quitté la fiche');
  assert.match(record, /<button data-a="zback"[^>]*>Fermer<\/button><button data-a="zmodify:m:m1" class="primary"[^>]*>Ouvrir l’Atelier<\/button>/);
  assert.match(R.menuRecord(AD.toMenuCard({ id:'v', title:'Vide', lines:[] }, { status:'draft' }), {}), /(<h3>[A-Za-z]+<\/h3><p>Non renseigné<\/p>){4}/);
});

test('rendu de la page et de l’Atelier', () => {
  const page = R.menuPage({ layout:1, q:'a"b', filterIndex:2, sort:3, filters:AD.menuFiltersOf([]) }, AD.MENU_SORTS, [{ title:'Modèle <1>', category:'Sport' }]);
  assert.match(page, /<h1>Mes menus<\/h1>/);
  assert.match(page, /data-a="xnew:m"[^>]*>.*<span>Menu<\/span><\/button>/);
  assert.match(page, /<details class="ideas"><summary>Trouver l’inspiration<\/summary>.*<button data-a="zidea:0"[^>]*><span class="tag">Sport<\/span>Modèle &lt;1>/);
  assert.match(page, /placeholder="Rechercher un menu…" value="a&quot;b"/);
  assert.match(page, /<div class="book dense menus"><\/div>/);
  assert.match(page, /<option value="2" selected>Sport<\/option>/);
  const bench = R.workshop({ isNew:true, draft:AD.menuDraft(null, false), categories:AD.MENU_CATEGORIES });
  assert.match(bench, /^<section id="bench" class="studio"><div class="cap"><div><small>Nouveau menu<\/small><h2 id="studioHeading">Atelier de menu<\/h2>/);
  assert.match(bench, /<select data-f="category"><option value="" selected>Choisir<\/option><option value="Quotidien" >Quotidien<\/option>/, 'catégorie : liste de l’application');
  assert.match(bench, /data-a="wwipe"[^>]*>Vider<\/button><button data-a="wsave" class="primary"[^>]*>Enregistrer<\/button>/);
  assert.match(R.workshop({ isNew:false, draft:AD.menuDraft(menu, false), categories:AD.MENU_CATEGORIES }), /<small>Modifier le menu<\/small>/);
  const slots = R.slots(card.rows, { lane:1, open:4, fresh:1 });
  assert.equal((slots.match(/<section class="slot /g) || []).length, 4);
  assert.match(slots, /<section class="slot focused" data-slot="1">.*Midi <span class="counter">· 2<\/span>/);
  assert.match(slots, /<div class="item new" draggable="true" data-drag="row:1">/);
  assert.match(slots, /aria-expanded="true"[^>]*>⋯<\/button><div class="rowmenu"[^>]*><button data-a="wto:4:0"[^>]*>→ Matin<\/button><button data-a="wto:4:1"[^>]*>→ Midi<\/button><button data-a="wto:4:3"[^>]*>→ Snack<\/button><button data-a="weditnote:4"[^>]*>Éditer<\/button><button data-a="wdup:4"[^>]*>Dupliquer<\/button><button data-a="wdrop:4" class="danger"[^>]*>Retirer<\/button>/);
  // v19.5.0 : un seul bouton d'ajout par moment ; la carte vivante est la carte de menu ; le bloc « Ajouter au menu » remplace la bibliothèque.
  const empty = R.slots([], { lane:0, open:-1, fresh:-1 });
  assert.equal(/placeholder|＋ Ajouter/.test(empty), false);
  assert.equal((empty.match(/data-a="wchoose:/g) || []).length, 4);
  assert.match(bench, /<div class="board"><section class="panel"><div class="benchside"><div id="livecard"><\/div><div id="sidebox" class="addblock"><\/div><\/div><div class="benchmain">.*<div id="lanes" class="quad"><\/div><\/div><\/section><\/div>/);
  const live = R.liveCard(Object.assign({}, card, { name:'Menu sans titre' }), true, false);
  assert.match(live, /^<div class="book menus livebook bump" inert><div style="[^"]*" class="flipcard" data-key="m:m1">.*<strong title="Menu sans titre">Menu sans titre<\/strong>/);
  assert.equal(/data-a=/.test(live), false, 'carte vivante sans action');
  assert.match(R.liveCard(card, false, true), /^<div class="book menus livebook dense" inert>/);
  const block = R.sourcePanel({ tray:true, lane:2, note:false, noteText:'', editing:false, counts:{ r:3, i:0 } });
  assert.match(block, /^<section class="sourcePanel addblock"><div class="between"><h3>Ajouter au menu<\/h3><button data-a="wdone" class="bare"[^>]*>Fermer<\/button>.*<option value="2" selected>Soir<\/option>/);
  assert.match(block, /<div class="picklib"><button data-a="wlib:r" class="primary"[^>]*>.*<span class="grow">Recettes<\/span><b>3<\/b><\/button><button data-a="wlib:i" class="primary"[^>]*>.*<span class="grow">Ingrédients<\/span><\/button><button data-a="wsrc:n" class="plain"[^>]*><span class="grow">Note libre<\/span><\/button><\/div>/);
  assert.match(R.sourcePanel({ tray:false, lane:0, note:true, noteText:'a<b', editing:true, counts:{} }), /<textarea id="notepad"[^>]*>a&lt;b<\/textarea><\/label><div class="picklib"><button data-a="wnote" class="primary"[^>]*>Valider la note<\/button><button data-a="wsrc:r" class="plain"[^>]*>Annuler<\/button>/);
  // Cases à cocher des pages Recettes et Ingrédients pendant le choix pour un moment.
  assert.match(R.recipePage({ layout:0, q:'', catIndex:0, sort:0, categories:[], menuPick:'Choix <x>' }, ['a']), /<div class="pickbar"><b id="pickinfo" role="status">Choix &lt;x><\/b><button data-a="menuback" class="gold"[^>]*>.*Retour à l’Atelier<\/button><\/div>/);
  assert.equal(/pickbar/.test(R.recipePage({ layout:0, q:'', catIndex:0, sort:0, categories:[] }, ['a'])), false);
  assert.match(R.leaveWindow(), /Abandonner les modifications \?.*data-a="wstay".*data-a="wleave"/);
});

test('migration : écriture et suppression extraites sans changer la règle, rendu délégué, ancienne page conservée', () => {
  const engine = read('assets/js/ui/menus/02-menus-studio.js');
  assert.match(engine, /function persistMenu\(snap, menuId\)\{[\s\S]*?if \(!writeMenus\(list\)\) return \{ error: menuWriteErrorMessage\(\) \};\s*return menu;\s*\}/);
  assert.match(engine, /const menu = persistMenu\(snap, currentMenuId\);/, 'l’ancien éditeur passe par la même écriture');
  assert.match(engine, /function removeMenu\(id\)\{[\s\S]*?if \(stored\.state === 'unreadable' \|\| stored\.rejected > 0\) return \{ error: menuWriteErrorMessage\(\) \};/);
  assert.match(engine, /function deleteMenuById\(id\)\{\s*const result = removeMenu\(id\);/);
  assert.match(engine, /function renderSavedMenuCards\(\)\{[\s\S]*?const studio = studioView\(\);\s*if \(studio\) \{ studio\.refresh\(\); return; \}/);
  assert.match(engine, /function filterLibrary\(\)\{\s*const studio = studioView\(\);\s*if \(studio\) return studio\.refresh\(\);/);
  const page = read('assets/js/studio/07-page-menus.js');
  assert.match(page, /NM\.persistMenu\(AD\.menuSnapshot\(bench\.draft, NM\.describeLine\), bench\.origin\)/);
  assert.equal(/localStorage/.test(page), false, 'la page n’écrit jamais elle-même dans le stockage');
  assert.match(page, /window\.NutriMenus\.view = \{ active:true, refresh \};/);
  assert.match(page, /S\.leaveGuards\.push\(/);
  const html = read('index.html');
  ['btnSaveMeal', 'btnMenuStart', 'btnMealReset', 'menuCreateOverlay', 'menuDetailOverlay', 'menusLibraryGrid', 'btnOpenCreateMenu'].forEach(id => assert.match(html, new RegExp('id="' + id + '"'), id + ' conservé'));
  const order = ['02-adaptation.js', '01-rendu.js', '03-coque.js', '04-page-ingredients.js', '05-page-recettes.js', '06-fenetres-creation.js', '07-page-menus.js'].map(f => html.indexOf('assets/js/studio/' + f));
  assert.deepEqual([...order].sort((a, b) => a - b), order, 'ordre de chargement');
  assert.ok(html.indexOf('assets/js/ui/menus/02-menus-studio.js') < order[6], 'le module Menus est chargé avant sa page');
  const amend = read('assets/css/studio/amendements-maquette.css');
  // v19.4.7 : la carte du téléphone à toutes les largeurs en Collection ; en Compact, une seule rangée de boutons, le × à gauche.
  assert.match(amend, /\.book\.menus:not\(\.dense\) \.flipcard \.front\.tile\{min-height:0\}/);
  assert.match(amend, /@media\(min-width:501px\)\{\s*\.book\.menus:not\(\.dense\)\{grid-template-columns:repeat\(auto-fill,minmax\(min\(100%,300px\),1fr\)\)\}/);
  assert.match(amend, /\.book\.menus\.dense \.vbar\{display:grid;grid-template-columns:44px repeat\(3,minmax\(0,1fr\)\);gap:6px\}/);
  assert.match(amend, /\.book\.menus\.dense \.flipcard \.erase\{order:1\}/);
  assert.equal(/min-height:204px|min-height:300px/.test(amend), false, 'hauteurs de la v19.3.1 remplacées');
  // v19.4.8 : colonnes de 340 px au moins, carte plafonnée à 480 px là où une seule colonne tient (501 à 723 px).
  assert.match(amend, /\.book:not\(\.menus\):not\(\.dense\)\{grid-template-columns:repeat\(auto-fill,minmax\(min\(100%,340px\),1fr\)\)\}/);
  assert.match(amend, /\.book\.dense\{grid-template-columns:repeat\(auto-fill,minmax\(min\(100%,340px\),1fr\)\)\}/);
  assert.match(amend, /@media\(min-width:501px\) and \(max-width:723px\)\{\.book \.flipcard,\.grid\.compact \.flipcard\{width:100%;max-width:480px;justify-self:center\}\}/);
  const css = read('assets/css/studio/document.css');
  assert.match(css, /\[data-active-page="menus"\]/);
  assert.match(css, /#btnOpenCreateMenu/);
  const recipes = read('assets/js/studio/05-page-recettes.js');
  assert.match(recipes, /if\(shown\(\) && event\.target\.id === 'find'\)/, 'la page Recettes ne répond plus aux champs de la page Menus (mêmes identifiants)');
});
