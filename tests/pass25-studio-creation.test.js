'use strict';
// v19.2.0 — fenêtres de création : brouillons (02-adaptation.js), rendu de la maquette (01-rendu.js), règles laissées à l'application.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const R = require('../assets/js/studio/01-rendu.js');
const AD = require('../assets/js/studio/02-adaptation.js');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

const oil = { id:'i5', name:'Huile', categoryId:'matieres_grasses', profile:'liquid', allowedUnits:['g', 'ml', 'tbsp'], defaultUnit:'ml',
  conversions:{ pieceWeightG:0, mlWeightG:0.92, tbspWeightG:13.5, tspWeightG:0 }, kcal:900, p:0, carbs:0, fat:100, note:'Étiquette', thumb:'data:image/png;base64,AAAA' };

test('ingrédient : contrat -> brouillon -> objet d’enregistrement, sans perte', () => {
  const before = JSON.stringify(oil);
  const d = AD.ingredientDraft(oil);
  assert.equal(JSON.stringify(oil), before, 'l’ingrédient lu n’est pas modifié');
  assert.deepEqual(d.units, { ml:{ on:true, weight:'0.92' }, piece:{ on:false, weight:'' }, tbsp:{ on:true, weight:'13.5' }, tsp:{ on:false, weight:'' } });
  assert.deepEqual([d.profile, d.defaultUnit, d.kcal, d.p, d.fat, d.note, d.thumb], ['liquid', 'ml', '900', '0', '100', 'Étiquette', 'data:image/png;base64,AAAA']);
  assert.deepEqual(AD.enabledUnits(d), ['ml', 'tbsp']);
  const raw = AD.ingredientRaw(d, 'i5', 'Matières grasses');
  assert.deepEqual(raw, { id:'i5', name:'Huile', categoryId:'matieres_grasses', categoryLabel:'Matières grasses', profile:'liquid', allowedUnits:['g', 'ml', 'tbsp'], defaultUnit:'ml',
    conversions:{ mlWeightG:0.92, pieceWeightG:0, tbspWeightG:13.5, tspWeightG:0 }, kcal:900, p:0, carbs:0, fat:100, note:'Étiquette', thumb:'data:image/png;base64,AAAA', cookState:'' }, 'v19.8.0 : état cru ou cuit, non choisi');
  // Même forme que readManual() de l'application.
  const manual = read('assets/js/features/ingredients/02-cards-filters-manual.js');
  const fields = manual.slice(manual.indexOf('function readManual(){'), manual.indexOf('return data;', manual.indexOf('function readManual(){')));
  ['id', 'name', 'categoryId', 'categoryLabel', 'profile', 'allowedUnits', 'defaultUnit', 'conversions', 'kcal', 'p', 'carbs', 'fat', 'note'].forEach(k => assert.ok(new RegExp('\\b' + k + '\\b').test(fields) && k in raw, k));
});

test('ingrédient : nouveau, solide, virgule, unité décochée, contrôles de la maquette', () => {
  const d = AD.ingredientDraft({});
  assert.deepEqual([d.id, d.name, d.categoryId, d.profile, d.defaultUnit, d.kcal], ['', '', '', 'solid', 'g', '']);
  assert.match(AD.checkIngredient(d, 2), /quatre valeurs/);
  Object.assign(d, { name:'  ', kcal:'46', p:'3,3', carbs:'4.8', fat:'-1' });
  assert.match(AD.checkIngredient(d, 2), /quatre valeurs/, 'valeur négative refusée');
  d.fat = '1,5';
  assert.equal(AD.checkIngredient(d, 2), '');
  d.units.piece = { on:true, weight:'' };
  assert.equal(AD.checkIngredient(d, 1), 'Indique un poids positif pour chaque unité cochée.');
  d.units.piece.weight = '60';
  d.units.ml = { on:true, weight:'1' };
  assert.equal(AD.checkIngredient(d, 1), 'Le millilitre est réservé au profil liquide.');
  d.units.ml = { on:false, weight:'1' };
  d.units.tsp = { on:false, weight:'5' };
  d.defaultUnit = 'tsp';
  const raw = AD.ingredientRaw(d, 'x', '');
  assert.equal(raw.name, 'Ingrédient', 'nom vide : règle de l’application inchangée');
  assert.deepEqual([raw.allowedUnits, raw.defaultUnit, raw.conversions, raw.p, raw.fat], [['g', 'piece'], 'g', { mlWeightG:0, pieceWeightG:60, tbspWeightG:0, tspWeightG:0 }, 3.3, 1.5]);
  assert.equal(AD.checkIngredient(d, 0), '', 'aucun contrôle de nom pour un ingrédient : c’est la règle d’enregistrement de l’application qui décide');
});

