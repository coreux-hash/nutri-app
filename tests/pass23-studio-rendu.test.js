'use strict';
// v19.0.0 — rendu de la maquette v1.8 et garde-fous de la migration (coque + page Ingrédients).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const R = require('../assets/js/studio/01-rendu.js');
const AD = require('../assets/js/studio/02-adaptation.js');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

const card = AD.toCard({
  id:'ing_1', name:'Tomate <cerise> & "basilic"', categoryId:'legumes', categoryLabel:'Légumes', profile:'solid',
  allowedUnits:['g','piece','tbsp','tsp'], defaultUnit:'piece', conversions:{ pieceWeightG:12, tbspWeightG:15, tspWeightG:5 },
  kcal:20.64, p:0.86, carbs:3.449, fat:0.26, thumb:'', note:'Source : étiquette'
}, { tone:{ main:'#4E8B43', deep:'#34652E' }, usage:{ totalRecipes:8, usedInRecipes:1, rate:12.5, stars:2 }, menus:2 });

test('recto : structure de la maquette (carte entière cliquable, cellules, catégorie, paquet)', () => {
  const html = R.card(card, {});
  assert.match(html, /^<div style="--cat:#4E8B43;--deep:#34652E" class="flipcard" data-key="i:ing_1"><div class="flipper"><article class="face front card" data-a="wflip:i:ing_1" style="--tone:#d1dfc7">/);
  assert.match(html, /<span class="pic missing">.*<span>Sans photo<\/span><\/span>/);
  assert.match(html, /<button class="catcell" tabindex="-1" data-a="wflip:i:ing_1"[^>]*>Légumes<\/button>/);
  assert.match(html, /data-a="pack:i:ing_1" class="icon " aria-label="Ajouter au paquet"/);
  assert.match(html, /<div class="card face back" style="--tone:#d1dfc7" inert><\/div><\/div><\/div>$/, 'verso vide et inerte tant que la carte n’est pas retournée');
  assert.equal(html.includes('pickbox'), false, 'pas de case hors du choix d’ingrédients pour une recette');
});

test('libellés et arrondi d’affichage de la maquette : kcal entier, macros à une décimale', () => {
  const html = R.stats(card);
  assert.deepEqual([...html.matchAll(/<strong>([^<]*)<\/strong><span>([^<]*)<\/span>/g)].map(m => m[1] + ' ' + m[2]), ['21 kcal', '0,9 P · g', '3,4 G · g', '0,3 L · g']);
  assert.equal(card.kcal, 20.64, 'la valeur stockée n’est pas arrondie');
});

test('texte de l’utilisateur échappé partout où il est écrit', () => {
  for(const html of [R.card(card, { flipped:true }), R.record(card, { uses:{ recipes:['<b>R</b>'], menus:[] } }), R.packWindow([card])]){
    assert.equal(html.includes('<cerise>'), false);
    assert.equal(html.includes('<b>R</b>'), false);
    assert.ok(html.includes('Tomate &lt;cerise> &amp; &quot;basilic&quot;'));
  }
});

test('verso : contenu court, deux conversions au plus, jauge à trois segments, puis Modifier, Copier, ×, Fiche', () => {
  const html = R.verso(card);
  assert.equal((html.match(/class="vline"/g) || []).length, 5, 'profil, unité, 2 conversions, recettes');
  assert.match(html, /<div class="more">\+ 1 conversion · 2 menus<\/div>/);
  assert.match(html, /<span class="use" role="img" title="Usage recettes : 2\/3 · 12,5 % \(1\/8\)"[^>]*><i class="on"><\/i><i class="on"><\/i><i><\/i><\/span>1\/8/);
  const order = ['wedit:i:ing_1', 'wcopy:i:ing_1', 'wdel:i:ing_1', 'zfull:i:ing_1'].map(a => html.indexOf('data-a="' + a + '"'));
  assert.ok(order.every((pos, i) => pos > 0 && (i === 0 || pos > order[i - 1])), String(order));
  assert.equal(html.includes('class="kick"'), false);
  assert.match(R.card(card, { flipped:true }), /class="flipcard flipped".*<article class="face front card" data-a="wflip:i:ing_1" style="--tone:#d1dfc7" inert>/s);
});

test('fiche complète : maquette ; « Partager la carte » a quitté la fiche en v19.4.0 ; la photo se gère dans la fenêtre de création', () => {
  const without = R.record(card, { uses:{ recipes:['Salade'], menus:['Midi léger'] }, inPack:false });
  assert.match(without, /<h3>Utilisations directes<\/h3><p>Salade · Midi léger<\/p>/);
  assert.match(without, /<h3>Note et source<\/h3><p>Source : étiquette<\/p>/);
  assert.match(without, /Ajouter au paquet<\/button><button data-a="zprint"[^>]*>Imprimer<\/button><button data-a="zphoto:i:ing_1"[^>]*>Photo<\/button><\/div>/);
  assert.equal(/zshareold|Partager la carte/.test(without), false);
  const withPhoto = R.record(Object.assign({}, card, { thumb:'data:image/png;base64,AAAA' }), { uses:null, inPack:true });
  assert.match(withPhoto, /Retirer du paquet/);
  assert.equal(/zphotoremove|studioFile/.test(withPhoto), false, 'v19.2.0 : « Retirer la photo » est dans la fenêtre de l’ingrédient');
  assert.match(withPhoto, /Liens impossibles à vérifier/);
  assert.match(R.record(Object.assign({}, card, { note:'' }), { uses:{ recipes:[], menus:[] } }), /<p>Aucune<\/p><div class="extra">/);
});

