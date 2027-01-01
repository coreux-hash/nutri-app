'use strict';
// v19.1.0 — page Recettes : modèle de carte (02-adaptation.js), rendu de la maquette (01-rendu.js), garde-fous de migration.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const R = require('../assets/js/studio/01-rendu.js');
const AD = require('../assets/js/studio/02-adaptation.js');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

const recipe = {
  id:'r_1', name:'Soupe <maison> & "pain"', categoryId:'soupes', tags:'hiver, simple', parts:4, cookedWeight:1200, prepTime:'35', prep:'Cuire.\nMixer.',
  thumbDataUrl:'', rows:[{ ingredientId:'a', ingredientName:'Courge', qty:800, unit:'g' }, { ingredientId:'', ingredientName:'', qty:0, unit:'g' }, { ingredientId:'b', ingredientName:'Œuf', qty:2, unit:'piece' }]
};
const ctx = {
  theme:{ main:'#5187C9', deep:'#2F5C99' }, categoryLabel:'Soupes', totals:{ totK:1002.6, totP:30.44, totG:120, totL:20.08 }, missing:[],
  lines:[{ ingredientId:'a', name:'Courge', thumb:'', text:'200 g' }, { ingredientId:'b', name:'Œuf', thumb:'', text:'0,5 pièce' }], suivi:true
};
const card = AD.toRecipeCard(recipe, ctx);

test('modèle de carte recette : valeurs par part, règles de l’ancienne liste, aucun champ du contrat modifié', () => {
  const before = JSON.stringify(recipe);
  const c = AD.toRecipeCard(recipe, ctx);
  assert.equal(JSON.stringify(recipe), before, 'la recette lue n’est pas modifiée');
  assert.equal(c.kind, 'r');
  assert.equal(c.parts, 4);
  assert.equal(c.count, 2, 'une ligne sans identifiant ni nom ne compte pas');
  assert.equal(c.prepTime, '35 min', 'un nombre seul est en minutes');
  assert.equal(AD.prepLabel('1 h 10'), '1 h 10');
  assert.equal(AD.prepLabel(''), '');
  assert.ok(Math.abs(c.kcal - 250.65) < 1e-9 && Math.abs(c.p - 7.61) < 1e-9 && c.carbs === 30 && Math.abs(c.fat - 5.02) < 1e-9);
  assert.deepEqual(c.total, { kcal:1002.6, p:30.44, carbs:120, fat:20.08 });
  assert.deepEqual([c.cat, c.deep, c.soft], ['#5187C9', '#2F5C99', '#ffdfca']);
  assert.equal(c.thumb, '');
  assert.equal(AD.toRecipeCard({ id:'x', name:'A', thumbDataUrl:'data:image/png;base64,AAAA', rows:[] }, {}).thumb, 'data:image/png;base64,AAAA');
  assert.equal(AD.toRecipeCard({ id:'x', name:'A', thumbDataUrl:'nutriimg:abc', rows:[] }, {}).thumb, '', 'une référence d’image non résolue n’est pas affichée');
  const bare = AD.toRecipeCard({ id:'x', name:'A' }, {});
  assert.deepEqual([bare.parts, bare.count, bare.categoryId, bare.kcal, bare.cat, bare.suivi], [1, 0, 'autre', 0, AD.DEFAULT_TONE.main, true]);
  assert.equal(AD.toRecipeCard({ id:'x', parts:0 }, {}).parts, 1, 'jamais de division par zéro');
});

