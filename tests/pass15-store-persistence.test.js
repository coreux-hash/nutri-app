'use strict';
// Passe 15 (v18.1.7, constat B) : persistance des ingrédients et des recettes.
// Les scripts réels sont chargés dans le harnais. Aucun navigateur ici : voir qa/p4.py.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {MemoryStorage, MiniElement, createEvent, createBrowserHarness} = require('./helpers/browser-harness');

const root = path.join(__dirname, '..');
const ING = 'nutriapp.ingredients.v2';
const REC = 'nutriapp.recipes.v2';
const CATS = 'nutriapp_recipeCatsCustom_v1';
const REFUS = /Enregistrement impossible/;

class GuardedStorage extends MemoryStorage {
  constructor(initial){ super(initial); this.deny = ''; this.writes = []; }
  setItem(key, value){
    if(String(key) === this.deny){ const e = new Error('quota'); e.name = 'QuotaExceededError'; throw e; }
    this.writes.push(String(key));
    super.setItem(key, value);
  }
}
const ingredient = {id:'i1', name:'Avoine', categoryId:'cereales_feculents', profile:'liquid', allowedUnits:['g','ml','tbsp'],
  defaultUnit:'ml', conversions:{pieceWeightG:0,mlWeightG:1.03,tbspWeightG:15,tspWeightG:5}, kcal:389, p:17, carbs:66, fat:7,
  note:'CIQUAL', thumb:'data:image/png;base64,AAAA', sourceId:'src-i', createdAt:'2026-01-01T00:00:00.000Z', updatedAt:'2026-01-02T00:00:00.000Z'};
const recipe = {id:'r1', name:'Bol', categoryId:'user_test', tags:'matin, froid', parts:2, cookedWeight:310, prepTime:'5 min', prep:'Mélanger',
  thumbDataUrl:'data:image/png;base64,BBBB', sourceId:'src-r', createdAt:'2026-01-01T00:00:00.000Z', updatedAt:'2026-01-02T00:00:00.000Z',
  rows:[{categoryId:'cereales_feculents', ingredientId:'i1', ingredientName:'Avoine', qty:100, unit:'g'}]};

function boot(storage){
  const alerts = [];
  const h = createBrowserHarness({localStorage:storage, window:{alert(m){ alerts.push(String(m)); }}});
  const d = h.document;
  const byId = d.getElementById.bind(d);
  // Page complète simulée : tout ID demandé existe.
  d.getElementById = id => byId(id) || d.createElementWithId(id);
  const grid = d.getElementById('ingGrid');
  grid.added = 0;
  grid.insertAdjacentHTML = () => { grid.added += 1; };
  const recipeModal = d.getElementById('recipeCreateModal');
  d.getElementById('recipeCreateOverlay').querySelector = s => s === '#recipeCreateModal' ? recipeModal : null;
  Object.assign(h.context, {HTMLElement:MiniElement, HTMLInputElement:MiniElement, MutationObserver:class { observe(){} }, FileReader:class {}});
  const sync = () => Object.assign(h.context, h.window, {window:h.window});
  const load = file => { h.loadClassicScript(path.join(root, 'assets/js', file)); sync(); };
  const calls = {closeIngredient:0, closeRecipe:0};
  const cm = {};
  ['name','cat','kcal','p','c','f','note'].forEach(key => { cm[key] = d.createElement('input'); });
  load('core/01-dom-refs-and-storage.js');
  load('core/04-data-contracts-and-state.js');
  h.window.NutriIngredients = {ui:{cm, ingGrid:d.getElementById('ingGrid'), closeCreateModal(){ calls.closeIngredient += 1; }, openCreateModal(){}, setCreateMode(){}}};
  load('features/ingredients/02-cards-filters-manual.js');
  h.window.NutriIngredients.ui.applyIngredientFilters = () => {};
  load('features/ingredients/03-storage-and-backup.js');
  load('features/ingredients/04-page-interactions-detail-thumb.js');
  load('domain/01-recipe-domains.js');
  load('features/recipes/03-store-runtime.js');
  load('features/recipes/04-recipe-editor-runtime.js');
  h.window.closeRecipeCreateModal = () => { calls.closeRecipe += 1; };
  const events = {ing:0, rec:0};
  h.window.NutriStore.subscribe('ingredients:changed', () => { events.ing += 1; });
  h.window.NutriStore.subscribe('recipes:changed', () => { events.rec += 1; });
  h.window.NutriArchive = {computeUsage:() => new Map()};
  sync();
  storage.writes.length = 0;
  grid.added = 0; // le rendu de démarrage ne compte pas
  return {h, d, w:h.window, cm, alerts, calls, events, storage,
    noticeOf(id){ return d.getElementById(id).children.filter(n => n.getAttribute('role') === 'alert').map(n => n.textContent).join(' '); }};
}
const seeded = () => new GuardedStorage({[ING]:JSON.stringify([ingredient]), [REC]:JSON.stringify([recipe]),
  [CATS]:JSON.stringify([{id:'user_test', label:'Test', color:'#D7A27E'}])});