test('v19.0.3 : format figé — nom sur une ligne au recto et au verso ; début de la note au verso, rien si elle est vide', () => {
  const css = read('assets/css/studio/amendements-maquette.css').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.match(css, /\.flipcard \.front \.name\{white-space:nowrap;overflow:hidden;text-overflow:ellipsis\}/);
  assert.match(css, /\.flipcard \.vbody h3\{white-space:nowrap;overflow:hidden;text-overflow:ellipsis\}/);
  assert.match(css, /\.vbody \.vnote b\{[^}]*-webkit-line-clamp:3;[^}]*overflow:hidden/);
  assert.match(css, /\.compact \.vbody \.vnote\{display:none\}/);
  assert.equal(/!important|\.record|fullname/.test(css), false);
  const long = Object.assign({}, card, { name:'Comté affiné douze mois, lait cru, appellation d’origine protégée, portion individuelle', note:'Créé depuis la recette « Gratin <maison> » — base poids calculé : 850 g' });
  assert.ok(R.card(long, {}).includes('<span class="name" title="' + long.name + '">' + long.name + '</span>'), 'info-bulle au recto');
  const back = R.verso(long);
  assert.ok(back.includes('<div class="vnote"><span>Note</span><b>Créé depuis la recette « Gratin &lt;maison> » — base poids calculé : 850 g</b></div></div><div class="editbar">'), 'note en fin de verso, échappée');
  assert.equal(back.includes('Nom complet'), false);
  assert.equal(R.verso(Object.assign({}, long, { note:'' })).includes('vnote'), false, 'pas de zone sans note');
  assert.match(R.record(long, { uses:null }), /<h3>Note et source<\/h3><p>Créé depuis la recette « Gratin &lt;maison> » — base poids calculé : 850 g<\/p>/, 'note entière dans la fiche complète');
  // 3 lignes au plus, moins si la place manque : même règle dans l'application et dans la maquette amendée.
  const rule = /while\(lines > 0 && body\.scrollHeight - body\.clientHeight > 1\)/;
  assert.match(read('assets/js/studio/04-page-ingredients.js'), rule);
  assert.match(read('qa/studio-amendements.js'), rule);
  assert.equal(/fullname/.test(read('assets/js/studio/04-page-ingredients.js')), false);
});

test('paquet : fenêtre de la maquette, avec les cartes liées et les sources absentes calculées par l’application', () => {
  assert.match(R.packWindow([]), /Ton paquet est vide/);
  assert.equal(/v19\.4\.0/.test(R.packWindow([card])), false, 'le message d’attente a disparu');
  assert.match(R.packWindow([card], { linked:['A <b>', 'B'], missing:['C'] }), /<\/div><details><summary>Cartes liées · 2<\/summary><p>A &lt;b> · B<\/p><small>[^<]+<\/small><\/details><p>Source absente · C<\/p><button data-a="zexchange"/);
  assert.match(R.packWindow([card]), /data-a="zremove:i:ing_1"/);
});

test('barre d’outils et titre : textes de la maquette, case de choix seulement en mode recette', () => {
  const state = { layout:0, q:'', catIndex:0, sort:AD.DEFAULT_SORT, use:0, categories:[{ key:'legumes', label:'Légumes' }], compose:false };
  const html = R.page(state, AD.USAGE_CHOICES, AD.SORTS);
  assert.match(html, /<h1>Mes ingrédients<\/h1>/);
  assert.match(html, /<option value="1" selected>Nom A → Z<\/option>/);
  assert.match(html, /<option value="0" selected>Toutes catégories<\/option><option value="1" >Légumes<\/option><option value="2" >Sans photo<\/option>/);
  assert.equal(html.includes('Prototype local'), false);
  assert.equal(html.includes('composeback'), false);
  assert.match(R.page(Object.assign({}, state, { compose:true }), AD.USAGE_CHOICES, AD.SORTS), /data-a="composeback"/);
  assert.match(R.card(card, { compose:true, picked:true }), /<label class="pickbox"><input type="checkbox" data-pick="ing_1" checked/);
  assert.equal(R.countText(12, 532), '12 ingrédients sur 532');
  assert.equal(R.countText(1, 1), '1 ingrédient');
});