test('recherche, filtres et tris de la maquette', () => {
  const mk = (id, name, cat, label, p, kcal, thumb, tags) => AD.toRecipeCard({ id, name, categoryId:cat, tags, parts:1, thumbDataUrl:thumb ? 'data:image/png;base64,A' : '', rows:[] }, { categoryLabel:label, totals:{ totK:kcal, totP:p } });
  const cards = [mk('1', 'Velouté', 'soupes', 'Soupes', 4, 150, true, 'hiver'), mk('2', 'Crêpes', 'petit_dej', 'Petit Déj', 9, 300, false, 'dimanche'), mk('3', 'Bœuf braisé', 'autre', 'Autre', 30, 420, false, '')];
  const ids = state => AD.filterSortRecipes(cards, Object.assign({ q:'', cat:'', sort:0 }, state)).map(c => c.id);
  assert.deepEqual(ids({}), ['1', '2', '3'], 'ordre initial');
  assert.deepEqual(ids({ sort:1 }), ['3', '2', '1'], 'nom');
  assert.deepEqual(ids({ sort:2 }), ['3', '2', '1'], 'protéines décroissantes');
  assert.deepEqual(ids({ sort:3 }), ['1', '2', '3'], 'calories croissantes');
  assert.deepEqual(ids({ q:'VELOUTE' }), ['1'], 'accents et casse ignorés');
  assert.deepEqual(ids({ q:'boeuf' }), ['3'], 'œ lu comme oe');
  assert.deepEqual(ids({ q:'petit d' }), ['2'], 'catégorie');
  assert.deepEqual(ids({ q:'dimanche' }), ['2'], 'étiquette');
  assert.deepEqual(ids({ cat:'soupes' }), ['1']);
  assert.deepEqual(ids({ cat:AD.NO_PHOTO }), ['2', '3']);
  assert.deepEqual(AD.recipeCategoriesOf(cards).map(c => c.label), ['Autre', 'Petit Déj', 'Soupes']);
  assert.deepEqual([AD.stepPortion(1, 1), AD.stepPortion(1, -1), AD.stepPortion(.5, -1), AD.stepPortion(999, 1), AD.stepPortion(7.5, 0)], [1.5, .5, .5, 999, 1]);
});

test('recto : tuile de la maquette (carte entière cliquable, photo ou « Sans photo », valeurs par part, catégorie, paquet)', () => {
  const html = R.tile(card, {});
  assert.match(html, /^<div style="--cat:#5187C9;--deep:#2F5C99" class="flipcard" data-key="r:r_1"><div class="flipper"><div class="face front tile" data-a="wflip:r:r_1">/);
  assert.match(html, /<span class="cover blank"><svg[^>]*>.*<\/svg>Sans photo<\/span>/);
  assert.match(html, /<strong title="Soupe &lt;maison> &amp; &quot;pain&quot;">Soupe &lt;maison> &amp; &quot;pain&quot;<\/strong><small>4 parts · 2 ingrédients · 35 min<\/small>/);
  assert.match(html, /<strong>251<\/strong><span>kcal<\/span>.*<strong>7,6<\/strong><span>P · g<\/span>.*<strong>30<\/strong><span>G · g<\/span>.*<strong>5<\/strong><span>L · g<\/span>/);
  assert.match(html, /<button class="catcell" style="--tone:#ffdfca" data-a="wflip:r:r_1" aria-label="Soupes\. Retourner la carte [^"]*">Soupes<\/button>/);
  assert.match(html, /data-a="wpk:r:r_1" class="icon " aria-label="Ajouter au paquet"/);
  assert.match(html, /<div class="tile face back" style="--tone:#ffdfca" inert><\/div><\/div><\/div>$/, 'verso vide tant que la carte n’est pas retournée');
  assert.match(R.tile(card, { inPack:true }), /data-a="wpk:r:r_1" class="icon on" aria-label="Retirer du paquet"/);
  const photo = R.tile(AD.toRecipeCard(Object.assign({}, recipe, { thumbDataUrl:'data:image/png;base64,AAAA' }), ctx), {});
  assert.match(photo, /<span class="cover"><span class="dish user" style="background-image:url\(data:image\/png;base64,AAAA\)"><\/span><\/span>/);
  const missing = R.tile(AD.toRecipeCard(recipe, Object.assign({}, ctx, { missing:['Courge'] })), {});
  assert.match(missing, /<span class="stats absent"><em>Source absente<\/em><small>Valeurs nutritionnelles absentes : complète ta recette\.<\/small><\/span>/);
  assert.equal(/kcal/.test(missing), false, 'pas de valeurs quand un ingrédient manque');
});