const read = (storage, key) => JSON.parse(storage.getItem(key));
const plain = value => JSON.parse(JSON.stringify(value));

for(const [label, key, set, mem, ev, next] of [
  ['ingrédients', ING, 'setIngredients', 'ingredients', 'ing', {...ingredient, name:'Avoine 2'}],
  ['recettes', REC, 'setRecipes', 'recipes', 'rec', {...recipe, name:'Bol 2'}]
]){
  test(`façade ${label} : refus = false, mémoire et stockage identiques, aucun événement ni rafraîchissement`, () => {
    const app = boot(seeded());
    const before = app.storage.getItem(key);
    app.w.NutriStore[set.replace('set','get')]();
    const memory = plain(app.w[mem]);
    let refresh = 0;
    app.w.NutriAppFilters.applyIngredients = () => { refresh += 1; };
    app.storage.deny = key;
    assert.equal(app.w.NutriStore[set]([next]), false);
    assert.equal(app.w.NutriStore[set]([]), false);
    assert.equal(app.storage.getItem(key), before);
    assert.deepEqual(plain(app.w[mem]), memory);
    assert.equal(app.w[mem][0].name, read(app.storage, key)[0].name);
    assert.deepEqual(app.events, {ing:0, rec:0});
    assert.equal(refresh, 0);
    app.storage.deny = '';
    assert.equal(app.w.NutriStore[set]([next]), true);
    assert.equal(app.events[ev], 1);
    assert.equal(app.w[mem][0].name, next.name);
  });
}

test('refus croisé : une clé refusée ne bloque pas l’autre', () => {
  const app = boot(seeded());
  app.storage.deny = ING;
  assert.equal(app.w.NutriStore.setRecipes([recipe]), true);
  app.storage.deny = REC;
  assert.equal(app.w.NutriStore.setIngredients([ingredient]), true);
});

test('saveRecipe et deleteRecipe propagent l’échec', () => {
  const app = boot(seeded());
  const before = app.storage.getItem(REC);
  app.storage.deny = REC;
  assert.equal(app.w.NutriStore.saveRecipe({...recipe, name:'X'}), null);
  assert.equal(app.w.NutriStore.saveRecipe({id:'r2', name:'Neuve'}), null);
  assert.equal(app.w.NutriStore.deleteRecipe('r1'), false);
  assert.equal(app.storage.getItem(REC), before);
  assert.equal(app.events.rec, 0);
  app.storage.deny = '';
  assert.equal(app.w.NutriStore.saveRecipe({...recipe, name:'X'}).name, 'X');
  assert.equal(app.w.NutriStore.deleteRecipe('absente'), false);
  assert.equal(app.w.NutriStore.deleteRecipe('r1'), true);
});