test('recette : contrat -> brouillon -> champs et lignes de RecipeEditor.build', () => {
  const recipe = { id:'r1', name:'Bol', categoryId:'soupes', tags:'hiver', parts:4, cookedWeight:0, prepTime:'20 min', prep:'Cuire.', thumbDataUrl:'nutriimg:x', createdAt:'2026-01-01', sourceId:'s9',
    rows:[{ ingredientId:'a', ingredientName:'Courge', categoryId:'legumes', qty:800, unit:'g', gramsResolved:800, macrosResolved:{ kcal:1 } },
      { ingredientId:'', ingredientName:'', qty:0, unit:'g' }, { ingredientId:'b', ingredientName:'Œuf', qty:2, unit:'piece', sourceIngredientId:'src1' }] };
  const before = JSON.stringify(recipe);
  const d = AD.recipeDraft(recipe);
  assert.equal(JSON.stringify(recipe), before);
  assert.deepEqual([d.id, d.name, d.parts, d.cookedWeight, d.thumb, d.rows.length], ['r1', 'Bol', '4', '', '', 2]);
  assert.deepEqual(AD.recipeFields(d), { name:'Bol', categoryId:'soupes', tags:'hiver', parts:'4', cookedWeight:'', prepTime:'20 min', prep:'Cuire.' });
  assert.deepEqual(AD.recipeBaseRows(d), [{ categoryId:'legumes', ingredientId:'a', ingredientName:'Courge', qty:800, unit:'g' }, { categoryId:'', ingredientId:'b', ingredientName:'Œuf', qty:2, unit:'piece', sourceIngredientId:'src1' }]);
  assert.equal(AD.recipeFields(d, 'Bol (2)').name, 'Bol (2)');
  const fresh = AD.recipeDraft(null);
  assert.deepEqual([fresh.id, fresh.name, fresh.categoryId, fresh.parts, fresh.rows], ['', '', 'autre', '2', []]);
  // build() de l'application lit exactement ces champs.
  const editor = read('assets/js/features/recipes/04-recipe-editor-runtime.js');
  const build = editor.slice(editor.indexOf('    build(fields, baseRows){'), editor.indexOf('    collect(){'));
  Object.keys(AD.recipeFields(d)).forEach(k => assert.ok(build.includes('f.' + k), k));
  ['categoryId', 'ingredientId', 'ingredientName', 'qty', 'unit', 'sourceIngredientId'].forEach(k => assert.ok(build.includes('baseRow.' + k), k));
});

test('recette : contrôles de saisie et décision « doublons acceptés avec un numéro »', () => {
  const d = AD.recipeDraft(null);
  assert.equal(AD.checkRecipe(d, 0), 'Indique un nom.');
  d.name = 'Bol';
  ['0', '1,5', '1000', 'x', ''].forEach(v => { d.parts = v; assert.match(AD.checkRecipe(d, 0), /entre 1 et 999/, v); });
  d.parts = '6'; d.cookedWeight = '-2';
  assert.equal(AD.checkRecipe(d, 2), 'Le poids cuit doit être positif.');
  d.cookedWeight = '';
  assert.equal(AD.checkRecipe(d, 0), '');
  assert.equal(AD.checkRecipe(d, 2), '');
  assert.equal(AD.checkRecipe(d, 1), 'Ajoute au moins une ligne.');
  d.rows.push({ ingredientId:'a', ingredientName:'A', qty:0, unit:'g' });
  assert.match(AD.checkRecipe(d, 1), /Vérifie les quantités/);
  d.rows[0].qty = 0.5;
  assert.equal(AD.checkRecipe(d, 1), '');
  assert.equal(AD.uniqueName(' Bol ', ['Soupe']), 'Bol');
  assert.equal(AD.uniqueName('Bol', ['bol']), 'Bol (2)', 'casse ignorée');
  assert.equal(AD.uniqueName('Pâté', ['pate', 'Pâté (2)', 'PATE (3)']), 'Pâté (4)', 'accents ignorés, premier numéro libre');
  assert.deepEqual([AD.stepQuantity(100, 'g', 1), AD.stepQuantity(5, 'g', -1), AD.stepQuantity(2, 'piece', 1), AD.stepQuantity(1, 'tbsp', -1), AD.stepQuantity(0.5, 'ml', -1)], [110, 1, 3, .5, .5]);
});