test('verso : résumé de la maquette, quantités par part dans l’unité saisie, actions', () => {
  const html = R.tile(card, { flipped:true });
  assert.match(html, /class="flipcard flipped"/);
  assert.match(html, /<div class="face front tile" data-a="wflip:r:r_1" inert>/);
  assert.match(html, /<div class="vbody" role="button" tabindex="0" aria-label="Retour au recto de [^"]*"><h3>[^<]*&lt;maison>[^<]*<\/h3><div class="brief">4 parts · 2 ingrédients<\/div><p>Courge, Œuf<\/p>/);
  assert.match(html, /<div class="summaryLines"><div><span>Courge<\/span><b>200 g<\/b><\/div><div><span>Œuf<\/span><b>0,5 pièce<\/b><\/div><\/div>/);
  assert.match(html, /data-a="wedit:r:r_1" class="primary" >Modifier<\/button><button data-a="wcopy:r:r_1" class="duplicate" >Copier<\/button>/);
  assert.match(html, /data-a="wdel:r:r_1" class="erase"/);
  assert.match(html, /data-a="zfull:r:r_1" class="vfiche"/);
  const many = Object.assign({}, card, { lines:['a', 'b', 'c', 'd', 'e', 'f'].map(name => ({ name, text:'1 g' })) });
  const verso = R.recipeVerso(many);
  assert.match(verso, /<p>a, b, c \+3<\/p>/);
  assert.equal((verso.match(/<div><span>/g) || []).length, 4);
  assert.match(verso, /<small>\+ 2 autres ingrédients<\/small>/);
});

