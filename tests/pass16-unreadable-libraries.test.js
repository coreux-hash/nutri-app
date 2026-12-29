'use strict';
// Passe 16 (v18.1.8, constat Y) : une bibliothèque d'ingrédients ou de recettes illisible n'est jamais réécrite.
// Les scripts réels sont chargés dans le harnais. Aucun navigateur ici : voir qa/p5.py (images, écrans).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {MemoryStorage, MiniElement, createBrowserHarness} = require('./helpers/browser-harness');

const root = path.join(__dirname, '..');
const ING = 'nutriapp.ingredients.v2';
const REC = 'nutriapp.recipes.v2';
const MEALS = 'nutriapp.meals.v2';
const V1 = {[ING]:'nutriapp.ingredients.v1', [REC]:'nutriapp.recipes.v1'};

// Journalise chaque écriture et chaque suppression ; peut refuser une clé en écriture ou en lecture.
class GuardedStorage extends MemoryStorage {
  constructor(initial){ super(initial); this.deny = ''; this.denyRead = ''; this.writes = []; }
  getItem(key){
    if(String(key) === this.denyRead) throw new Error('lecture refusée');
    return super.getItem(key);
  }
  setItem(key, value){
    if(String(key) === this.deny){ const e = new Error('quota'); e.name = 'QuotaExceededError'; throw e; }
    this.writes.push(String(key));
    super.setItem(key, value);
  }
  removeItem(key){ this.writes.push('remove:' + String(key)); super.removeItem(key); }
}
const ingredient = {id:'i1', name:'Avoine', categoryId:'cereales_feculents', kcal:389, p:17, carbs:66, fat:7, note:'fictif'};
const recipe = {id:'r1', name:'Bol', categoryId:'autre', parts:2, rows:[{ingredientId:'i1', ingredientName:'Avoine', qty:100, unit:'g'}]};
const good = {[ING]:JSON.stringify([ingredient]), [REC]:JSON.stringify([recipe])};
const BAD = {
  'texte tronqué':JSON.stringify([ingredient, {...ingredient, id:'i2', name:'Riz'}]).slice(0, -40),
  'objet':'{"a":1}',
  'null':'null'
};
const backup = () => ({meta:{schema:'backup.v3'}, ingredients:[{...ingredient, id:'b1', name:'Lentilles'}], recipes:[{...recipe, id:'b2', name:'Dahl', rows:[]}], menus:[]});

function boot(storage){
  const alerts = [];
  const h = createBrowserHarness({localStorage:storage, window:{alert(m){ alerts.push(String(m)); }, confirm(){ return true; }}});
  const d = h.document;
  const byId = d.getElementById.bind(d);
  d.getElementById = id => byId(id) || d.createElementWithId(id);
  const grid = d.getElementById('ingGrid');
  grid.insertAdjacentHTML = () => {};
  Object.assign(h.context, {HTMLElement:MiniElement, HTMLInputElement:MiniElement, MutationObserver:class { observe(){} }, FileReader:class {}});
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
  load('domain/01-recipe-domains.js');
  load('features/recipes/03-store-runtime.js');
  const events = {ing:0, rec:0};
  h.window.NutriStore.subscribe('ingredients:changed', () => { events.ing += 1; });
  h.window.NutriStore.subscribe('recipes:changed', () => { events.rec += 1; });
  h.window.NutriArchive = {computeUsage:() => new Map()};
  sync();
  return {w:h.window, events, storage, alerts};
}
const plain = value => JSON.parse(JSON.stringify(value)); // les tableaux du harnais viennent d'un autre contexte
const touched = (storage, key) => storage.writes.filter(entry => entry === key || entry === 'remove:' + key);