test('création d’ingrédient : refus visible, saisie intacte, aucune carte, puis valeurs relues', () => {
  const app = boot(seeded());
  const before = app.storage.getItem(ING);
  Object.assign(app.cm.name, {value:'Skyr'}); app.cm.kcal.value = '63'; app.cm.p.value = '11'; app.cm.c.value = '3,6'; app.cm.f.value = '0,2'; app.cm.note.value = 'étiquette';
  app.storage.deny = ING;
  app.w.NutriIngredients.ui.saveManual();
  assert.match(app.noticeOf('createModal'), REFUS);
  assert.deepEqual([app.cm.name.value, app.cm.kcal.value, app.cm.p.value, app.cm.c.value, app.cm.f.value, app.cm.note.value], ['Skyr','63','11','3,6','0,2','étiquette']);
  assert.equal(app.calls.closeIngredient, 0);
  assert.equal(app.d.getElementById('ingGrid').added, 0);
  assert.equal(app.events.ing, 0);
  assert.equal(app.storage.getItem(ING), before);

  app.storage.deny = '';
  app.w.NutriIngredients.ui.saveManual();
  assert.equal(app.calls.closeIngredient, 1);
  assert.equal(app.noticeOf('createModal'), '');
  assert.equal(app.cm.name.value, '');
  const again = boot(new GuardedStorage(Object.fromEntries(app.storage.values)));
  const saved = again.w.NutriStore.getIngredients().filter(x => x.name === 'Skyr');
  assert.equal(saved.length, 1);
  assert.deepEqual([saved[0].kcal, saved[0].p, saved[0].carbs, saved[0].fat, saved[0].note], [63, 11, 3.6, 0.2, 'étiquette']);
});

test('renommage d’ingrédient : refus visible, puis tous les champs existants conservés', () => {
  const app = boot(seeded());
  app.w.NutriAppOpenCreate(app.w.NutriStore.getIngredients()[0]);
  app.cm.name.value = 'Avoine fine';
  app.storage.deny = ING;
  app.w.NutriIngredients.ui.saveManual();
  assert.match(app.noticeOf('createModal'), REFUS);
  assert.equal(app.cm.name.value, 'Avoine fine');
  assert.equal(app.calls.closeIngredient, 0);
  assert.equal(app.w.ING_STORE[0].name, 'Avoine');
  assert.equal(read(app.storage, ING)[0].name, 'Avoine');
  app.storage.deny = '';
  app.w.NutriIngredients.ui.saveManual();
  const list = read(app.storage, ING);
  assert.equal(list.length, 1);
  assert.equal(list[0].id, 'i1');
  assert.equal(list[0].name, 'Avoine fine');
  ['thumb','sourceId','createdAt','kcal','p','carbs','fat','note'].forEach(k => assert.deepEqual(list[0][k], ingredient[k], k));
});

test('duplication d’ingrédient : refus signalé, puis une seule écriture et un seul événement', () => {
  const app = boot(seeded());
  const page = app.d.getElementById('pageIngredients');
  const card = {dataset:{id:'i1'}, querySelector:() => null, remove(){ throw new Error('carte retirée'); }};
  const act = action => { const b = {dataset:{action}, closest:s => s === '.card' ? card : null};
    page.dispatchEvent(createEvent('click', {target:{closest:s => s === '.kebabMenu button' ? b : null}})); };
  app.storage.deny = ING;
  act('duplicate');
  assert.match(app.alerts.join(), REFUS);
  assert.equal(app.events.ing, 0);
  act('delete');
  assert.match(app.alerts.join(), /Suppression refusée/);
  assert.equal(app.events.ing, 0);
  assert.equal(app.w.ING_STORE.length, 1);
  app.storage.deny = '';
  act('duplicate');
  assert.equal(app.events.ing, 1);
  assert.equal(app.storage.writes.filter(k => k === ING).length, 1);
  assert.equal(read(app.storage, ING).length, 2);
});

test('suppression unitaire et groupée d’ingrédient : échec propagé', () => {
  const app = boot(seeded());
  const before = app.storage.getItem(ING);
  app.storage.deny = ING;
  assert.equal(app.w.NutriAppData.deleteIngredientById('i1'), false);
  assert.deepEqual(plain(app.w.NutriAppData.deleteIngredientsByIds(['i1'])), {ok:false, removed:0});
  assert.equal(app.storage.getItem(ING), before);
  assert.equal(app.w.ING_STORE.length, 1);
  app.storage.deny = '';
  assert.deepEqual(plain(app.w.NutriAppData.deleteIngredientsByIds(['i1'])), {ok:true, removed:1});
  assert.equal(read(app.storage, ING).length, 0);
});

