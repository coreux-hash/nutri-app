'use strict';
// Passe 20 (v18.1.12, constat W) : une entrée non reconnue (non-objet ou tableau) dans une liste lisible
// de nutriapp.ingredients.v2, nutriapp.recipes.v2 ou nutriapp.meals.v2 n'est plus retirée en silence.
// Règle décidée (option A, seuil S2) : la bibliothèque reste consultable, toute écriture est refusée,
// l'export reste permis sans l'entrée, et seule la restauration complète avec l'option explicite la retire.
// Les scripts réels sont chargés dans le harnais. Aucun navigateur ici : voir qa/p9.py.
// PASS20_ROOT=<dossier d'une autre version> rejoue les mêmes tests contre ses scripts (contrôle inverse).
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const {MemoryStorage, MiniElement, createEvent, createBrowserHarness} = require('./helpers/browser-harness');

const root = process.env.PASS20_ROOT ? path.resolve(process.env.PASS20_ROOT) : path.join(__dirname, '..');
const ING = 'nutriapp.ingredients.v2';
const REC = 'nutriapp.recipes.v2';
const MEALS = 'nutriapp.meals.v2';
const CATS = 'nutriapp_recipeCatsCustom_v1';
const KEYS = [ING, REC, MEALS, CATS];

// Journalise chaque écriture et chaque suppression ; peut refuser une clé en écriture.
class GuardedStorage extends MemoryStorage {
  constructor(initial){ super(initial); this.deny = ''; this.writes = []; }
  setItem(key, value){
    if(String(key) === this.deny){ const e = new Error('quota'); e.name = 'QuotaExceededError'; throw e; }
    this.writes.push(String(key));
    super.setItem(key, value);
  }
  removeItem(key){ this.writes.push('remove:' + String(key)); super.removeItem(key); }
}
const raw = (storage, key) => MemoryStorage.prototype.getItem.call(storage, key);
const STAMP = {createdAt:'2026-01-01T00:00:00.000Z', updatedAt:'2026-01-02T00:00:00.000Z'};
const ingredient = (id, name) => ({id, name, categoryId:'cereales_feculents', kcal:389, p:17, carbs:66, fat:7, note:'fictif', ...STAMP});
const recipe = (id, name, ingId, ingName) => ({id, name, categoryId:'autre', parts:2, rows:[{ingredientId:ingId, ingredientName:ingName, qty:100, unit:'g'}], ...STAMP});
const menu = (id, title, lines) => ({id, title, name:title, category:'', tags:'', objective:'', prep:'', origin:'saved', lines, ...STAMP});
const line = (id, kind, sourceId, name) => ({id, lane:'breakfast', kind, sourceId, name, meta:''});

const VALID = {
  [ING]:ingredient('i9', 'Riz local'),
  [REC]:recipe('r9', 'Plat local', 'i9', 'Riz local'),
  [MEALS]:menu('m9', 'Midi local', [line('l9', 'recipe', 'r9', 'Plat local')])
};
const LABEL = {[ING]:'Ingrédients', [REC]:'Recettes', [MEALS]:'Menus'};
// Seuil S2 : tout ce qui n'est pas un objet, plus les tableaux.
const FORMS = {'null':null, 'texte':'ancienne fiche', 'nombre':42, 'booléen':true, 'tableau':['x']};
const isRejected = entry => !entry || typeof entry !== 'object' || Array.isArray(entry);

// Profil local : les trois bibliothèques valides, l'une d'elles portant en plus l'entrée testée.
function local(key, entry){
  const data = {};
  [ING, REC, MEALS].forEach(k => { data[k] = JSON.stringify(k === key ? [VALID[k], entry] : [VALID[k]]); });
  return data;
}
const backup = () => ({meta:{app:'NutriApp', schema:'backup.v3'},
  ingredients:[ingredient('i1', 'Avoine')], recipes:[{...recipe('r1', 'Bol', 'i1', 'Avoine'), categoryId:'user_brunch'}],
  menus:[menu('m1', 'Matin', [line('a', 'recipe', 'r1', 'Bol'), line('b', 'ingredient', 'i1', 'Avoine')])],
  recipeCategories:[{id:'user_brunch', label:'Brunch', color:'#D36F45'}]});