test('trois états : absente, lisible, illisible', () => {
  const app = boot(new GuardedStorage({}));
  const state = value => { value === undefined ? MemoryStorage.prototype.removeItem.call(app.storage, REC) : MemoryStorage.prototype.setItem.call(app.storage, REC, value); return app.w.NutriStorage.libraryState(REC); };
  assert.equal(state(undefined), 'absent');
  assert.equal(state(''), 'absent');
  assert.equal(state('[]'), 'ok');
  assert.equal(state(good[REC]), 'ok');
  for(const value of Object.values(BAD)) assert.equal(state(value), 'unreadable');
  for(const value of ['42', '"texte"', 'true']) assert.equal(state(value), 'unreadable');
  app.storage.denyRead = REC;
  assert.equal(state(good[REC]), 'unreadable', 'une lecture refusée ne vaut pas absence');
});

for(const [label, key, other, lib, setter, getter, ev] of [
  ['ingrédients', ING, REC, 'Ingrédients', 'setIngredients', 'getIngredients', 'ing'],
  ['recettes', REC, ING, 'Recettes', 'setRecipes', 'getRecipes', 'rec']
]){
  for(const [kind, bad] of Object.entries(BAD)){
    test(`${label}, ${kind} : démarrage, enregistrement et second démarrage laissent la valeur brute intacte`, () => {
      const v1 = JSON.stringify([key === ING ? {...ingredient, id:'v1'} : {...recipe, id:'v1'}]);
      const storage = new GuardedStorage({...good, [key]:bad, [V1[key]]:v1});
      const app = boot(storage);
      assert.equal(storage.getItem(key), bad);
      assert.deepEqual(touched(storage, key), [], 'aucune écriture au démarrage');
      assert.equal(app.w.NutriStorage.libraryState(key), 'unreadable');
      assert.equal(app.w.NutriStore[getter]().length, 0);

      // Enregistrement : refus, aucun événement, texte propre à ce cas.
      assert.equal(app.w.NutriStore[setter]([key === ING ? ingredient : recipe]), false);
      assert.equal(app.w.NutriStore[setter]([]), false);
      if(key === REC){
        assert.equal(app.w.NutriStore.saveRecipe(recipe), null);
        assert.equal(app.w.NutriIngredients.store.setRecipeStoreSnapshot([recipe]), false);
      }else{
        assert.equal(app.w.NutriIngredients.store.upsertIngredientInStore(ingredient), false);
        assert.equal(app.w.NutriIngredients.store.setIngredientStoreSnapshot([ingredient]), false);
      }
      assert.equal(app.w.NutriStorage.writeJSON(key, []), false);
      assert.equal(app.w.NutriStorage.set(key, '[]'), false);
      assert.equal(app.w.NutriStorage.remove(key), false);
      assert.equal(app.events[ev], 0);
      const message = app.w.NutriStorageNotice.message(lib);
      assert.match(message, /^Enregistrement refusé : les (ingrédients|recettes) stockés dans ce navigateur sont illisibles\./);
      assert.match(message, /valeur d’origine est conservée/);
      assert.match(app.w.NutriStorageNotice.message(key === ING ? 'Recettes' : 'Ingrédients'), /^Enregistrement impossible/);

      // Export, fusion, restauration sans option, transaction directe : refus avant toute écriture.
      assert.throws(() => app.w.NutriAppData.exportAll(), err => err.code === 'NUTRIAPP_UNREADABLE' && /Export refusé/.test(err.message) && err.message.includes(lib));
      storage.writes.length = 0;
      for(const out of [app.w.NutriAppData.importAll(backup(), {mode:'merge'}), app.w.NutriAppData.importAll(backup()),
        app.w.NutriAppData.importAll(backup(), {mode:'merge', replaceUnreadable:true}), app.w.NutriAppData.commitStorageSnapshot(backup())]){
        assert.equal(out.ok, false);
        assert.match(out.error, /illisible/);
        assert.deepEqual(Array.from(out.unreadable), [lib]);
      }
      assert.deepEqual(storage.writes, [], 'ni ingrédients, ni recettes, ni menus');

      // L'autre bibliothèque reste utilisable.
      assert.equal(app.w.NutriStore[setter === 'setIngredients' ? 'setRecipes' : 'setIngredients']([key === ING ? {...recipe, name:'Bol 2'} : {...ingredient, name:'Avoine 2'}]), true);
      assert.match(storage.getItem(other), / 2"/);

      // Second démarrage, v1 présente : la v2 n'est pas remplacée.
      storage.writes.length = 0;
      boot(storage);
      boot(storage);
      assert.equal(storage.getItem(key), bad);
      assert.equal(storage.getItem(V1[key]), v1);
      assert.deepEqual(touched(storage, key), []);
    });
  }
}

test('lecture refusée de la clé ingrédients : rien n’est écrit au démarrage, même avec une v1', () => {
  const storage = new GuardedStorage({...good, [V1[ING]]:JSON.stringify([{...ingredient, id:'v1'}])});
  storage.denyRead = ING;
  const app = boot(storage);
  assert.deepEqual(touched(storage, ING), []);
  assert.equal(app.w.NutriStore.setIngredients([]), false);
  storage.denyRead = '';
  assert.equal(storage.getItem(ING), good[ING]);
});

test('restauration complète avec l’option explicite : remplace la valeur illisible', () => {
  const storage = new GuardedStorage({...good, [ING]:BAD.null});
  const app = boot(storage);
  const blocked = app.w.NutriAppData.unreadableLibraries();
  assert.deepEqual(plain(blocked.map(lib => [lib.label, lib.slug, lib.raw])), [['Ingrédients', 'ingredients', 'null']]);
  const out = app.w.NutriAppData.importAll(backup(), {mode:'replace', replaceUnreadable:true});
  assert.equal(out.ok, true);
  assert.deepEqual(JSON.parse(storage.getItem(ING)).map(x => x.name), ['Lentilles']);
  assert.deepEqual(JSON.parse(storage.getItem(REC)).map(x => x.name), ['Dahl']);
  assert.equal(app.w.NutriAppData.unreadableLibraries().length, 0);
  assert.equal(app.w.NutriAppData.exportAll().ingredients.length, 1);
});

test('restauration complète interrompue : la valeur illisible d’origine est remise en place', () => {
  for(const [key, later] of [[ING, REC], [ING, MEALS], [REC, MEALS]]){
    const storage = new GuardedStorage({...good, [key]:BAD['texte tronqué']});
    const app = boot(storage);
    const before = {[ING]:storage.getItem(ING), [REC]:storage.getItem(REC), [MEALS]:storage.getItem(MEALS)};
    storage.deny = later;
    const out = app.w.NutriAppData.importAll(backup(), {mode:'replace', replaceUnreadable:true});
    assert.equal(out.ok, false);
    assert.deepEqual({[ING]:storage.getItem(ING), [REC]:storage.getItem(REC), [MEALS]:storage.getItem(MEALS)}, before);
  }
});

test('deux bibliothèques illisibles : message au pluriel, export et import refusés', () => {
  const storage = new GuardedStorage({[ING]:BAD.objet, [REC]:BAD.null});
  const app = boot(storage);
  assert.match(app.w.NutriAppData.exportBlockedMessage(), /les bibliothèques Ingrédients et Recettes stockées dans ce navigateur sont illisibles/);
  assert.equal(app.w.NutriAppData.importAll(backup()).ok, false);
  assert.equal(storage.getItem(ING), BAD.objet);
  assert.equal(storage.getItem(REC), BAD.null);
});

test('non-régression : sans données, chaîne vide, tableau vide, bibliothèque normale, migration v1', () => {
  let storage = new GuardedStorage({});
  let app = boot(storage);
  assert.equal(storage.getItem(ING), '[]');
  assert.equal(storage.getItem(REC), null);
  assert.equal(app.w.NutriAppData.exportBlockedMessage(), '');
  assert.equal(app.w.NutriStore.setRecipes([recipe]), true);
  assert.equal(app.w.NutriStore.setIngredients([ingredient]), true);

  for(const empty of ['', '[]']){
    storage = new GuardedStorage({[ING]:empty, [REC]:empty});
    app = boot(storage);
    assert.equal(storage.getItem(ING), '[]');
    assert.equal(storage.getItem(REC), empty);
    assert.equal(app.w.NutriStore.setRecipes([recipe]), true);
    assert.equal(app.w.NutriStore.setIngredients([ingredient]), true);
    assert.equal(app.w.NutriAppData.exportAll().recipes.length, 1);
  }

  storage = new GuardedStorage(good);
  app = boot(storage);
  assert.deepEqual(JSON.parse(storage.getItem(ING)).map(x => x.name), ['Avoine']);
  assert.equal(storage.getItem(REC), good[REC]);
  assert.match(app.w.NutriStorageNotice.message('Ingrédients'), /^Enregistrement impossible : le navigateur a refusé l’écriture/);
  assert.equal(app.w.NutriAppData.importAll(backup(), {mode:'merge'}).ok, true);
  assert.deepEqual(plain(app.w.NutriAppData.exportAll().ingredients.map(x => x.name).sort()), ['Avoine', 'Lentilles']);
  assert.equal(app.w.NutriAppData.importAll(backup()).ok, true);
  assert.deepEqual(plain(app.w.NutriAppData.exportAll().ingredients.map(x => x.name)), ['Lentilles']);

  const oldRecipes = JSON.stringify([{...recipe, id:'o2'}]);
  storage = new GuardedStorage({[V1[ING]]:JSON.stringify([{...ingredient, id:'o1', name:'Ancien'}]), [V1[REC]]:oldRecipes});
  boot(storage);
  assert.deepEqual(JSON.parse(storage.getItem(ING)).map(x => x.name), ['Ancien']);
  assert.equal(storage.getItem(REC), oldRecipes);
  // Règle v18.1.7 conservée : une v2 ingrédients égale à [] est de nouveau remplie depuis la v1.
  storage.setItem(ING, '[]');
  boot(storage);
  assert.deepEqual(JSON.parse(storage.getItem(ING)).map(x => x.name), ['Ancien']);
});

test('images : le nettoyage est suspendu tant qu’une bibliothèque gérée est illisible', () => {
  const store = require('../assets/js/core/00-image-store.js');
  for(const value of [null, undefined, '', '[]', good[ING]]) assert.equal(store.isUnreadable(value), false);
  for(const value of [...Object.values(BAD), '42', '[{"thumb":"nutriimg:abc"']) assert.equal(store.isUnreadable(value), true);
  const src = fs.readFileSync(path.join(root, 'assets/js/core/00-image-store.js'), 'utf8');
  const gc = src.slice(src.indexOf('function scheduleGc()'), src.indexOf('function install()'));
  const guard = gc.indexOf('if(Object.keys(MANAGED).some(k => isUnreadable(rawGet(k)))) return;');
  assert.ok(guard > 0 && guard < gc.indexOf('referencedIds()'), 'le contrôle précède le calcul des images à supprimer');
  assert.ok(guard < gc.indexOf('store.delete'));
});

test('fenêtre de sauvegarde : export contrôlé avant exportAll, remplacement en deux temps', () => {
  const src = fs.readFileSync(path.join(root, 'assets/js/core/02-modal-and-form-runtime.js'), 'utf8');
  assert.ok(src.indexOf('NutriAppData.exportBlockedMessage()') < src.indexOf('NutriAppData.exportAll()'));
  const apply = src.slice(src.indexOf("byId('btnIngJsonApply')"));
  const download = apply.indexOf('downloadRawLibraries(unreadable)');
  const firstReturn = apply.indexOf('return;', download);
  const write = apply.indexOf('NutriAppData.importAll(');
  assert.ok(download > 0 && firstReturn > download && firstReturn < write, 'le premier clic télécharge et n’écrit rien');
  assert.ok(apply.indexOf('replaceUnreadable = true') < write);
});
