'use strict';
// Passe 28 (v19.6.1) : catégories de menu créées par le propriétaire — liste [{label,color}], création, suppression,
// bloc facultatif menuCategories de backup.v3 (fusion : la couleur locale est conservée ; restauration : le fichier l'emporte ;
// une catégorie locale absente du fichier n'est jamais retirée). Le contrat du menu ne change pas : la catégorie reste un texte.
// Les scripts réels sont chargés dans le harnais. Aucun navigateur ici.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {MemoryStorage, MiniElement, createBrowserHarness} = require('./helpers/browser-harness');
const AD = require('../assets/js/studio/02-adaptation.js');
const R = require('../assets/js/studio/01-rendu.js');

const root = path.join(__dirname, '..');
const ING = 'nutriapp.ingredients.v2';
const REC = 'nutriapp.recipes.v2';
const MEALS = 'nutriapp.meals.v2';
const CATS = 'nutriapp_recipeCatsCustom_v1';
const MCATS = 'nutriapp_menuCatsCustom_v1';
class GuardedStorage extends MemoryStorage {
  constructor(initial){ super(initial); this.deny = ''; this.writes = []; }
  setItem(key, value){
    if(String(key) === this.deny){ const e = new Error('quota'); e.name = 'QuotaExceededError'; throw e; }
    this.writes.push(String(key));
    super.setItem(key, value);
  }
  removeItem(key){ this.writes.push('remove:' + String(key)); super.removeItem(key); }
}
const STAMP = {createdAt:'2026-01-01T00:00:00.000Z', updatedAt:'2026-01-02T00:00:00.000Z'};
const ingredient = {id:'i1', name:'Avoine', categoryId:'cereales_feculents', kcal:389, p:17, carbs:66, fat:7, note:'fictif', ...STAMP};
const recipeOf = (id, name, categoryId) => ({id, name, categoryId, tags:'matin', parts:2, cookedWeight:310, prepTime:'5 min', prep:'Mélanger',
  rows:[{categoryId:'cereales_feculents', ingredientId:'i1', ingredientName:'Avoine', qty:100, unit:'g'}], ...STAMP});
const cat = (id, label, color) => ({id, label, color});

function boot(initial, base){
  const storage = new GuardedStorage(initial || {});
  const dir = base || root;
  const h = createBrowserHarness({localStorage:storage, window:{alert(){}, confirm(){ return true; }}});
  const d = h.document;
  const byId = d.getElementById.bind(d);
  d.getElementById = id => byId(id) || d.createElementWithId(id);
  d.getElementById('ingGrid').insertAdjacentHTML = () => {};
  Object.assign(h.context, {HTMLElement:MiniElement, HTMLInputElement:MiniElement, MutationObserver:class { observe(){} }, FileReader:class {}});
  const sync = () => Object.assign(h.context, h.window, {window:h.window});
  const load = file => { h.loadClassicScript(path.join(dir, 'assets/js', file)); sync(); };
  const cm = {};
  ['name','cat','kcal','p','c','f','note'].forEach(key => { cm[key] = d.createElement('input'); });
  load('core/01-dom-refs-and-storage.js');
  load('core/04-data-contracts-and-state.js');
  h.window.NutriIngredients = {ui:{cm, ingGrid:d.getElementById('ingGrid'), closeCreateModal(){}, openCreateModal(){}, setCreateMode(){}}};
  load('features/ingredients/02-cards-filters-manual.js');
  h.window.NutriIngredients.ui.applyIngredientFilters = () => {};
  load('features/ingredients/03-storage-and-backup.js');
  load('domain/01-recipe-domains.js');
  load('features/recipes/03-store-runtime.js');
  const events = {cats:0};
  h.window.NutriStore.subscribe('categories:changed', () => { events.cats += 1; });
  h.window.NutriArchive = {computeUsage:() => new Map()};
  sync();
  storage.writes.length = 0;
  return {w:h.window, storage, events, load};
}
const menuOf = (id, title, category) => ({id, title, category, tags:'', objective:'', prep:'', lines:[{id:'l_' + id, lane:'lunch', kind:'note', sourceId:'', name:'Tartines', meta:''}], origin:'saved', ...STAMP});
const mc = (label, color) => ({label, color});