test('préremplissage : proposition champ par champ (maquette, propose)', () => {
  const cur = { name:'Skyr', categoryId:'autre', kcal:'63', p:'', carbs:'3.6', fat:'0,2' };
  const rows = AD.proposal(cur, { name:'Skyr nature', categoryId:'produits_laitiers', kcal:63, p:11, carbs:4, fat:0.2 }, { categoryId:true });
  assert.deepEqual(rows.map(r => [r.f, r.state]), [['name', 'rep'], ['categoryId', 'new'], ['kcal', 'same'], ['p', 'new'], ['carbs', 'rep'], ['fat', 'same']]);
  assert.equal(rows[1].cur, '', 'catégorie par défaut jamais touchée : considérée comme vide');
  assert.deepEqual([AD.parseNumber('1,5'), AD.parseNumber(' 2 '), Number.isNaN(AD.parseNumber('')), Number.isNaN(AD.parseNumber('abc'))], [1.5, 2, true, true]);
});

test('fenêtre : cadre, étapes et champs de la maquette', () => {
  const d = AD.ingredientDraft(oil);
  const base = { kind:'i', editing:true, draft:d, enabled:AD.enabledUnits(d), categories:[{ value:'', label:'Catégorie' }, { value:'matieres_grasses', label:'Matières grasses' }],
    preview:R.pic(d), pre:{ mode:'', vals:{} }, preOptions:{ kind:'i' } };
  const s0 = R.editorFrame(Object.assign({ step:0 }, base));
  assert.match(s0, /^<div class="cap"><h2 id="heading">Modifier un ingrédient<\/h2><button data-a="xcancel" class="icon" aria-label="Fermer" title="Fermer">/);
  assert.match(s0, /<div class="steps"><button data-a="xstep:0" class="active" >1 · Identité<\/button><button data-a="xstep:1" class="" >2 · Unités<\/button><button data-a="xstep:2" class="" >3 · Macros<\/button><\/div><div class="inside">/);
  assert.match(s0, /<div class="prefill"><b>Préremplir<\/b><button aria-pressed="false" data-a="wpre:paste" class="" >Coller une ligne<\/button><button aria-pressed="false" data-a="wpre:scan" class="" >Scanner<\/button><\/div>/);
  assert.match(s0, /<label class="wide">Nom \*<input data-f="name" type="text" placeholder="" value="Huile" ><\/label>/);
  assert.match(s0, /<option value="matieres_grasses" selected>Matières grasses<\/option>/);
  // v19.2.1 : croix dans le coin de la photo, plus de bouton « Retirer la photo ».
  assert.match(s0, /<div id="preview"><span class="pic"><img[^>]*><\/span><button data-a="xclearphoto" class="photox" aria-label="Retirer la photo" title="Retirer la photo"><svg.*?<\/svg><\/button><\/div><label>Photo facultative<input id="file" type="file" accept="image\/png,image\/jpeg,image\/webp"><\/label><\/div><\/div>/);
  assert.equal(/xclearphoto/.test(R.editorFrame(Object.assign({ step:0 }, base, { draft:Object.assign({}, d, { thumb:'' }), preview:R.pic({}) }))), false, 'pas de croix sans photo');
  assert.equal(/>Retirer la photo</.test(s0), false);
  assert.match(s0, /<div role="alert" class="warn"><\/div><div class="base"><button data-a="xcancel" class="" >Annuler<\/button><button data-a="xnextstep" class="primary" >Continuer<\/button><\/div>$/);
  const s1 = R.editorFrame(Object.assign({ step:1 }, base));
  assert.match(s1, /<option value="liquid" selected>Liquide<\/option>/);
  assert.match(s1, /<select data-f="defaultUnit"><option value="g" >g<\/option><option value="ml" selected>ml<\/option><option value="tbsp" >c\. à s\.<\/option><\/select>/);
  assert.match(s1, /<div class="unitbox on"><label class="chk"><input type="checkbox" data-unit="ml" checked >Millilitre<\/label><label>Poids en g<input data-w="ml"[^>]*value="0\.92"><\/label><\/div>/);
  assert.match(s1, /<div class="unitbox "><label class="chk"><input type="checkbox" data-unit="piece" >Pièce<\/label><\/div>/);
  assert.match(s1, /data-a="xprevstep" class="" >Retour<\/button><button data-a="xnextstep" class="primary" >Continuer/);
  const solid = Object.assign({}, d, { profile:'solid' });
  assert.match(R.unitsStep(solid, []), /<div class="unitbox  off"><label class="chk"><input type="checkbox" data-unit="ml" disabled>Millilitre<\/label><small>Réservé au profil liquide\.<\/small><\/div>/);
  const s2 = R.editorFrame(Object.assign({ step:2 }, base));
  assert.match(s2, /<h3>Valeurs pour 100 g<\/h3><div class="fields"><label class="">Calories \(kcal\) \*<input data-f="kcal" type="number" placeholder="" value="900" min="0" step="any" inputmode="decimal"><\/label>/);
  assert.match(s2, /<label class="wide">Note ou source<textarea data-f="note" placeholder="">Étiquette<\/textarea><\/label>/);
  assert.match(s2, /data-a="xsave" class="primary" >Enregistrer<\/button><\/div>$/);
  assert.match(R.editorConfirm(), /data-a="xstay"[^>]*>Continuer la saisie<\/button><button data-a="xdiscard" class="gold" >Abandonner<\/button>/);
});