const pack = withMenu => ({meta:{app:'NutriApp', schema:'exchange.v1', kind:'card_pack', title:'Paquet', counts:{ingredients:1, recipes:1, menus:withMenu ? 1 : 0}},
  primary:[withMenu ? {type:'menu', id:'m1', name:'Matin'} : {type:'recipe', id:'r1', name:'Bol'}],
  payload:{ingredients:[ingredient('i1', 'Avoine')], recipes:[recipe('r1', 'Bol', 'i1', 'Avoine')],
    menus:withMenu ? [menu('m1', 'Matin', [line('a', 'recipe', 'r1', 'Bol')])] : []},
  dependencies:{included:true, policy:'embed_required_cards', missing:[]},
  importPolicy:{defaultMode:'add_copy', conflictKey:'type_name', neverOverwriteSilently:true}});

function boot(storage){
  const h = createBrowserHarness({localStorage:storage, window:{alert(){}, confirm:() => true}});
  const d = h.document;
  const byId = d.getElementById.bind(d);
  d.getElementById = id => byId(id) || d.createElementWithId(id);
  d.getElementById('ingGrid').insertAdjacentHTML = () => {};
  Object.assign(h.context, {HTMLElement:MiniElement, HTMLInputElement:MiniElement, MutationObserver:class { observe(){} }, FileReader:class {}});
  const sync = () => Object.assign(h.context, h.window, {window:h.window});
  const load = file => { h.loadClassicScript(path.join(root, 'assets/js', file)); sync(); };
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
  load('features/shared/02-card-exchange.js');
  h.window.NutriArchive = {computeUsage:() => new Map()};
  sync();
  return {w:h.window, storage};
}
// app.before : valeurs des quatre clés juste après le démarrage (la bibliothèque Ingrédients saine y est normalisée, comme avant).
const start = initial => { const app = boot(new GuardedStorage(initial)); app.before = KEYS.map(key => raw(app.storage, key)); return app; };
const snapshot = storage => KEYS.map(key => raw(storage, key));
const touched = storage => storage.writes.filter(entry => KEYS.some(key => entry === key || entry === 'remove:' + key));
// Les tableaux rendus par les scripts viennent d'un autre contexte : Array.from les ramène dans celui du test.
const ids = list => Array.from(list, x => x.id);
const call = fn => { try{ return fn(); }catch(_){ return undefined; } };
// Un refus nomme la bibliothèque, parle d'entrée non reconnue, dit que rien n'a été écrit, n'annonce aucun succès.
function assertRefusal(out, opening, key){
  assert.equal(out.ok, false);
  assert.match(out.error, opening);
  assert.ok(out.error.includes(LABEL[key]), out.error);
  assert.match(out.error, /1 entrée non reconnue/);
  assert.match(out.error, /Rien n’a été écrit/);
  assert.match(out.error, /mode Remplacer/);
  assert.doesNotMatch(out.error, /ajouté|appliqué\.|terminé|illisible/i);
}

// ---------- Studio des menus (harnais de pass14) ----------
function bootStudio(storage){
  const h = createBrowserHarness({localStorage:storage, window:{confirm(){ return true; }}});
  const d = h.document;
  const el = {};
  ['pageMenus','mealName','mealCategory','mealTags','mealNote','mealPrep','menuEditorStatus','menuCount',
    'menusLibraryGrid','menusStorageEmpty','menuDetailOverlay','menuDetailBody','menuDetailTitle','menuDetailClose',
    'btnOpenCreateMenu','menuCreateOverlay','menuCreateModal','btnMenuCreateJumpStudio','btnMenuCreateSaveDraft',
    'menuCreateName','menuCreateStatus'].forEach(id => { el[id] = d.createElementWithId(id); });
  el.libraryView = d.createElement('section');
  el.editorView = d.createElement('section');
  el.pageMenus.querySelector = selector => ({'[data-menu-view="library"]':el.libraryView, '[data-menu-view="editor"]':el.editorView})[selector] || null;
  h.loadClassicScript(path.join(root, 'assets/js/core/04-data-contracts-and-state.js'));
  h.loadClassicScript(path.join(root, 'assets/js/ui/menus/02-menus-studio.js'));
  const hit = selector => ({closest:s => (s === selector ? {dataset:{}} : null)});
  return {
    el, api:h.window.NutriMenus,
    view(){ return el.editorView.classList.contains('is-active') ? 'editor' : (el.libraryView.classList.contains('is-active') ? 'library' : ''); },
    clickPage(selector){ el.pageMenus.dispatchEvent(createEvent('click', {target:hit(selector)})); },
    openSaved(id){
      const card = {dataset:{menuId:id, menuKind:'saved'}};
      const button = {dataset:{menuOpenEditor:'saved'}, closest:s => (s === '.menuLibraryCard' ? card : null)};
      el.pageMenus.dispatchEvent(createEvent('click', {target:{closest:s => (s === '[data-menu-open-editor]' ? button : null)}}));
    },
    detailAction(action){
      const button = {dataset:{menuDetailAction:action}};
      el.menuDetailOverlay.dispatchEvent(createEvent('click', {target:{closest:s => (s === '[data-menu-detail-action]' ? button : null)}}));
    },
    detailError(){ return el.menuDetailBody.children.map(node => node.textContent).join(' '); }
  };
}
const STUDIO_REFUSAL = /^Enregistrement refusé : la bibliothèque Menus contient 1 entrée non reconnue\. Rien n’a été écrit/;
const SUCCESS = /Menu enregistré|Brouillon enregistré/;