const plain = value => JSON.parse(JSON.stringify(value));
const read = (storage, key) => { const raw = storage.getItem(key); return raw == null ? null : JSON.parse(raw); };
const mcats = app => read(app.storage, MCATS);
const profile = (menuList, catList) => {
  const initial = {[ING]:JSON.stringify([ingredient]), [REC]:'[]', [MEALS]:JSON.stringify(menuList || [])};
  if(catList) initial[MCATS] = typeof catList === 'string' ? catList : JSON.stringify(catList);
  return initial;
};
const hasNote = (list, re) => plain(list || []).some(text => re.test(text));
const A_CATS = [mc('Semaine chargée', '#7A3FB0'), mc('Récup', '#2E8B8B')];
const exportFromA = () => plain(boot(profile([menuOf('m1', 'Lundi', 'Semaine chargée'), menuOf('m2', 'Mardi', 'Sport')], A_CATS)).w.NutriAppData.exportAll());

test('domaine : création, doublon, catégorie d’origine, nom vide ou trop long, suppression', () => {
  const a = boot(profile([]));
  const D = a.w.MenuCategoryDomain;
  assert.deepEqual(plain(D.BASE), AD.MENU_CATEGORIES, 'mêmes cinq catégories que la liste du Studio');
  assert.deepEqual(plain(D.list()), []);
  assert.deepEqual(plain(D.create('  Semaine   chargée ', '#7a3fb0')), {label:'Semaine chargée', color:'#7A3FB0', created:true, exists:false});
  assert.deepEqual(mcats(a), [mc('Semaine chargée', '#7A3FB0')]);
  assert.deepEqual(plain(D.create('semaine chargee', '#000000')), {label:'Semaine chargée', color:'#7A3FB0', created:false, exists:true}, 'même nom sans accent ni majuscule : la catégorie existante');
  assert.deepEqual(plain(D.create('LEGER', '#000000')), {label:'Léger', color:'', created:false, exists:true, base:true}, 'une catégorie d’origine n’est jamais enregistrée');
  assert.deepEqual([plain(D.create('   ', '#000000')), plain(D.create('x'.repeat(41), '#000000'))], [{error:'empty'}, {error:'long'}]);
  assert.equal(plain(D.create('Sans couleur', 'rouge')).color, '#B3A276', 'couleur illisible : teinte neutre');
  assert.equal(D.colorOf(' SEMAINE CHARGEE '), '#7A3FB0');
  assert.equal(D.colorOf('Sport'), '');
  assert.equal(D.colorOf('Inconnue'), '');
  assert.equal(D.remove('semaine chargée'), true);
  assert.equal(D.remove('semaine chargée'), false);
  assert.deepEqual(mcats(a), [mc('Sans couleur', '#B3A276')]);
});

test('domaine : valeur illisible jamais écrasée ; écriture refusée signalée', () => {
  const a = boot(profile([], '{pas une liste'));
  assert.deepEqual(plain(a.w.MenuCategoryDomain.list()), []);
  assert.deepEqual(plain(a.w.MenuCategoryDomain.create('Test', '#123456')), {error:'storage'});
  assert.equal(a.storage.getItem(MCATS), '{pas une liste');
  const b = boot(profile([]));
  b.storage.deny = MCATS;
  assert.deepEqual(plain(b.w.MenuCategoryDomain.create('Test', '#123456')), {error:'storage'});
  assert.equal(b.storage.getItem(MCATS), null);
});

test('supprimer une catégorie ne modifie aucun menu', () => {
  const a = boot(profile([menuOf('m1', 'Lundi', 'Semaine chargée')], A_CATS));
  const before = a.storage.getItem(MEALS);
  assert.equal(a.w.MenuCategoryDomain.remove('Semaine chargée'), true);
  assert.equal(a.storage.getItem(MEALS), before);
  assert.deepEqual(mcats(a), [mc('Récup', '#2E8B8B')]);
});