test('fenêtre recette : champs, ajouts décidés par le propriétaire, lignes et totaux', () => {
  const d = AD.recipeDraft({ id:'r1', name:'Bol <1>', categoryId:'user_x', parts:2, rows:[] });
  const o = { kind:'r', editing:false, draft:d, categories:[{ value:'autre', label:'Autre' }, { value:'user_x', label:'Midi' }], preview:R.cover(d), pre:{ mode:'', vals:{} }, preOptions:{ kind:'r' }, total:473, customCategory:'Midi', color:'#DDB545', palette:['#B3A276', '#DDB545'] };
  const s0 = R.editorFrame(Object.assign({ step:0 }, o));
  assert.match(s0, /<h2 id="heading">Créer une recette<\/h2>/);
  // v19.2.1 : champ et palette seulement si « Autre » est choisi (comme en v18).
  assert.equal(/newcat|tints/.test(s0), false, 'catégorie « Midi » choisie : pas de champ de nouvelle catégorie');
  const other = R.editorFrame(Object.assign({ step:0 }, o, { draft:Object.assign({}, d, { categoryId:'autre' }), customCategory:'' }));
  // v19.6.1, décision du propriétaire (28 décembre 2026) : un carré de couleur remplace les douze pastilles ; v19.6.2 (29 décembre) : il ouvre les curseurs de NutriApp, plus le nuancier du système.
  assert.match(other, /<div class="wide catnew"><label>Nouvelle catégorie<input id="newcat" placeholder="Ex\. Batch cooking"><\/label><input id="newcatcolor" type="hidden" value="#DDB545"><button type="button" class="colorwell" data-well="newcatcolor" aria-expanded="false" aria-controls="newcatcolortuner" aria-label="Régler la couleur de la nouvelle catégorie" title="Régler la couleur de la nouvelle catégorie"><span style="background:#DDB545"><\/span><\/button><button data-a="wnewcat" class="" >Ajouter<\/button><div class="tuner" id="newcatcolortuner" [^>]*hidden>/);
  assert.equal(/class="tints"|wtint/.test(other), false);
  assert.match(s0, /<div class="wide catdel"><button data-a="wdelcat" class="bare" >Supprimer la catégorie « Midi »<\/button><\/div>/);
  assert.equal(/catdel/.test(R.editorFrame(Object.assign({ step:0 }, o, { customCategory:'' }))), false, 'suppression proposée pour une catégorie personnalisée seulement');
  assert.match(s0, /Mots-clés<input data-f="tags"/);
  assert.match(s0, /<label class="">Nombre de parts \*<input data-f="parts" type="number"[^>]*value="2"/);
  assert.match(s0, /<label class="">Durée<input data-f="prepTime" type="text" placeholder="20 min"/);
  // v19.6.4, décision du propriétaire (31 décembre 2026) : nom, ingrédients, préparation ; le poids cuit vient à la fin.
  assert.match(s0, /1 · Identité.*2 · Ingrédients.*3 · Préparation/);
  assert.doesNotMatch(s0, /cookedWeight/);
  const s1 = R.editorFrame(Object.assign({ step:2 }, o));
  assert.match(s1, /<label class="wide">Préparation<textarea data-f="prep" placeholder="Étapes, ordre, cuisson, astuces…"><\/textarea><\/label><div class="wide scanprep"><button data-a="wscanprep"/);
  assert.match(s1, /Poids total cuit en g \(facultatif\)<input data-f="cookedWeight" type="number"/);
  const s2 = R.editorFrame(Object.assign({ step:1 }, o));
  assert.match(s2, /Coller des lignes<\/button>/);
  assert.match(s2, /<div class="libbtn"><button data-a="wlibrary" class="primary" ><svg.*?<\/svg>Choisir dans la bibliothèque<\/button><small>[^<]*<\/small><\/div><div id="rows"><\/div><div id="summary"><\/div>/, 'choix par la page Ingrédients, système de la v18');
  assert.equal(/id="picker"|id="lookup"|class="hits"/.test(s2), false, 'v19.2.3 : ni recherche ni liste sous le bouton');
  assert.match(R.hits([{ id:'a', name:'Riz <b>', thumb:'' }]), /^<button data-a="xinclude:a" class="hit" ><span class="pic missing">.*<\/span><span class="grow">Riz &lt;b><\/span><svg/);
  assert.match(R.hits([]), /Aucun autre résultat/);
  const rows = R.editorRows([
    { name:'Œuf', categoryLabel:'Œufs', thumb:'', qty:2, unit:'piece', units:['g', 'piece'], grams:120, fresh:true, absent:false },
    { name:'Courge perdue', categoryLabel:'', thumb:'', qty:300, unit:'g', units:['g'], grams:0, fresh:false, absent:true, swap:false }]);
  assert.match(rows, /<div class="line rline"><span class="pic missing">.*?<\/span><div class="grow"><small>Œufs · <span class="flag new">Ajoutée<\/span><\/small><br><b>Œuf<\/b><span class="eq" id="eq0">= 120 g<\/span><\/div><button data-a="xrm:0" class="icon bare"/);
  assert.match(rows, /<div class="qty"><input type="number" inputmode="decimal" min="0\.01" step="any" max="99999" aria-label="Quantité de Œuf" data-q="0" value="2"><select aria-label="Unité de Œuf" data-u="0"><option value="g" >g<\/option><option value="piece" selected>pièce<\/option><\/select><\/div>/);
  assert.doesNotMatch(rows, /wqless|wqmore/);
  assert.match(rows, /<small><span class="flag bad">Source absente<\/span><\/small><br><b>Courge perdue<\/b><span class="eq" id="eq1"><\/span><\/div><button data-a="wswap:1" class="" >Remplacer<\/button>/);
  assert.match(R.photoBlank('leaf'), /^<span class="cover blank"><svg.*<\/svg>Sans photo<\/span>$/, 'v19.2.3 : même cadre vide pour l’ingrédient et la recette');
  assert.match(R.editorRows([]), /Aucun ingrédient pour l’instant/);
  const sum = R.editorSummary({ parts:2, perPart:{ kcal:243.4, p:1.66, carbs:1.6, fat:1.6 }, totalKcal:486.8, weight:327, cooked:false, per100:{ kcal:148.9, p:1, carbs:1, fat:1 } });
  assert.match(sum, /<div class="total"><b>Par part · 2 parts<\/b><span class="stats">.*<strong>243<\/strong>.*<\/span><small>Recette entière · 487 kcal · 327 g<\/small><\/div><div class="review base100"><b>Base pour 100 g<\/b>/);
  assert.match(R.editorSummary({ parts:1, perPart:{}, totalKcal:0, weight:180, cooked:true, per100:{} }), /180 g après cuisson/);
});

