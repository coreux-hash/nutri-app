'use strict';
// Passe 21 (v18.1.13, constat Z) : une recette dont la catégorie n'existe pas sur l'appareil
// garde son identifiant quand elle est ouverte puis enregistrée dans l'éditeur.
// Le sélecteur simulé suit la règle du navigateur : sa valeur ne peut être que celle d'une de ses options.
// Les scripts réels sont chargés dans le harnais. Aucun navigateur ici.
// PASS21_ROOT=<dossier d'une autre version> rejoue les mêmes tests contre ses scripts (contrôle inverse).
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {MemoryStorage, MiniElement, createEvent, createBrowserHarness} = require('./helpers/browser-harness');

const root = process.env.PASS21_ROOT ? path.resolve(process.env.PASS21_ROOT) : path.join(__dirname, '..');
const ING = 'nutriapp.ingredients.v2';
const REC = 'nutriapp.recipes.v2';
const CATS = 'nutriapp_recipeCatsCustom_v1';
const LABEL = 'Catégorie indisponible';

const ingredient = {id:'i1', name:'Avoine', categoryId:'cereales_feculents', profile:'solid', allowedUnits:['g'], defaultUnit:'g',
  conversions:{pieceWeightG:0,mlWeightG:0,tbspWeightG:0,tspWeightG:0}, kcal:389, p:17, carbs:66, fat:7};
const recipe = (id, name, categoryId) => ({id, name, categoryId, tags:'matin', parts:2, cookedWeight:310, prepTime:'5 min', prep:'Mélanger',
  sourceId:'src-' + id, createdAt:'2026-01-01T00:00:00.000Z', updatedAt:'2026-01-02T00:00:00.000Z', rows:[]});

// Sélecteur à la manière du navigateur : valeur = option sélectionnée, sinon chaîne vide ;
// retirer l'option sélectionnée fait retomber sur la première.
function makeSelect(d, id){
  const sel = d.createElementWithId(id, 'select');
  let selected = null;
  Object.defineProperty(sel, 'options', {get(){ return sel.children; }});
  Object.defineProperty(sel, 'innerHTML', {get(){ return ''; }, set(v){ if(v === '') sel.children.length = 0; }});
  Object.defineProperty(sel, 'value', {
    get(){
      if(selected && !sel.children.includes(selected)) selected = sel.children[0] || null;
      if(!selected && sel.children.length) selected = sel.children[0];
      return selected ? selected.value : '';
    },
    set(v){ selected = sel.children.find(o => o.value === String(v)) || null; if(!selected) selected = {value:''}; }
  });
  return sel;
}

function boot(storage){
  const h = createBrowserHarness({localStorage:storage, window:{alert(){}, confirm(){ return true; }}});
  const d = h.document;
  const byId = d.getElementById.bind(d);
  const sel = makeSelect(d, 'recipeCategory');
  d.getElementById = id => byId(id) || d.createElementWithId(id);
  const grid = d.getElementById('ingGrid');
  grid.insertAdjacentHTML = () => {};
  const recipeModal = d.getElementById('recipeCreateModal');
  d.getElementById('recipeCreateOverlay').querySelector = s => s === '#recipeCreateModal' ? recipeModal : null;
  Object.assign(h.context, {HTMLElement:MiniElement, HTMLInputElement:MiniElement, MutationObserver:class { observe(){} }, FileReader:class {},
    Event:function(type, init){ return createEvent(type, init || {}); }});
  h.window.Event = h.context.Event;
  const sync = () => Object.assign(h.context, h.window, {window:h.window});
  const load = file => { h.loadClassicScript(path.join(root, 'assets/js', file)); sync(); };
  const cm = {};
  ['name','cat','kcal','p','c','f','note'].forEach(key => { cm[key] = d.createElement('input'); });
  load('core/01-dom-refs-and-storage.js');
  load('core/04-data-contracts-and-state.js');
  h.window.NutriIngredients = {ui:{cm, ingGrid:grid, closeCreateModal(){}, openCreateModal(){}, setCreateMode(){}}};
  load('features/ingredients/02-cards-filters-manual.js');
  h.window.NutriIngredients.ui.applyIngredientFilters = () => {};
  load('features/ingredients/03-storage-and-backup.js');
  load('features/ingredients/04-page-interactions-detail-thumb.js');
  load('domain/01-recipe-domains.js');
  load('features/recipes/03-store-runtime.js');
  load('features/recipes/04-recipe-editor-runtime.js');
  h.window.openRecipeCreateModal = () => {};
  h.window.closeRecipeCreateModal = () => {};
  sync();
  h.window.populateRecipeCategorySelect(sel);
  return {h, d, w:h.window, sel, E:h.window.RecipeEditor, storage,
    stored(id){ return JSON.parse(storage.getItem(REC)).find(r => r.id === id); },
    temp(){ return sel.options.filter(o => o.getAttribute('data-category-unavailable') !== null); }};
}
const withCats = cats => new MemoryStorage({[ING]:JSON.stringify([ingredient]), [CATS]:JSON.stringify(cats),
  [REC]:JSON.stringify([recipe('r1', 'Bol', 'user_test'), recipe('r2', 'Soupe', 'autre')])});