for(const [form, entry] of Object.entries(FORMS)){
  test(`studio, ${form} : création, enregistrement et suppression d’un autre menu laissent la valeur brute intacte`, async () => {
    const other = menu('m8', 'Soir local', []);
    const before = JSON.stringify([VALID[MEALS], entry, other]);
    const storage = new GuardedStorage({[MEALS]:before});
    const app = bootStudio(storage);
    const {el} = app;
    // Les menus valides restent consultables ; aucune fiche fantôme n'est fabriquée à partir de l'entrée.
    assert.equal(el.menuCount.textContent, '2');
    // Création, par les deux boutons de la fenêtre « Nouveau menu » et par l'API.
    el.btnOpenCreateMenu.dispatchEvent(createEvent('click'));
    el.menuCreateName.value = 'Autre menu';
    el.btnMenuCreateSaveDraft.dispatchEvent(createEvent('click'));
    assert.match(el.menuCreateStatus.textContent, STUDIO_REFUSAL);
    assert.doesNotMatch(el.menuCreateStatus.textContent, SUCCESS);
    await new Promise(resolve => setTimeout(resolve, 300));
    assert.equal(el.menuCreateOverlay.classList.contains('hidden'), false, 'fenêtre restée ouverte');
    assert.equal(el.menuCreateName.value, 'Autre menu', 'saisie conservée');
    el.btnMenuCreateJumpStudio.dispatchEvent(createEvent('click'));
    assert.match(el.menuCreateStatus.textContent, STUDIO_REFUSAL);
    assert.equal(app.view(), 'library');
    assert.equal(app.api.createMenuShell({title:'Direct'}), null);
    assert.equal(raw(storage, MEALS), before, 'création');
    // Enregistrement d'un menu existant depuis l'éditeur.
    app.openSaved('m8');
    assert.equal(el.mealName.value, 'Soir local');
    el.mealName.value = 'Soir modifié';
    app.clickPage('#btnSaveMeal');
    assert.match(el.menuEditorStatus.textContent, STUDIO_REFUSAL);
    assert.doesNotMatch(el.menuEditorStatus.textContent, SUCCESS);
    assert.equal(el.mealName.value, 'Soir modifié', 'saisie conservée');
    assert.equal(app.view(), 'editor');
    assert.equal(raw(storage, MEALS), before, 'enregistrement');
    // Suppression depuis la fiche.
    app.api.openMenuDetail(JSON.parse(before)[2]);
    app.detailAction('delete');
    assert.match(app.detailError(), STUDIO_REFUSAL);
    assert.equal(raw(storage, MEALS), before, 'suppression');
    assert.deepEqual(storage.writes.filter(key => key === MEALS), [], 'aucune écriture de la clé');
    assert.equal(bootStudio(storage).el.menuCount.textContent, '2', 'rechargement');
  });
}