test('fiche complète : réglage des parts de la maquette, totaux de la v18, boutons, lien vers l’ingrédient', () => {
  const lines = [{ ingredientId:'a', name:'Courge', thumb:'', text:'300 g' }, { ingredientId:'', name:'Épice perdue', thumb:'', text:'1 g' }];
  const html = R.recipeRecord(card, { portion:1.5, lines, inPack:false });
  assert.match(html, /<h2 id="heading">Fiche complète<\/h2>/);
  assert.match(html, /<h2>Soupe &lt;maison> &amp; &quot;pain&quot;<\/h2><p>Soupes · hiver, simple · 35 min<\/p><div id="serving">/);
  assert.match(html, /<b>Quantités pour 1,5 parts<\/b><div class="row"><button data-a="zminus" class="icon"[^>]*>−<\/button><button data-a="zoriginal" class="" >Initial<\/button><button data-a="zplus" class="icon"[^>]*>\+<\/button>/);
  assert.match(html, /<strong>376<\/strong><span>kcal<\/span>/, '250,65 kcal par part × 1,5');
  assert.match(html, /<small class="whole">Recette entière · 4 parts · 1[\s\u202f\u00a0.]?003 kcal · P 30,4 g · G 120 g · L 20,1 g<\/small>/);
  assert.match(html, /<div class="line"><span class="pic missing">.*?<\/span><button data-a="zlink:i:a" class="grow bare" >Courge<\/button><b>300 g<\/b><\/div>/);
  assert.match(html, /<b class="grow">Épice perdue<\/b><b>1 g<\/b>/, 'ligne sans ingrédient : pas de lien');
  assert.match(html, /<p>Poids cuit estimé · 450 g<\/p>/);
  assert.match(html, /<h3>Préparation<\/h3><p>Cuire\.\nMixer\.<\/p>/);
  const order = ['zshare:r:r_1', 'zprint', 'zphoto:r:r_1', 'zconvert:r:r_1', 'zsuivi:r:r_1'].map(a => html.indexOf('data-a="' + a + '"'));
  assert.deepEqual(order, order.slice().sort((a, b) => a - b));
  assert.ok(order.every(at => at > 0));
  assert.match(html, /<button aria-pressed="true" data-a="zsuivi:r:r_1" class="suivi on"[^>]*>Suivi calories : proposée<\/button>/);
  assert.match(html, /<div class="base"><button data-a="zback" class="" >Fermer<\/button><button data-a="zmodify:r:r_1" class="primary" >Modifier<\/button><\/div>$/);
  assert.match(R.serving(card, { portion:1, lines }), /<b>Quantités pour 1 part<\/b>/);
  // v19.2.0 : la photo se pose et se retire dans la fenêtre de la recette.
  assert.equal(/zphotoremove/.test(R.recipeRecord(AD.toRecipeCard(Object.assign({}, recipe, { thumbDataUrl:'data:image/png;base64,AAAA' }), ctx), { portion:1, lines })), false);
  const editor = read('assets/js/features/recipes/04-recipe-editor-runtime.js');
  assert.match(editor, /confirm\(`Supprimer la recette “\$\{r\.name \|\| "Sans nom"\}” \?` \+ menusUsingRecipeNote\(id\)\)/);
  assert.match(editor, /l\.kind === 'recipe' && String\(l\.sourceId \|\| ''\) === String\(id\)/);
  assert.match(read('assets/js/features/recipes/05-scenario-actions-runtime.js'), /function removeRecipeThumb\(recipeId\)\{[\s\S]*?thumbDataUrl:""[\s\S]*?setRuntimeRecipes\(next\)/);
  const off = R.recipeRecord(AD.toRecipeCard(recipe, Object.assign({}, ctx, { suivi:false, missing:['Courge'] })), { portion:1, lines });
  assert.match(off, /aria-pressed="false" data-a="zsuivi:r:r_1" class="suivi"[^>]*>Suivi calories : non proposée/);
  assert.match(off, /<p class="absent" role="status">Source absente — Courge\. Totaux et conversion indisponibles\./);
  assert.equal(/zconvert|class="whole"|<span class="stats">/.test(off), false, 'ni valeurs ni conversion quand un ingrédient manque');
});

test('page, paquet et fiche d’ingrédient ouverte depuis une recette', () => {
  const page = R.recipePage({ layout:1, q:'a"b', catIndex:2, sort:1, categories:[{ key:'autre', label:'Autre' }, { key:'soupes', label:'Soupes' }] }, AD.SORTS);
  assert.match(page, /data-a="xnew:r" class="primary" >.*<span>Recette<\/span><\/button>/);
  assert.match(page, /<h1>Mes recettes<\/h1>/);
  assert.match(page, /id="find" placeholder="Rechercher une recette…" value="a&quot;b"/);
  assert.match(page, /<select aria-label="Catégorie et filtres" id="group"><option value="0" >Toutes catégories<\/option><option value="1" >Autre<\/option><option value="2" selected>Soupes<\/option><option value="3" >Sans photo<\/option><\/select>/);
  assert.match(page, /<select id="booksort" aria-label="Tri">.*<option value="1" selected>Nom A → Z<\/option>/);
  assert.match(page, /<b id="found"><\/b><span>Par part · P \/ G \/ L en g<\/span>/);
  assert.match(page, /<div class="book dense "><\/div>/);
  assert.equal(/composeback|useChoice/.test(page), false);
  assert.equal(R.recipeCountText(1, 1), '1 recette');
  assert.equal(R.recipeCountText(2, 8), '2 recettes sur 8');
  assert.match(R.recipeEmptyFiltered(), /Aucun résultat\.<button data-a="xclear"/);
  assert.equal(/button/.test(R.recipeEmptyLibrary()), false);
  assert.match(R.packWindow([card]), /<div class="item"><div class="mini"><span class="cover blank">.*<\/span><\/div><b class="grow">Soupe[^<]*<\/b><button data-a="zremove:r:r_1"/);
  assert.match(R.sharedHead({ layout:0 }), /<h1>Mes ingrédients<\/h1>/, 'la page Ingrédients garde son en-tête');
  const ing = AD.toCard({ id:'i1', name:'Courge', categoryId:'legumes', kcal:1, p:1, carbs:1, fat:1 }, { tone:AD.DEFAULT_TONE, usage:{ totalRecipes:0, usedInRecipes:0, rate:0, stars:0 }, menus:0 });
  assert.match(R.record(ing, { uses:null, back:true }), /<button data-a="zback" class="" >Retour<\/button>/);
  assert.match(R.record(ing, { uses:null }), /<button data-a="zback" class="" >Fermer<\/button>/);
});

test('migration : rendu délégué, règles laissées à l’application, amendement appliqué des deux côtés', () => {
  const list = read('assets/js/features/recipes/04-filter-list-view.js');
  assert.match(list, /function renderRecipeList\(\)\{\n  \/\/[^\n]*\n  if\(ns\.view && ns\.view\.active && typeof ns\.view\.refresh === 'function'\) return ns\.view\.refresh\(\);/);
  assert.match(list, /ns\.actions = Object\.assign\(\{\}, ns\.actions \|\| \{\}, \{ readSuiviExport, writeSuiviExport \}\);/);
  assert.equal((list.match(/nutriapp\.suiviExport\.v1/g) || []).length, 1, 'une seule écriture de la clé « Suivi »');
  const runtime = read('assets/js/features/recipes/05-scenario-actions-runtime.js');
  assert.match(runtime, /ns\.actions = Object\.assign\(\{\}, ns\.actions \|\| \{\}, \{ describeRecipeRow, openRecipeConvertModal, recipeConversionDraft, conversionPreview:computeRecipeConversionPreview, openThumbImportForRecipe, removeRecipeThumb, openRecipeEditor, duplicateRecipe, deleteRecipe \}\);/);
  assert.match(runtime, /function describeRecipeRow\(row, factor\)\{[\s\S]*?getResolveRecipeRow\(\)[\s\S]*?formatRowDisplayQty\(ing, gramsResolved, qty, unit\)/, 'même résolution et même libellé que la fenêtre « adapter les quantités »');
  assert.equal((runtime.match(/Image trop lourde\. Maximum 94 KB\./g) || []).length, 1, 'une seule écriture de la règle des 94 Ko');
  const page = read('assets/js/studio/05-page-recettes.js');
  assert.equal(/localStorage|setRuntimeRecipes|computeRecipeTotals\w*\s*=\s*function|kcal\s*[*\/]/.test(page), false, 'la page n’écrit rien et ne calcule aucune valeur nutritionnelle');
  assert.match(page, /ns\.view = \{ active:true, refresh \};/);
  ['openRecipeEditor', 'duplicateRecipe', 'deleteRecipe', 'recipeConversionDraft', 'writeSuiviExport', 'describeRecipeRow'].forEach(name => assert.ok(page.includes('actions.' + name), name));
  const ingredients = read('assets/js/studio/04-page-ingredients.js');
  assert.match(ingredients, /else if\(a\.kind !== 'i'\) return false;/, 'la page Ingrédients ne traite que ses cartes');
  assert.match(page, /else if\(a\.kind !== 'r'\) return false;/, 'la page Recettes ne traite que ses cartes');
  const amend = read('assets/css/studio/amendements-maquette.css');
  assert.match(amend, /\.flipcard \.front\.tile \.content strong\{white-space:nowrap;overflow:hidden;text-overflow:ellipsis\}/);
  assert.equal(/!important/.test(amend), false);
  const compare = read('qa/studio-compare.py');
  assert.match(compare, /mq\.add_style_tag\(content=AMEND\)/, 'la mesure applique les amendements à la maquette');
  assert.ok(compare.includes('[data-a^="zshareold"],[data-a^="zphotoremove"],[data-a^="zsuivi"],.whole,.catnew,.photox,.libbtn,.catdel,.scanprep,.sendtools,#sendfound,.exchange.more,.packmeta,#packsummary,[data-a="wcopypack"],.pickhelp,.picklib,.shelf,.asidehelp\').forEach(e=>e.remove())'), 'les éléments ajoutés sont écartés de la mesure stricte, et seulement eux');
});

test('v19.6.0 : « Bases de préparations » a sa propre couleur, distincte de « Soupes »', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'assets/js/domain/01-recipe-domains.js'), 'utf8');
  assert.match(src, /\{ id: "bases",\s+label: "Bases de préparations", color: "#3E8C7A" \}/);
  assert.match(src, /\{ id: "soupes",\s+label: "Soupes", color: "#5187C9" \}/);
});