test('retrait de photo d’ingrédient : refus sans altérer la mémoire', () => {
  const app = boot(seeded());
  const button = new MiniElement('button', app.d); button.classList.add('thumbRemove');
  const card = new MiniElement('article', app.d); card.setAttribute('data-id', 'i1');
  const wrap = new MiniElement('div', app.d);
  button.closest = s => s === '.card' ? card : (s === '.thumb' ? wrap : null);
  app.storage.deny = ING;
  app.d.dispatchEvent(createEvent('click', {target:button}));
  assert.match(app.alerts.join(), REFUS);
  assert.equal(button.classList.contains('hidden'), false);
  assert.equal(app.w.ING_STORE[0].thumb, ingredient.thumb);
  app.storage.deny = '';
  app.d.dispatchEvent(createEvent('click', {target:button}));
  assert.equal(read(app.storage, ING)[0].thumb, '');
});

test('création de recette : refus visible, éditeur ouvert, aucun succès, puis une seule copie', () => {
  const app = boot(seeded());
  const E = app.w.RecipeEditor;
  E.clear();
  app.d.getElementById('recipeName').value = 'Soupe';
  app.d.getElementById('cmRecipePrep').value = 'Mixer';
  app.d.getElementById('recipePortions').value = '4';
  app.storage.deny = REC;
  assert.equal(E.save(), false);
  assert.match(app.d.getElementById('cmRecipeStatus').textContent, REFUS);
  assert.match(app.noticeOf('recipeCreateModal'), REFUS);
  assert.equal(E.editId, '');
  assert.equal(app.calls.closeRecipe, 0);
  assert.equal(app.events.rec, 0);
  assert.equal(app.d.getElementById('recipeName').value, 'Soupe');
  app.storage.deny = '';
  assert.equal(E.save(), true);
  assert.match(app.d.getElementById('cmRecipeStatus').textContent, /Recette enregistrée/);
  assert.equal(app.calls.closeRecipe, 1);
  const again = boot(new GuardedStorage(Object.fromEntries(app.storage.values)));
  const saved = again.w.NutriStore.getRecipes().filter(r => r.name === 'Soupe');
  assert.equal(saved.length, 1);
  assert.deepEqual([saved[0].prep, saved[0].parts], ['Mixer', 4]);
});

test('duplication et suppression de recette : refus signalés, liste intacte', () => {
  const app = boot(seeded());
  const before = app.storage.getItem(REC);
  app.storage.deny = REC;
  assert.equal(app.w.RecipeEditor.duplicateById('r1'), false);
  assert.equal(app.w.RecipeEditor.deleteById('r1'), false);
  assert.equal(app.alerts.filter(m => REFUS.test(m)).length, 2);
  assert.equal(app.events.rec, 0);
  assert.equal(app.storage.getItem(REC), before);
  app.storage.deny = '';
  assert.equal(app.w.RecipeEditor.duplicateById('r1'), true);
  const list = read(app.storage, REC);
  assert.equal(list.length, 2);
  ['tags','cookedWeight','prepTime','thumbDataUrl','sourceId','createdAt'].forEach(k => list.forEach(r => assert.deepEqual(r[k], recipe[k], k)));
  assert.equal(app.w.RecipeEditor.deleteById('r1'), true);
  assert.equal(read(app.storage, REC).length, 1);
});

test('suppression de catégorie (domaine) : la catégorie reste si les recettes ne peuvent pas être déplacées', () => {
  const app = boot(seeded());
  app.storage.deny = REC;
  assert.equal(app.w.CategoryDomain.deleteRecipeCategory('user_test'), false);
  assert.equal(read(app.storage, CATS).length, 1);
  assert.equal(read(app.storage, REC)[0].categoryId, 'user_test');
  app.storage.deny = '';
  assert.equal(app.w.CategoryDomain.deleteRecipeCategory('user_test'), true);
  assert.equal(read(app.storage, CATS).length, 0);
  assert.equal(read(app.storage, REC)[0].categoryId, 'autre');
});