test('export : bloc menuCategories avec nom et couleur ; le menu garde son contrat', () => {
  const file = exportFromA();
  assert.equal(file.meta.schema, 'backup.v3');
  assert.deepEqual(file.menuCategories, A_CATS);
  assert.deepEqual(file.menus.map(m => m.category), ['Semaine chargée', 'Sport']);
  assert.equal(file.menus.some(m => 'categoryColor' in m || 'color' in m), false, 'aucun champ ajouté au menu');
  assert.deepEqual(plain(boot(profile([])).w.NutriAppData.exportAll()).menuCategories, []);
});

test('A vers B vide : restauration et fusion reconstruisent la liste', () => {
  const file = exportFromA();
  ['replace', 'merge'].forEach(mode => {
    const b = boot({});
    const res = b.w.NutriAppData.importAll(file, {mode});
    assert.equal(res.ok, true, mode);
    assert.deepEqual(mcats(b), A_CATS, mode);
    assert.deepEqual(plain(res.report.menuCategories), {applied:true, added:2, overwritten:0, kept:0}, mode);
    assert.equal(hasNote(res.report.info, /Catégories de menu : 2 ajoutée\(s\)/), true, mode);
    assert.deepEqual(read(b.storage, MEALS).map(m => m.category), ['Semaine chargée', 'Sport'], mode);
  });
});

test('même nom, autre couleur : la fusion garde la couleur locale, la restauration prend celle du fichier ; rien n’est retiré', () => {
  const file = exportFromA();
  const local = [mc('Semaine chargée', '#111111'), mc('Locale', '#222222')];
  const merged = boot(profile([], local));
  const preview = plain(merged.w.NutriAppData.validateAll(file));
  assert.equal(hasNote(preview.info, /Catégories de menu : 2 dans ce fichier/), true);
  assert.equal(hasNote(preview.warnings, /Catégories de menu déjà présentes ici avec une autre couleur \(« Semaine chargée »\) : 1/), true);
  const m = merged.w.NutriAppData.importAll(file, {mode:'merge'});
  assert.equal(m.ok, true);
  assert.deepEqual(mcats(merged), [mc('Semaine chargée', '#111111'), mc('Locale', '#222222'), mc('Récup', '#2E8B8B')]);
  assert.deepEqual(plain(m.report.menuCategories), {applied:true, added:1, overwritten:0, kept:1});
  const replaced = boot(profile([], local));
  const r = replaced.w.NutriAppData.importAll(file, {mode:'replace'});
  assert.equal(r.ok, true);
  assert.deepEqual(mcats(replaced), [mc('Semaine chargée', '#7A3FB0'), mc('Locale', '#222222'), mc('Récup', '#2E8B8B')], 'la catégorie locale absente du fichier reste');
  assert.deepEqual(plain(r.report.menuCategories), {applied:true, added:1, overwritten:1, kept:0});
});

test('fichier sans le bloc (sauvegarde antérieure) : import identique, liste locale intacte, aucune écriture', () => {
  const file = exportFromA();
  delete file.menuCategories;
  const b = boot(profile([], [mc('Locale', '#222222')]));
  const res = b.w.NutriAppData.importAll(file, {mode:'replace'});
  assert.equal(res.ok, true);
  assert.deepEqual(mcats(b), [mc('Locale', '#222222')]);
  assert.equal(b.storage.writes.some(k => k === MCATS || k === 'remove:' + MCATS), false);
  assert.deepEqual(plain(res.report.menuCategories), {applied:false, added:0, overwritten:0, kept:0});
  assert.equal(hasNote(plain(b.w.NutriAppData.validateAll(file)).warnings.concat(plain(b.w.NutriAppData.validateAll(file)).info), /Catégories de menu/), false);
});