for(const key of [ING, REC, MEALS]){
  for(const [form, entry] of Object.entries(FORMS)){
    const name = `${LABEL[key]}, ${form}`;

    test(`${name} : démarrage sans écriture, bibliothèque verrouillée mais consultable`, () => {
      const data = local(key, entry);
      const app = start(data);
      assert.equal(raw(app.storage, key), data[key], 'valeur brute intacte');
      assert.deepEqual(touched(app.storage).filter(k => k === key || k === 'remove:' + key), [], 'aucune écriture de la clé au démarrage');
      const S = app.w.NutriStorage;
      assert.equal(call(() => S.libraryState(key)), 'ok', 'une liste lisible reste « ok »');
      assert.equal(call(() => S.rejectedCount(key)), 1);
      assert.equal(call(() => S.isLocked(key)), true);
      const locked = Array.from(call(() => app.w.NutriAppData.lockedLibraries()) || []);
      assert.deepEqual(locked.map(lib => [lib.label, lib.reason, lib.rejected, lib.total, lib.raw]), [[LABEL[key], 'rejected', 1, 2, data[key]]]);
      assert.equal(Array.from(app.w.NutriAppData.unreadableLibraries()).length, 0, 'ce n’est pas une valeur illisible');
      // Verrou unique : ni écriture, ni suppression par la façade.
      assert.equal(S.set(key, '[]'), false);
      assert.equal(S.writeJSON(key, []), false);
      assert.equal(S.remove(key), false);
      assert.equal(raw(app.storage, key), data[key]);
      // Les fiches valides restent lisibles, sans fiche fantôme.
      assert.deepEqual(ids(app.w.NutriStore.getIngredients()), ['i9']);
      assert.deepEqual(ids(app.w.NutriStore.getRecipes()), ['r9']);
    });

    test(`${name} : enregistrement refusé par les façades, message propre`, () => {
      const data = local(key, entry);
      const app = start(data);
      const store = app.w.NutriStore;
      if(key === ING){
        assert.equal(store.setIngredients([ingredient('i9', 'Riz local'), ingredient('i8', 'Nouveau')]), false);
        assert.equal(app.w.NutriAppData.deleteIngredientById('i9'), false);
      }
      if(key === REC){
        assert.equal(store.setRecipes([recipe('r9', 'Plat local', 'i9', 'Riz local'), recipe('r8', 'Nouveau', 'i9', 'Riz local')]), false);
        assert.equal(store.saveRecipe(recipe('r8', 'Nouveau', 'i9', 'Riz local')), null);
        assert.equal(store.deleteRecipe('r9'), false);
      }
      if(key === MEALS) assert.equal(app.w.NutriStorage.writeJSON(MEALS, [VALID[MEALS]]), false);
      assert.equal(raw(app.storage, key), data[key]);
      const text = app.w.NutriStorageNotice.message(LABEL[key]);
      assert.equal(text, 'Enregistrement refusé : la bibliothèque ' + LABEL[key] + ' contient 1 entrée non reconnue. Rien n’a été écrit et la valeur d’origine est conservée. Pour en sortir : Échanges, sauvegarde complète, Export, puis mode Remplacer avec ce fichier.');
      // Une bibliothèque saine garde le message générique.
      const otherLabel = key === ING ? 'Recettes' : 'Ingrédients';
      assert.match(app.w.NutriStorageNotice.message(otherLabel), /^Enregistrement impossible : le navigateur a refusé l’écriture/);
    });

    test(`${name} : réception de cartes refusée, avec ou sans menu, aucune clé écrite`, () => {
      for(const withMenu of [true, false]){
        const data = local(key, entry);
        const app = start(data);
        app.storage.writes.length = 0;
        const out = app.w.NutriAppExchange.importPack(pack(withMenu));
        assertRefusal(out, /^Import non appliqué/, key);
        assert.deepEqual(snapshot(app.storage), app.before);
      assert.equal(raw(app.storage, key), data[key]);
        assert.deepEqual(touched(app.storage), []);
        assertRefusal(app.w.NutriAppData.commitStorageSnapshot({ingredients:[], recipes:[], menus:[]}), /^Import non appliqué/, key);
        assert.deepEqual(touched(app.storage), []);
      }
    });

    test(`${name} : fusion refusée avant toute écriture, catégories comprises`, () => {
      const data = local(key, entry);
      const app = start(data);
      app.storage.writes.length = 0;
      assertRefusal(app.w.NutriAppData.importAll(backup(), {mode:'merge'}), /^Fusion refusée/, key);
      assert.deepEqual(snapshot(app.storage), app.before);
      assert.equal(raw(app.storage, key), data[key]);
      assert.deepEqual(touched(app.storage), []);
    });

    test(`${name} : restauration refusée sans l’option, appliquée avec ; le verrou tombe`, () => {
      const data = local(key, entry);
      const app = start(data);
      app.storage.writes.length = 0;
      assertRefusal(app.w.NutriAppData.importAll(backup(), {mode:'replace'}), /^Restauration non appliquée/, key);
      assert.deepEqual(touched(app.storage), []);
      // L'option ne vaut qu'en mode Remplacer.
      assertRefusal(app.w.NutriAppData.importAll(backup(), {mode:'merge', replaceUnreadable:true}), /^Fusion refusée/, key);
      assert.deepEqual(snapshot(app.storage), app.before);
      assert.equal(raw(app.storage, key), data[key]);
      const out = app.w.NutriAppData.importAll(backup(), {mode:'replace', replaceUnreadable:true});
      assert.equal(out.ok, true, out.error);
      [[ING, 'i1'], [REC, 'r1'], [MEALS, 'm1']].forEach(([k, id]) => {
        const stored = JSON.parse(raw(app.storage, k));
        assert.deepEqual(stored.map(x => x.id), [id]);
        assert.equal(stored.some(isRejected), false);
      });
      assert.equal(app.w.NutriStorage.isLocked(key), false);
      assert.equal(Array.from(app.w.NutriAppData.lockedLibraries()).length, 0);
      assert.equal(app.w.NutriStorage.writeJSON(key, JSON.parse(raw(app.storage, key))), true, 'écriture de nouveau possible');
    });

    test(`${name} : restauration dont une écriture échoue, valeur d’origine remise en place`, () => {
      const data = local(key, entry);
      const app = start(data);
      app.storage.deny = MEALS;   // dernière clé de la transaction
      const out = app.w.NutriAppData.importAll(backup(), {mode:'replace', replaceUnreadable:true});
      assert.equal(out.ok, false);
      app.storage.deny = '';
      assert.deepEqual(snapshot(app.storage), app.before, 'les quatre clés reprennent leur valeur d’avant');
      assert.equal(raw(app.storage, key), data[key]);
      assert.equal(app.w.NutriStorage.rejectedCount(key), 1, 'l’entrée brute est toujours là');
    });

    test(`${name} : export permis, sans l’entrée dans aucun fichier, stockage intact`, () => {
      const data = local(key, entry);
      const app = start(data);
      app.storage.writes.length = 0;
      assert.equal(app.w.NutriAppData.exportBlockedMessage(), '', 'l’export est la sortie : il n’est pas refusé');
      const out = app.w.NutriAppData.exportAll();
      assert.equal(out.meta.schema, 'backup.v3');
      assert.deepEqual([out.ingredients, out.recipes, out.menus].map(ids), [['i9'], ['r9'], ['m9']]);
      assert.equal([out.ingredients, out.recipes, out.menus].some(list => list.some(isRejected)), false);
      assert.deepEqual(JSON.parse(JSON.stringify(out.meta.counts)), {ingredients:1, recipes:1, menus:1});
      assert.equal(app.w.NutriAppData.validateAll(out).ok, true);
      const notice = app.w.NutriAppData.exportNotice();
      assert.match(notice, /^Attention : 1 entrée non reconnue dans la bibliothèque /);
      assert.ok(notice.includes(LABEL[key]) && /Ce fichier ne contient que les fiches reconnues/.test(notice), notice);
      // Paquet de cartes : le menu valide et ses dépendances, rien d'autre.
      const cards = app.w.NutriAppExchange.exportCardPack([{type:'menu', id:'m9'}], {title:'Midi'});
      assert.deepEqual(JSON.parse(JSON.stringify(cards.meta.counts)), {ingredients:1, recipes:1, menus:1});
      assert.equal(['ingredients', 'recipes', 'menus'].some(k => cards.payload[k].some(isRejected)), false);
      assert.equal(/"ancienne fiche"/.test(JSON.stringify([out, cards])), false);
      assert.deepEqual(snapshot(app.storage), app.before);
      assert.equal(raw(app.storage, key), data[key]);
      assert.deepEqual(touched(app.storage), []);
      // La sauvegarde produite sert de sortie : restaurée avec l'option, elle retire l'entrée et garde la fiche valide.
      assert.equal(app.w.NutriAppData.importAll(out, {mode:'replace', replaceUnreadable:true}).ok, true);
      assert.deepEqual(JSON.parse(raw(app.storage, key)).map(x => x.id), [VALID[key].id]);
      assert.equal(app.w.NutriAppData.exportNotice(), '');
    });
  }
}