test('préremplissage : panneaux de la maquette', () => {
  const paste = R.prefill({ mode:'paste', text:'a;b', vals:{}, prop:{ note:'', rows:[{ f:'name', cur:'', v:'Skyr', state:'new' }, { f:'kcal', cur:'60', v:63, state:'rep' }] }, error:'' }, { kind:'i', applied:true, replaced:1 });
  assert.match(paste, /aria-pressed="true" data-a="wpre:paste"/);
  assert.match(paste, /<div class="undo" role="status"><span><b>Préremplissage appliqué\.<\/b> 1 champ remplacé, signalé en orange\. Rien n’est enregistré tant que tu ne valides pas\.<\/span><button data-a="wpreundo"/);
  assert.match(paste, /<textarea id="pretext" placeholder="nom; kcal:x; p:x; g:x; l:x; cat:optionnel">a;b<\/textarea>/);
  assert.match(paste, /data-a="wpretpl"[^>]*>Insérer un modèle<\/button><button data-a="wpreview" class="primary" >Voir avant<\/button><button data-a="wpre:" class="bare" >Fermer/);
  assert.match(paste, /<div class="pr"><b>Nom<\/b><span>—<\/span><b>Skyr<\/b><span class="flag new">Nouveau<\/span><\/div><div class="pr"><b>Calories \(kcal\)<\/b><span>60<\/span><b>63<\/b><span class="flag rep">Remplace<\/span><\/div>/);
  assert.match(paste, /data-a="wpreapply" class="primary" >Appliquer et remplacer 1 champ</);
  const scan = R.prefill({ mode:'scan', text:'', vals:{ kcal:'63', p:'', carbs:'', fat:'' }, photo:'', prop:null, error:'Illisible' }, { kind:'i' });
  assert.match(scan, /<input id="prefile" type="file" accept="image\/\*" capture="environment">/);
  assert.equal((scan.match(/data-pv="/g) || []).length, 4);
  assert.equal(/pretpl|Maquette :/.test(scan), false, 'pas de modèle en mode scan, et plus la mention « Maquette » : la lecture est réelle');
  assert.match(scan, /<span class="flag bad" role="alert"[^>]*>Illisible<\/span>/);
  const lines = R.prefill({ mode:'paste', text:'x', vals:{}, items:[{ raw:'50 g comté', name:'Comté', ok:true, qtyText:'50 g' }, { raw:'2 licornes', name:'', ok:false, why:'Aucun ingrédient correspondant' }], error:'' }, { kind:'r' });
  assert.match(lines, /<div class="pr"><span>50 g comté<\/span><b>Comté<\/b><span>50 g<\/span><span class="flag new">Ajoutable<\/span><\/div><div class="pr"><span>2 licornes<\/span><b>—<\/b><span>Aucun ingrédient correspondant<\/span><span class="flag bad">À compléter<\/span><\/div>/);
  assert.match(lines, /data-a="wpreadd" class="primary" >Ajouter 1 ligne</);
});

test('migration : la fenêtre n’écrit rien, les règles restent dans l’application, les ouvertures sont déléguées', () => {
  const win = read('assets/js/studio/06-fenetres-creation.js');
  assert.equal(/localStorage|setRuntimeRecipes|setRuntimeIngredients|upsertIngredientInStore|normRecipe|normalizeIngredient/.test(win), false, 'aucune écriture ni normalisation dans la fenêtre');
  ['NI.actions.persistIngredient(raw, origin || null)', 'RE.build(AD.recipeFields(draft, name), AD.recipeBaseRows(draft))', 'RE.save(recipe)', 'window.parseQuickImportText(pre.text)', 'window.parseRecipeQuickImportText(raw)',
    'window.resolveIngredientReferenceByText(', 'window.parseIngredientOcrText(text)', 'window.ocrRecognizeFileToText', 'window.CategoryDomain.createRecipeCategory(label, newColor)', 'window.CategoryDomain.deleteRecipeCategory(id)', 'window.CategoryDomain.getRecipeCategoryPalette()', 'bridge.begin()', 'bridge.take()',
    'NR.actions.describeRecipeRow(', 'NR.actions.conversionPreview('].forEach(call => assert.ok(win.includes(call), call));
  assert.match(win, /const PHOTO_MAX = 94 \* 1024;/, 'la photo est réduite jusqu’à la limite de l’application');
  const manual = read('assets/js/features/ingredients/02-cards-filters-manual.js');
  assert.match(manual, /function saveManual\(\)\{\n  const saved = persistIngredient\(readManual\(\), editingId\);/, 'l’ancien formulaire passe par la même règle');
  assert.equal((manual.match(/Nom déjà utilisé : "/g) || []).length, 1);
  assert.equal((manual.match(/existe déjà\.\\n\\nOK = Mettre à jour/g) || []).length, 1);
  assert.match(manual, /if\(ns\.editor && ns\.editor\.active && typeof ns\.editor\.open === 'function'\) return ns\.editor\.open\(opts \|\| \{\}\);/);
  const editor = read('assets/js/features/recipes/04-recipe-editor-runtime.js');
  assert.match(editor, /return this\.build\(fields, rows\);\n    \},/, 'l’ancien formulaire construit la recette par la même fonction');
  assert.match(editor, /save\(draft\)\{\n      const r = draft \|\| this\.collect\(\);/);
  assert.equal((editor.match(/ligne\(s\) ne sont pas résolues/g) || []).length, 1, 'une seule écriture de la confirmation des lignes non résolues');
  assert.match(editor, /if\(studioEditor\(\)\) return studioEditor\(\)\.open\(String\(r\.id\)\);/);
  assert.match(editor, /create\(\)\{\n      if\(studioEditor\(\)\) return studioEditor\(\)\.open\(''\);/);
  const runtime = read('assets/js/features/recipes/05-scenario-actions-runtime.js');
  assert.equal((runtime.match(/Créé depuis la recette «/g) || []).length, 1, 'une seule écriture de la note d’origine');
  assert.match(runtime, /const ing = ingredientFromRecipe\(recipe, name, categoryId, mode, p\);/, 'l’ancienne conversion utilise le même constructeur');
  const shell = read('assets/js/studio/03-coque.js');
  assert.match(shell, /close:element => \{ if\(guards\.some\(guard => guard\(\) === false\)\) return; element\.close\(\); \}/, 'fermeture centrale soumise à la confirmation');
  assert.equal((win.match(/addEventListener\('keydown'/g) || []).length, 0, 'aucun écouteur Échap propre à la fenêtre');
  assert.match(win, /case 'wpre': pre\.mode = a\.key === pre\.mode \? '' : a\.key;/, 'v19.2.1 : recliquer sur un mode de préremplissage le referme');
  const bridge = read('assets/js/ui/recipes/03-library-bridge.js');
  assert.match(bridge, /begin\(\)\{ state\.active = true; state\.selectedIngredientIds\.clear\(\); syncReturnButton\(\); \},/);
  assert.match(read('assets/js/studio/04-page-ingredients.js'), /case 'composeback': if\(S\.editor && S\.editor\.isParked\(\)\) S\.editor\.resume\(\); else bridge\(\)\?\.returnToRecipeModal\(\); return true;/);
  const amend = read('qa/studio-amendements.js');
  assert.match(amend, /dialog\.editor \[data-a="xclearphoto"\], dialog\.editor \.newcat, dialog\.editor #picker/, 'la mesure applique ces amendements à la maquette');
  const page = read('assets/js/studio/04-page-ingredients.js');
  assert.match(page, /if\(shown\(\) && composing\(\) && event\.target\.closest\('\.pickbox'\)\) return true;/, 'v19.2.3 : en mode de choix, seule la case coche');
  assert.match(page, /if\(shown\(\) && composing\(\) && \['wedit', 'wcopy', 'wdel', 'zfull'\]\.includes\(a\.name\)\) return true;/, 'et les boutons du verso ne font rien');
  assert.match(read('assets/css/studio/amendements-maquette.css'), /\.rline \.qty input\{width:58px;min-height:34px;height:34px;/);
});