test('coque : onglets tirés de NAV_REGISTRY, entrées non câblées hors de l’écran', () => {
  const nav = require('../assets/js/core/05-navigation-and-overlays.js');
  const tabs = Object.values(nav.NAV_REGISTRY).filter(e => e.status === 'active' && e.pageId).map(e => ({ key:e.key, label:e.label }));
  assert.deepEqual(tabs.map(t => t.label), ['Ingrédients', 'Recettes', 'Menus', 'Échanges']);
  ['suivi', 'settings', 'help'].forEach(key => assert.equal(nav.NAV_REGISTRY[key].status, 'nonwired', key + ' reste dans le registre'));
  const html = R.topbar(tabs, 'recipes', 3);
  assert.match(html, /<button data-a="xzone:recipes" class="active" >Recettes<\/button>/);
  assert.match(html, /Paquet <span class="count">3<\/span>/);
  assert.equal(/Suivi|Réglages|Aide/.test(html), false);
});

test('feuille de la maquette : produite par extraction, sans outil de maquette ni règle de passage en force', () => {
  const css = read('assets/css/studio/maquette-v1.8.css');
  assert.match(css, /\.wrap\{max-width:1460px;margin:auto;padding:0 4vw\}/, 'règle dont l’absence a donné 6 colonnes en v18.3.0');
  assert.equal(/#skin|body:not\(\.fun\)|@font-face|base64/.test(css), false);
  assert.equal(/(^|[\s,}>])body[\s{:.>,\[]/.test(css), false, 'body réécrit en .nbody');
  const extra = (read('assets/css/studio/ajouts.css') + read('assets/css/studio/document.css')).replace(/\/\*[\s\S]*?\*\//g, '');
  // !important : seulement pour retirer de l'écran ou de la mise en page un élément de l'ancienne page que ses
  // propres feuilles forcent en !important, et seulement quand une page migrée est active. Aucun pour habiller.
  const forced = extra.match(/[^{}]+\{[^{}]*!important[^{}]*\}/g).map(rule => rule.trim());
  assert.equal(forced.length, 5);
  // v19.1.0 : mêmes quatre règles, étendues à la page Recettes ; v19.3.0 : à la page Menus. La cinquième (v19.3.0) défait, sur les
  // pages migrées, « html, body{overflow-x:hidden !important} » de l'ancienne feuille mobile, qui empêchait la barre du bas de
  // l'Atelier de rester collée au bas de l'écran.
  const pages = 'body:is\\(\\[data-active-page="ingredients"\\],\\[data-active-page="recipes"\\],\\[data-active-page="menus"\\],\\[data-active-page="system"\\]\\)';
  forced.forEach(rule => assert.match(rule, new RegExp('^(@media print\\{|@media \\(max-width:680px\\)\\{)?' + pages + '( \\.app[.\\w-]*(>\\.top)?| :is\\(#btnOpenCreate,#btnOpenCreateRecipe,#btnOpenCreateMenu\\))?\\{'), rule));
  assert.equal(forced.filter(rule => /\{overflow-x:visible!important\}$/.test(rule)).length, 1);
  assert.match(extra, /@media \(max-width:680px\)\{body:is\([^)]*\)\{overflow-x:visible!important\}\}/, 'seulement sous la largeur où l’ancienne règle s’applique');
  assert.equal(/!important/.test(read('assets/css/studio/ajouts.css')), false, 'aucun !important dans l’arbre d’ombre');
  assert.equal(/#\w+\s+#\w+/.test(extra), false, 'aucun sélecteur à double identifiant');
});

test('migration : rendu délégué, actions extraites, aucune ancienne feuille dans l’arbre d’ombre', () => {
  const cards = read('assets/js/features/ingredients/02-cards-filters-manual.js');
  assert.match(cards, /if\(ns\.view && ns\.view\.active && typeof ns\.view\.refresh === 'function'\) return ns\.view\.refresh\(\);/);
  assert.match(cards, /saveManual, getCardTone/);
  const legacy = read('assets/js/features/ingredients/04-page-interactions-detail-thumb.js');
  ['editIngredientById', 'duplicateIngredientById', 'deleteIngredientById:deleteIngredientWithChecks', 'setThumbFromFile', 'removeThumb'].forEach(name => assert.ok(legacy.includes(name), name));
  assert.equal((legacy.match(/Max 94 KB/g) || []).length, 1, 'une seule écriture de la règle des 94 Ko');
  assert.equal((legacy.match(/Suppression impossible\. «/g) || []).length, 1, 'une seule écriture du refus de suppression');
  const shell = read('assets/js/studio/03-coque.js');
  assert.deepEqual([...shell.matchAll(/'(assets\/css\/[^'?]+)/g)].map(m => m[1]), ['assets/css/studio/maquette-v1.8.css', 'assets/css/studio/amendements-maquette.css', 'assets/css/studio/ajouts.css']);
  const page = read('assets/js/studio/04-page-ingredients.js');
  assert.equal(/localStorage\.setItem|upsertIngredientInStore|deleteIngredientById\(id\)\s*;/.test(page), false, 'la page n’écrit rien elle-même');
  const html = read('index.html');
  assert.equal((html.match(/<nutri-studio id="studioHost">/g) || []).length, 1);
  ['02-adaptation.js', '01-rendu.js', '03-coque.js', '04-page-ingredients.js', '05-page-recettes.js', '06-fenetres-creation.js'].reduce((pos, file) => {
    const at = html.indexOf('assets/js/studio/' + file);
    assert.ok(at > pos, file);
    return at;
  }, html.indexOf('04-export-selection.js'));
});