test('seuil S2 : définition unique d’une entrée non reconnue, tableaux compris', () => {
  const app = start(local(ING, null));
  const state = app.w.NutriAppState;
  for(const value of [null, undefined, '', 'texte', 0, 42, true, false, [], ['x'], [{}]]) assert.equal(state.isRejectedEntry(value), true, JSON.stringify(value));
  for(const value of [{}, {id:'x'}, {title:'Sans id'}, {id:'m', title:'Sans lines'}]) assert.equal(state.isRejectedEntry(value), false, JSON.stringify(value));
  for(const value of [null, 'texte', 42, true, ['x']]){
    assert.equal(state.normalizeIngredient(value), null);
    assert.equal(state.normalizeRecipe(value), null);
    assert.equal(state.normalizeMenu(value), null);
    assert.equal(app.w.NutriStorage.isRejectedEntry(value), true);
  }
});

test('seuil S2 : un objet incomplet (vide, sans id, sans lines) ne verrouille pas la bibliothèque', () => {
  for(const entry of [{}, {title:'Sans id', lines:[line('la', 'note', '', 'Note A')]}, {id:'m7', title:'Sans lines'}]){
    const app = start(local(MEALS, entry));
    assert.equal(app.w.NutriStorage.rejectedCount(MEALS), 0);
    assert.equal(app.w.NutriStorage.isLocked(MEALS), false);
    assert.equal(Array.from(app.w.NutriAppData.lockedLibraries()).length, 0);
    const studio = bootStudio(new GuardedStorage({[MEALS]:JSON.stringify([VALID[MEALS], entry])}));
    assert.ok(studio.api.createMenuShell({title:'Autre'}), 'le studio enregistre comme avant');
  }
});