test('bloc mal formé ou entrées invalides : ignorés et annoncés, l’import des bibliothèques se fait', () => {
  const file = exportFromA();
  const bad = {...file, menuCategories:{a:1}};
  const b = boot({});
  assert.equal(hasNote(plain(b.w.NutriAppData.validateAll(bad)).warnings, /bloc menuCategories de ce fichier n’est pas une liste/), true);
  assert.equal(b.w.NutriAppData.importAll(bad, {mode:'replace'}).ok, true);
  assert.equal(mcats(b), null);
  const mixed = {...file, menuCategories:[mc('Récup', '#2E8B8B'), mc('Sport', '#000000'), mc('récup', '#ffffff'), {label:5}, mc('', '#000000'), null]};
  const c = boot({});
  assert.equal(hasNote(plain(c.w.NutriAppData.validateAll(mixed)).warnings, /Catégories de menu : 5 entrée\(s\) du bloc ignorée\(s\)/), true);
  assert.equal(c.w.NutriAppData.importAll(mixed, {mode:'replace'}).ok, true);
  assert.deepEqual(mcats(c), [mc('Récup', '#2E8B8B')]);
});

test('liste locale illisible : le bloc n’est pas appliqué, la valeur locale n’est pas touchée', () => {
  const file = exportFromA();
  const b = boot(profile([], '{cassé'));
  const res = b.w.NutriAppData.importAll(file, {mode:'replace'});
  assert.equal(res.ok, true);
  assert.equal(b.storage.getItem(MCATS), '{cassé');
  assert.equal(hasNote(res.report.warnings, /Catégories de menu : celles de cet appareil sont illisibles/), true);
});

test('écriture des catégories de menu refusée : rien n’est écrit ; bibliothèques refusées : la liste reprend sa valeur', () => {
  const file = exportFromA();
  const a = boot(profile([menuOf('x', 'Ancien', 'Sport')], [mc('Locale', '#222222')]));
  const meals = a.storage.getItem(MEALS);
  a.storage.deny = MCATS;
  const res = a.w.NutriAppData.importAll(file, {mode:'replace'});
  assert.equal(res.ok, false);
  assert.match(res.error, /catégories de menu n’ont pas pu être enregistrées/);
  assert.equal(a.storage.getItem(MEALS), meals);
  assert.deepEqual(mcats(a), [mc('Locale', '#222222')]);
  const b = boot(profile([menuOf('x', 'Ancien', 'Sport')], [mc('Locale', '#222222')]));
  b.storage.deny = MEALS;
  const res2 = b.w.NutriAppData.importAll(file, {mode:'replace'});
  assert.equal(res2.ok, false);
  assert.deepEqual(mcats(b), [mc('Locale', '#222222')], 'retour à la valeur d’avant');
});

test('bloc inconnu à la racine : ignoré par la validation et par l’import', () => {
  const file = {...exportFromA(), blocDuFutur:[{x:1}]};
  const b = boot({});
  assert.equal(plain(b.w.NutriAppData.validateAll(file)).ok, true);
  assert.equal(b.w.NutriAppData.importAll(file, {mode:'replace'}).ok, true);
});

test('teinte d’une catégorie créée : couleur choisie, ton foncé × 0,70, éclaircie si la case serait illisible', () => {
  const card = (category, tone) => { const c = AD.toMenuCard({id:'m', title:'T', category, lines:[]}, {status:'draft', resolve:() => null, tone}); return [c.cat, c.deep]; };
  assert.deepEqual(card('Récup', '#2e8b8b'), ['#2E8B8B', '#206161']);
  assert.deepEqual(card('Sport', '#000000'), ['#D36F45', '#9A4728'], 'une catégorie d’origine garde sa teinte');
  assert.deepEqual(card('Récup', ''), ['#B3A276', '#85754F']);
  assert.deepEqual(card('Récup', 'rouge'), ['#B3A276', '#85754F']);
  const dark = AD.menuToneFrom('#000000');
  assert.notEqual(dark.main, '#000000');
  const lum = hex => [1, 3, 5].map(j => { const v = parseInt(hex.substr(j, 2), 16) / 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }).reduce((s, v, k) => s + v * [.2126, .7152, .0722][k], 0);
  const ratio = (a, b) => (Math.max(lum(a), lum(b)) + .05) / (Math.min(lum(a), lum(b)) + .05);
  ['#000000', '#00008B', '#5B0000', '#FFFFFF', '#FFFF00', '#7A3FB0'].forEach(color => {
    assert.ok(ratio('#14261d', AD.mixWithCream(AD.menuToneFrom(color).main, .5)) >= 4.5, color);
  });
  assert.equal(AD.menuToneFrom('#FFFF00').main, '#FFFF00', 'une couleur claire n’est pas modifiée');
});