const rename = (app, name) => { app.d.getElementById('recipeName').value = name; };

test('le sélecteur simulé refuse une valeur sans option, comme le navigateur', () => {
  const app = boot(withCats([]));
  app.sel.value = 'inconnue';
  assert.equal(app.sel.value, '');
});

test('catégorie disponible : identifiant conservé, aucune option temporaire', () => {
  const app = boot(withCats([{id:'user_test', label:'Test', color:'#D7A27E'}]));
  app.E.openById('r1');
  assert.equal(app.sel.value, 'user_test');
  assert.equal(app.temp().length, 0);
  rename(app, 'Bol 2');
  assert.equal(app.E.save(), true);
  assert.equal(app.stored('r1').categoryId, 'user_test');
  assert.equal(app.stored('r1').name, 'Bol 2');
});

test('catégorie absente : un simple changement de nom conserve l’identifiant d’origine', () => {
  const app = boot(withCats([]));
  app.E.openById('r1');
  assert.equal(app.sel.value, 'user_test');
  assert.equal(app.temp().length, 1);
  assert.equal(app.temp()[0].textContent, LABEL + ' (user_test)');
  rename(app, 'Bol 2');
  assert.equal(app.E.save(), true);
  assert.equal(app.stored('r1').categoryId, 'user_test');
  assert.equal(app.stored('r1').name, 'Bol 2');
  assert.equal(app.stored('r2').categoryId, 'autre');
});

test('catégorie absente : un choix volontaire de l’utilisateur est enregistré', () => {
  const app = boot(withCats([]));
  app.E.openById('r1');
  app.sel.value = 'autre';
  assert.equal(app.E.save(), true);
  assert.equal(app.stored('r1').categoryId, 'autre');
});

test('catégorie absente : deux ouvertures de suite ne créent qu’une option temporaire', () => {
  const app = boot(withCats([]));
  app.E.openById('r1');
  app.E.openById('r1');
  assert.equal(app.temp().length, 1);
  assert.equal(app.sel.value, 'user_test');
});

test('l’option temporaire ne fuit pas vers une autre recette', () => {
  const app = boot(withCats([]));
  app.E.openById('r1');
  app.E.openById('r2');
  assert.equal(app.temp().length, 0);
  assert.equal(app.sel.value, 'autre');
  rename(app, 'Soupe 2');
  assert.equal(app.E.save(), true);
  assert.equal(app.stored('r2').categoryId, 'autre');
  assert.equal(app.stored('r1').categoryId, 'user_test');
});

test('l’option temporaire ne fuit pas vers une nouvelle recette', () => {
  const app = boot(withCats([]));
  app.E.openById('r1');
  app.E.clear();
  assert.equal(app.temp().length, 0);
  assert.equal(app.sel.value, 'autre');
  rename(app, 'Nouvelle');
  assert.equal(app.E.save(), true);
  const created = JSON.parse(app.storage.getItem(REC)).find(r => r.name === 'Nouvelle');
  assert.equal(created.categoryId, 'autre');
  assert.equal(app.stored('r1').categoryId, 'user_test');
});

test('vider l’éditeur ne déplace pas une catégorie disponible déjà choisie', () => {
  const app = boot(withCats([{id:'user_test', label:'Test', color:'#D7A27E'}]));
  app.E.openById('r1');
  app.E.clear();
  assert.equal(app.sel.value, 'user_test');
});

test('reconstruire la liste des catégories retire l’option temporaire sans en laisser de trace', () => {
  const app = boot(withCats([]));
  app.E.openById('r1');
  app.w.populateRecipeCategorySelect(app.sel);
  assert.equal(app.temp().length, 0);
  assert.equal(app.sel.options.some(o => o.value === 'user_test'), false);
});