test('plusieurs entrées et plusieurs bibliothèques : comptes et messages au pluriel', () => {
  const data = {[ING]:JSON.stringify([VALID[ING], null, 'x']), [REC]:JSON.stringify([VALID[REC]]), [MEALS]:JSON.stringify([7, VALID[MEALS]])};
  const app = start(data);
  const locked = Array.from(app.w.NutriAppData.lockedLibraries());
  assert.deepEqual(locked.map(lib => [lib.label, lib.rejected, lib.total]), [['Ingrédients', 2, 3], ['Menus', 1, 2]]);
  const out = app.w.NutriAppData.importAll(backup(), {mode:'merge'});
  assert.equal(out.error, 'Fusion refusée : les bibliothèques Ingrédients et Menus contiennent 3 entrées non reconnues. Rien n’a été écrit et la valeur d’origine est conservée. Pour en sortir : Échanges, sauvegarde complète, Export, puis mode Remplacer avec ce fichier.');
  assert.match(app.w.NutriStorageNotice.message('Ingrédients'), /contient 2 entrées non reconnues/);
  assert.match(app.w.NutriAppData.exportNotice(), /2 entrées non reconnues dans la bibliothèque Ingrédients, 1 entrée non reconnue dans la bibliothèque Menus/);
  assert.deepEqual(snapshot(app.storage), app.before);
});

test('valeur illisible et entrée non reconnue ensemble : les textes de la v18.1.11 passent avant', () => {
  const data = {...local(ING, null), [MEALS]:'null'};
  const app = start(data);
  assert.deepEqual(Array.from(app.w.NutriAppData.lockedLibraries()).map(lib => [lib.label, lib.reason]), [['Ingrédients', 'rejected'], ['Menus', 'unreadable']]);
  const out = app.w.NutriAppData.importAll(backup(), {mode:'merge'});
  assert.equal(out.error, 'Fusion refusée : la bibliothèque Menus stockée dans ce navigateur est illisible. Rien n’a été écrit et la valeur d’origine est conservée. Pour en sortir : Échanges, sauvegarde complète, mode Remplacer.');
  assert.match(app.w.NutriAppData.exportBlockedMessage(), /^Export refusé : la bibliothèque Menus/);
  assert.throws(() => app.w.NutriAppData.exportAll(), err => err.code === 'NUTRIAPP_UNREADABLE');
  assert.deepEqual(snapshot(app.storage), app.before);
});

test('le studio et la façade donnent le même texte de refus', () => {
  const data = local(MEALS, null);
  const app = start(data);
  const studio = bootStudio(new GuardedStorage({[MEALS]:data[MEALS]}));
  assert.equal(studio.api.writeErrorMessage(), app.w.NutriStorageNotice.message('Menus'));
  const two = JSON.stringify([VALID[MEALS], null, 3]);
  assert.equal(bootStudio(new GuardedStorage({[MEALS]:two})).api.writeErrorMessage(), start({...data, [MEALS]:two}).w.NutriStorageNotice.message('Menus'));
});