test('Atelier : « + », ligne de création avec carré de couleur, lien de suppression', () => {
  const draft = {title:'T', category:'Récup', tags:'', objective:'', prep:'', lines:[]};
  const closed = R.benchFields({draft, categories:['Quotidien', 'Récup'], newcat:null, customCategory:''});
  assert.match(closed, /<button data-a="wcatplus" class="catplus" aria-label="Nouvelle catégorie" title="Nouvelle catégorie">/);
  assert.equal(/catline|catdel|colorwell|tuner/.test(closed), false);
  assert.match(closed, /<option value="Récup" selected>Récup<\/option>/);
  const open = R.benchFields({draft, categories:['Quotidien', 'Récup'], newcat:{name:'A & "B"', color:'#9D8DB7'}, customCategory:'Récup'});
  assert.match(open, /<div class="catline"><label>Nouvelle catégorie<input id="mcatname" maxlength="40" placeholder="Ex\. Semaine chargée" value="A &amp; &quot;B&quot;"><\/label><input id="mcatcolor" type="hidden" value="#9D8DB7"><button type="button" class="colorwell" data-well="mcatcolor" aria-expanded="false" aria-controls="mcatcolortuner" aria-label="Régler la couleur de la nouvelle catégorie" title="Régler la couleur de la nouvelle catégorie"><span style="background:#9D8DB7"><\/span><\/button>/);
  assert.match(open, /<button data-a="wcatadd" class="primary" >Ajouter<\/button><button data-a="wcatclose" class="bare" aria-label="Fermer la nouvelle catégorie"/);
  assert.match(open, /<div class="catdel"><button data-a="wmcatdel" class="bare" >Supprimer la catégorie « Récup »<\/button><\/div>/);
  assert.match(R.workshop({isNew:true, draft, categories:['Quotidien'], newcat:null, customCategory:''}), /<details><summary>Catégorie, objectif et organisation<\/summary><div class="fields"><label class="">Catégorie<select data-f="category">/);
});

test('feuilles de style et page : pastilles retirées, nuancier stylé, clé de stockage déclarée une fois', () => {
  const css = fs.readFileSync(path.join(root, 'assets/css/studio/ajouts.css'), 'utf8');
  assert.equal(/\.tints/.test(css), false);
  assert.match(css, /\.colorwell\{/);
  const domain = fs.readFileSync(path.join(root, 'assets/js/domain/01-recipe-domains.js'), 'utf8');
  assert.equal(domain.split('nutriapp_menuCatsCustom_v1').length - 1, 1);
  const page = fs.readFileSync(path.join(root, 'assets/js/studio/06-fenetres-creation.js'), 'utf8');
  assert.equal(/wtint/.test(page), false);
  assert.match(page, /t\.id === 'newcatcolor'/);
  const menus = fs.readFileSync(path.join(root, 'assets/js/studio/07-page-menus.js'), 'utf8');
  const allowed = /const BENCH_ACTIONS = new Set\(\[([^\]]*)\]\)/.exec(menus)[1];
  ['wcatplus', 'wcatclose', 'wcatadd', 'wmcatdel'].forEach(name => assert.ok(allowed.includes("'" + name + "'"), name + ' : action reconnue par l’Atelier'));
});