test('non-régression, bibliothèques saines : enregistrement, réception, fusion, restauration et export comme avant', () => {
  const data = {[ING]:JSON.stringify([VALID[ING]]), [REC]:JSON.stringify([VALID[REC]]), [MEALS]:JSON.stringify([VALID[MEALS]])};
  let app = start(data);
  assert.equal(Array.from(call(() => app.w.NutriAppData.lockedLibraries()) || []).length, 0);
  assert.equal(call(() => app.w.NutriAppData.exportNotice()) || '', '');
  assert.equal(app.w.NutriStore.setRecipes([recipe('r9', 'Plat local', 'i9', 'Riz local'), recipe('r8', 'Nouveau', 'i9', 'Riz local')]), true);
  assert.equal(app.w.NutriAppExchange.importPack(pack(true)).ok, true);
  assert.deepEqual(JSON.parse(raw(app.storage, MEALS)).map(m => m.title).sort(), ['Matin', 'Midi local']);
  app = start(data);
  assert.equal(app.w.NutriAppData.importAll(backup(), {mode:'merge'}).ok, true);
  assert.deepEqual(JSON.parse(raw(app.storage, MEALS)).map(m => m.id).sort(), ['m1', 'm9']);
  app = start(data);
  assert.equal(app.w.NutriAppData.importAll(backup()).ok, true);
  assert.deepEqual(JSON.parse(raw(app.storage, MEALS)).map(m => m.id), ['m1']);
  const studio = bootStudio(new GuardedStorage({[MEALS]:data[MEALS]}));
  assert.ok(studio.api.createMenuShell({title:'Autre'}));
  assert.match(studio.api.writeErrorMessage(), /^Enregistrement impossible : le navigateur a refusé l’écriture/);
});

test('contrat Menu inchangé : un menu complet traverse stockage, export et restauration à l’identique', () => {
  const full = {...menu('m9', 'Midi local', [
    {...line('l1', 'recipe', 'r9', 'Plat local'), sourceOriginalId:'r0', ...STAMP},
    {...line('l2', 'ingredient', 'i9', 'Riz local'), lane:'dinner', meta:'150 g'},
    {...line('l3', 'note', '', 'Eau'), lane:'snack'}]),
    category:'sport', tags:'qa, midi', objective:'tenir', prep:'la veille', sourceId:'src1'};
  const app = start({[ING]:JSON.stringify([VALID[ING]]), [REC]:JSON.stringify([VALID[REC]]), [MEALS]:JSON.stringify([full])});
  const out = app.w.NutriAppData.exportAll();
  const exported = JSON.parse(JSON.stringify(out.menus[0]));
  for(const field of ['id','title','name','category','tags','objective','prep','origin','createdAt','updatedAt','sourceId']) assert.equal(exported[field], full[field], field);
  assert.deepEqual(exported.lines.map(l => [l.id, l.lane, l.kind, l.sourceId, l.name, l.meta, l.linked]),
    [['l1','breakfast','recipe','r9','Plat local','',true], ['l2','dinner','ingredient','i9','Riz local','150 g',true], ['l3','snack','note','','Eau','',false]]);
  assert.equal(exported.lines[0].sourceOriginalId, 'r0');
  assert.equal(app.w.NutriAppData.importAll(out).ok, true);
  assert.deepEqual(JSON.parse(raw(app.storage, MEALS))[0], exported);
});

test('périmètre : manifeste inchangé, aucune réparation automatique dans les modules', {skip:!!process.env.PASS20_ROOT && 'contrôle inverse'}, () => {
  const sha = file => crypto.createHash('sha256').update(fs.readFileSync(path.join(root, file))).digest('hex');
  assert.equal(sha('manifest.webmanifest'), 'f415077b0d426cdb16f2e9df7b185f23f08fba20622fd11fa58649afe27254a9');
  // Le studio n'écrit toujours la clé des menus qu'à un seul endroit, derrière le refus.
  const studio = fs.readFileSync(path.join(root, 'assets/js/ui/menus/02-menus-studio.js'), 'utf8');
  assert.equal((studio.match(/localStorage\.setItem\(MENU_STORAGE_KEY/g) || []).length, 1);
  assert.match(studio, /if \(stored\.state === 'unreadable' \|\| stored\.rejected > 0\) return false;/);
});
